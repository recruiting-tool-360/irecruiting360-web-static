# BOSS WebContents 生命周期恢复执行日志

日期：2026-11-28

## 问题

本地 Electron 在开启 AI 寻聘任务后偶发闪退。崩溃报告显示主线程 `SIGTRAP`，栈顶
`v8::Value::BooleanValue`；另一份报告版本、栈和 image offset 相同。现场日志先出现 BOSS
导航和 `target closed`，之后旧 `bossTabId` 仍被登录监视和任务链路使用，最终触发原生层断言。

## 定位

- 崩溃发生在 Electron 主进程，不是招聘后端或普通 Vue 异常。
- `WebContentsView` 目标关闭后，`view.webContents` 可能变成 `undefined`。
- 原实现只在 `toState()` 做了部分防御，`activate/open/ensure/reload/updateBounds` 和窗口回调仍直接访问。
- 历史 `destroyed` 自动清理曾误删活 tab，因此不能简单无条件清空 BOSS tab。
- automation overlay 也直接访问 `overlayView.webContents.isDestroyed()`，存在同类二次崩溃点。

## 修改

- `electron/src/main/TabManager.ts`
  - 新增 raw/usable WebContents getter、失效事件和幂等 `invalidateTab()`。
  - 统一保护布局、导航、查询、锁定、窗口打开和监听器路径。
  - `destroyed` 事件延迟并按 tab 对象身份复核；`render-process-gone` 立即失效。
  - 失效 native view 跳过 `removeChildView/setBounds/setVisible`。
  - 登录监视继续通过 `ensureBossSingletonTab()` 按需重建。
- `electron/src/main/automation/runner.ts`
  - URL 等待期间持续复核 tab 是否仍存在。
  - 订阅 tab 失效事件并中止当前脚本，统一返回 `TAB_NOT_FOUND`。
- `electron/src/main/automationOverlay.ts`
  - overlay WebContents 同样经过安全 getter；失效 view 不再访问原生属性，下次展示时重建。

## 验证

- `cd electron && npm run typecheck:node` 通过。
- `npx eslint src/main/TabManager.ts src/main/automation/runner.ts src/main/automationOverlay.ts` 无 error。
- `git diff --check` 通过。
- 本地 Electron 冷启动成功，BOSS 主签创建为 `tab-1`，network capture 正常 attach。
- 手动终止 BOSS renderer 后，主进程输出 `tab invalidated ... render-process-gone:killed`，未产生新的 Electron 崩溃报告。
- 30 秒内登录监视自动创建 `tab-2`，network capture 使用新的 `wcId` 重新挂载，应用持续运行。

## 未覆盖

- 尚未用真实 BOSS 账号完整复现“搜索任务执行中目标页面被站点关闭”并再次启动任务。
- 尚未在 Windows/macOS 安装包验证失效 native view 是否完全不再参与合成和点击命中。
- Electron 全量 lint 仍有仓库既有无关问题，本次只验证三个目标文件。
