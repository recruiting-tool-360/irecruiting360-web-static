# 回复任务蒙层后 Electron 闪退恢复

日期：2026-12-02

## 问题

用户手动触发回复任务后，在 BOSS tab 已看到“AI 寻聘进行中”蒙层，但尚未看到候选人操作，
客户端直接闪退。现场需要区分回复任务脚本、招聘接口和 Electron 主进程原生崩溃。

## 证据

- 崩溃报告：`~/Library/Logs/DiagnosticReports/Electron-2026-12-02-150630.ips`
- Electron：`38.1.2`
- 进程 PID：`3001`
- 主进程启动：`2026-12-02 15:03:16`
- 崩溃时间：`2026-12-02 15:04:40.794`
- 崩溃线程：`CrBrowserMain`
- 异常：`EXC_BREAKPOINT / SIGTRAP`
- 关键栈：`v8::Value::BooleanValue`、`v8::Exception::TypeError`
- 与 2026-11-27、2026-11-28 两份 Electron 崩溃报告的栈和 image offset 一致。
- 招聘后端在 15:04:38 已处理当前任务 `FINISH`，原生崩溃发生在两秒后。
- 客户端最后进入 `HEARTBEAT_TIMEOUT`，说明进程没有走完正常关闭链路。

## 根因

回复任务显示蒙层和 BOSS 后台页签重新置顶时，页签与蒙层仍使用
`removeChildView + addChildView` 来调整 z-order。Electron 38 在 BOSS 页面导航、Chromium
重建原生视图与 JS 侧 `attached` 记录短暂不一致时，先断开再挂载子视图会进入宿主层断言。
普通 JS `try/catch` 无法兜住这类原生崩溃，因此现场表现为直接闪退。

## 修改

- `electron/src/main/TabManager.ts`
  - `bringActiveToFront()` 对已挂载 view 直接重复 `addChildView` 置顶。
  - `focusHomeTab()` 使用相同行为，不再先移除主页 view。
  - 主窗口已销毁时直接返回。
- `electron/src/main/automationOverlay.ts`
  - `bringOverlayToFront()` 不再先移除蒙层，直接重复 `addChildView` 置顶。
  - 蒙层隐藏只执行 `removeChildView`，不再额外先设置零尺寸。

## 验证

- `cd electron && npm run typecheck:node` 通过。
- `cd electron && npx eslint src/main/TabManager.ts src/main/automationOverlay.ts` 无 error。
- `cd electron && npm run build` 完整通过。
- `git diff --check` 通过。
- 代码搜索确认主进程热路径不再存在 `removeChildView + addChildView` 相邻组合。
- 开发客户端冷启动成功，BOSS 主签正常加载，登录监视持续运行。
- 验证期间没有新增 `Electron-*.ips` 崩溃报告。

## 未覆盖

- 尚未重新执行一次完整回复任务验证蒙层显示后继续切换职位、选择未读、处理候选人和附件。
- 尚未在 macOS 签名安装包和 Windows 安装包验证页签切换、BOSS 导航、蒙层多次显示/隐藏。
- Electron 全量 lint 仍有仓库既有无关问题，本次只验证涉及文件。

## 数据影响

不修改后端接口、数据库表、字段、索引或迁移。
