# 2026-11-28 BOSS 全屏遮罩恢复

## 背景

桌面端 BOSS 权益采集在购买职位权益之后偶发失败。日志中同时存在大量 BOSS 自身 `console.log`、对象输出和静态资源警告，但这些不是 i快招未捕获异常。与采集链路直接相关的错误是：

```text
ELEMENT_OCCLUDED ...
hit=div.iframe-box-shade
```

真机操作确认，“剩余权益”点击成功后会创建全屏 `div.iframe-box-shade`。菜单关闭和 Esc 都不会清除该节点，后续账号权益入口因此被遮挡。

另一个边界是：购买权益响应已经成功、BOSS 顶层 URL 仍为 `/web/chat/job/list` 时，DOM 也可能已经有残留遮罩。页面恢复只检查 URL 不足以判断页面是否真正可用。

## 目标

- 购买职位权益成功后复位职位列表，并等待 BOSS 遮罩清除后再采集账号权益。
- 账号权益点击前再次校验遮罩；遮罩持续存在时稳定失败，不放宽可信点击保护。
- 采集结束时同时检查 URL 和 DOM，成功状态也不能在残留遮罩上结束。
- 为新增恢复步骤输出 `[BOSS采集]` 分步日志，便于后续按阶段定位。

## 实现

- `bossSnapshotCollector.js` 新增 `buildBossPageOverlayProbeScript()`，只把可见、非零尺寸、非隐藏、非 `pointer-events:none` 的 `.iframe-box-shade` 识别为阻塞遮罩。
- 新增 `waitForBossPageOverlayToClear()`，轮询 BOSS 主页面及同源 iframe；超时返回 `BOSS_PAGE_OCCLUDED`。
- 购买职位权益成功后执行 `purchased.restore_job_list`，重新进入职位列表并等待职位接口响应。
- 账号权益阶段先执行 `accountPrivileges.wait_page_settle`，遮罩消失后才点击页头 `[ka="header_nav_rights"]`。
- `restoreBossJobListPage()` 同时检查顶层 URL 和遮罩。失败、部分成功或取消时强制复位；成功时只要 URL 偏离或 DOM 仍有阻塞遮罩也重载列表。
- 保留 `ELEMENT_OCCLUDED` 作为可信点击保护。修复方式是正确的页面恢复，不是绕过遮挡校验。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：20/20 通过。
- `node --test src/util/*.test.js`：148/148 通过。
- `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- `git diff --check`：通过。
- 新增可见遮罩阻断、隐藏或不可交互遮罩忽略的单元测试。
- 真实 Electron 账号完整采集：
  - 账号：`SUCCESS`
  - 完整职位：`SUCCESS`，7 个
  - 购买职位权益：`SUCCESS`，1 个
  - 账号权益：`SUCCESS`
  - 最终状态：`SUCCESS`，`errors=[]`
  - BOSS 最终路由：`/web/chat/job/list`
  - 剩余遮罩：`0`
  - 残留 `vip/privilege/boss` iframe：无
- 关键日志：
  - `purchased.restore_job_list phase=SUCCESS`
  - `accountPrivileges.wait_page_settle phase=SUCCESS`
  - `accountPrivileges.click_header_entry phase=SUCCESS`
  - `accountPrivileges phase=SUCCESS`
  - `done status=SUCCESS`
  - `restoring BOSS tab to job list after collection force=false overlay=true`

## 边界

- BOSS 页面自身的 `modifyNavbgColor` 等静态资源异常不属于 i快招业务异常；判断采集是否失败仍以 `[BOSS采集]` 阶段状态和最终 `snapshotStatus` 为准。
- 如果 BOSS 后续修改遮罩 class 或将其放入跨域 iframe，探针需要按实际 DOM 更新。当前验证范围内遮罩位于 BOSS 顶层文档或同源 iframe。
- 本次没有恢复 BOSS 登录后的自动采集；自动采集仍由 `AUTO_BOSS_COLLECTION_ENABLED = false` 关闭，Electron 设置页手动入口继续使用同一采集器。
