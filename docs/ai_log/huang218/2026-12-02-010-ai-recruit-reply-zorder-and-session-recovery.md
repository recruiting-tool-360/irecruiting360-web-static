# 2026-12-02 AI 编码日志：回复任务蒙层二次闪退与会话替代恢复

## 问题

用户触发回复任务后切到 BOSS 页签等待，蒙层出现后 Electron 再次 `SIGTRAP` 闪退。重新登录后
日计划显示 `STOPPED/SESSION_SUPERSEDED`，手动触发按钮不可用。

## 现场证据

- 崩溃报告：`~/Library/Logs/DiagnosticReports/Electron-2026-12-02-163619.ips`
- 崩溃进程 PID：`40786`
- 进程启动：`2026-12-02 15:21:26`
- 报告 capture time：`2026-12-02 16:35:33`
- 异常：`EXC_BREAKPOINT / SIGTRAP`
- 主线程：`CrBrowserMain`
- 栈顶：`v8::Value::BooleanValue`，image offset `36907644`
- 上一轮 `TabManager.ts`、`automationOverlay.ts` 修改时间：`2026-12-02 15:13:53`

结论：崩溃进程启动晚于上一轮修复文件修改时间，本次不是旧主进程未加载修复。相同特征说明
页签/蒙层原生层调整仍存在重复调用或竞态路径。

## 根因判断

上一轮把 `removeChildView + addChildView` 改为直接重复 `addChildView`，但
`addChildView` 对已存在子视图本身会执行 reorder。BOSS 页面导航、用户切换到 BOSS、蒙层 attach
和浏览器 `did-start-loading/did-stop-loading` 恢复同时发生时，同一 view 仍可能在高频路径被重复
重排。仅去掉显式 remove 没有消除原生树调整本身。

会话侧另有独立问题：新会话替换旧会话后，任务终止服务把回复日计划写成
`SESSION_SUPERSEDED`，与设计文档中的“旧任务记录 `TASK_LEASE_LOST`”不一致，也不在可恢复白名单。

## 修改

- 页签与蒙层置顶前读取 `contentView.children`，目标已在末位时不再调用 `addChildView`。
- 新增 `isOverlayAttachedForChannel()`；蒙层覆盖 BOSS 时，页签置顶逻辑直接返回，避免 BOSS 抢到
  蒙层上方。
- 蒙层已 attach 时改走幂等 `bringOverlayToFront()`，导航恢复不再无条件重排。
- 回复任务在会话替换终止时把任务、渠道和日计划错误码映射为 `TASK_LEASE_LOST`；会话
  `close_reason` 继续保留 `SESSION_SUPERSEDED`。
- 前后端恢复白名单兼容历史 `SESSION_SUPERSEDED`，但当前会话和账号上下文仍由后端严格校验。
- `afterReplyChannelFinished()` 把 `TASK_LEASE_LOST`、招聘授权失效明确识别为整轮停止条件，
  只收口日计划，不继续派发同一回复任务下的下一职位。

## 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- Electron `npm run typecheck:node` 通过。
- Electron `npx eslint src/main/TabManager.ts src/main/automationOverlay.ts` 通过。
- Web `npm run build` 和 Electron `npm run build` 通过。
- 后端 `AiRecruitClientTaskTerminationServiceImplTest` 3 个、
  `AiRecruitReplyTaskServiceImplTest` 43 个，共 46 个用例通过。
- 两个仓库 `git diff --check` 通过。

## 未验证

- 尚未完成 Electron 冷启动和真实回复任务切页复测。
- 尚未部署后端验证新会话替换后任务/日计划错误码与手动恢复。
- 无法通过单元测试复现 macOS 原生 z-order 断言，必须用真实 Electron 长跑继续观察崩溃报告。
