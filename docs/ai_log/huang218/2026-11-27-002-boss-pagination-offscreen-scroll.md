# VIP BOSS 账号分页器视口外修复

日期：2026-11-27

## 背景

用户切换 VIP BOSS 账号后手动采集权益，日志最终为 `PARTIAL`，职位摘要为 `total=0 / openCount=0 / purchasedCount=0`，账号权益却成功返回 5 条。日志中的分页诊断显示：

```text
found=true, disabled=false, visible=false
x≈784, y≈2617
iframeSrc=/web/frame/job_v2/list
```

## 根因

1. 第 1 页职位接口正常返回 20 条，`totalSize=40` 且 `hasMore=true`。
2. BOSS 职位列表位于同源 iframe，下一页按钮存在且未禁用，但位于 iframe 当前滚动视口下方。
3. 原 `waitForBossJobNextPage` 要求按钮先满足 `visible=true`，没有在不可见时触发滚动，超时后返回 `JOB_NEXT_PAGE_NOT_VISIBLE`。
4. 职位阶段失败后，本地没有 40 条完整职位集合，因此无法把 `ACCOUNT_POOL` 职位关联到已采集的账号权益，才出现账号池和购买职位计数都为 0。

账号、公司、账号权益接口并不是本次失败点；截图中账号权益已输出 5 条。

## 实施

- 分页探针增加 iframe 可见滚动点 `scrollX/scrollY` 和顶层视口尺寸 `viewportWidth/viewportHeight`。
- 新增 `getBossPaginationScrollAction(state)`：分页器在视口下方时生成向下滚动，在视口上方时生成向上滚动，单次最多 1200px。
- 新增 `scrollBossPaginationIntoView()`：通过现有 `automation:mouseWheel` 向 BOSS `tabId` 发送 Chromium 原生滚轮，pointer 落在职位 iframe 可见区域内。
- `waitForBossJobNextPage()` 在 `found && !disabled && !visible` 时滚动并重新探测，最多 12 次；只有滚动后仍不可见才报原错误。
- 每次滚动后仍按 `part="next"` 深度选择器执行原有可信点击，不修改 DOM `scrollTop`，不切换 active 页签。
- 增加真实坐标夹具：`buttonY=2707 / viewportHeight=800` 时返回 `{ x:740, y:430, deltaY:1200 }`。

## 验证

- `node --test src/util/bossJobActionTarget.test.js`：9/9 通过。
- `node --test src/util/*.test.js`：130/130 通过。
- `npm run lint`：通过。
- 定向 ESLint：通过。
- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- 本次使用 DOM 夹具验证滚动动作和分页探针，不等于真实 VIP BOSS 页面已经完成滚动和翻页。
- 需要完整重启客户端后重新手动采集，确认滚轮进入 iframe 底部、第二页接口返回、最终 40 条职位完整，并恢复职位与账号权益关联。
- 若 BOSS 页面结构改成多个内部滚动容器或跨域 iframe，仍需按真实 DOM 补充探针和滚动目标。

## 追加：用户复测仍失败后的确定性回退

用户按上一版原生滚轮修复重新手动采集后仍然失败。复核发现原实现只检查 `automation:mouseWheel` 的 IPC 返回值，没有验证 iframe 内部的分页按钮位置是否真的变化；因此增加一条只在 BOSS tab 内执行的确定性回退：

- 原生滚轮发送后立刻重新读取分页探针，若仍不可见则不直接等待超时。
- 通过 BOSS `tabId` 的 `automation:evalOnTab`，递归扫描同源 iframe 和 open shadow root，定位当前 `part="next"` 按钮。
- 对按钮执行浏览器原生 `scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })`，再重新探测；不修改 `scrollTop`，不执行合成点击。
- 补充分页按钮从 `top=2617` 滚回可视区的 VM 夹具，并补充 `scroll result visible/buttonY/disabled` 日志，便于下一次真机复测判断失败点。

追加验证：`node --test src/util/bossJobActionTarget.test.js` 10/10 通过，定向 ESLint 通过；未执行 build。真实 VIP BOSS 页面是否已加载该回退逻辑，仍需用户重新手动采集确认。
