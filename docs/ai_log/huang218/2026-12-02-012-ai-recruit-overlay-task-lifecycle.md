# 自动化蒙层任务级生命周期

日期：2026-12-02

## 问题

用户手动触发回复任务后，在任务真正开始操作前提前切到 BOSS。蒙层出现后 Electron 客户端闪退。
同一进程启动时间晚于上一轮 z-order 修复，说明旧构建或旧主进程未加载不是原因。

## 证据

- 最新崩溃报告：`~/Library/Logs/DiagnosticReports/Electron-2026-12-02-173434.ips`
- Electron：`38.1.2`
- PID：`94476`
- 主进程启动：`2026-12-02 17:32:42`
- 崩溃时间：`2026-12-02 17:34:12`
- 故障线程：`CrBrowserMain`
- 异常：`EXC_BREAKPOINT / SIGTRAP`
- 关键栈：`v8::Value::BooleanValue`
- image offset：`36907644`
- 三份现场崩溃报告的栈和 offset 一致。

## 根因

回复任务开始后先显示蒙层，再等待随机间隔并导航 BOSS 消息页。用户提前切到 BOSS 时，页签激活、
蒙层首次挂载和 BOSS 整页导航可能同时发生。原 `TabManager` 会在多个导航事件中恢复蒙层层级，
与 Chromium 重建原生视图树重叠，最终在 Electron 主进程触发不可被 JS `try/catch` 捕获的
`SIGTRAP`。

## 修改

- `electron/src/main/automationOverlay.ts`
  - 引入 `IDLE/PREPARING/VISIBLE/CLOSING` 状态、owner 和 generation。
  - `showOverlay` 等待内容加载完成后再挂载一次并返回 `ready=true`。
  - 页签切换、resize 和导航只更新 bounds/visible，不调整原生子视图顺序。
  - `hideOverlay` 按 owner 拒绝旧任务迟到清理，并最多摘除一次。
- `electron/src/main/TabManager.ts`
  - 删除 `did-start-navigation/did-stop-loading/did-navigate/did-finish-load` 中的蒙层恢复调用。
  - 页签激活不再重排 active view 或蒙层。
  - 只有新页签第一次挂载时允许重新置顶已挂载蒙层。
- `electron/src/main/index.ts`、preload contracts
  - `showOverlay` 返回异步就绪结果；`hideOverlay` 接收可选 owner。
  - BOSS 覆盖任务开始前先确保 BOSS 单例页签存在。
- `src/util/automation/aiRecruitReplyTaskRunner.js`
  - 使用 `reply:{taskId}:{taskChannelId}:{taskLeaseEpoch}` 作为 owner。
  - 蒙层未 ready 时抛出 `BOSS_REPLY_OVERLAY_NOT_READY`，禁止 RPA 提前启动。
  - finally 携带 owner 清理蒙层，迟到清理只记录 `HIDE_IGNORED`。

## 验证

- `cd electron && npm run typecheck` 通过。
- Electron 目标 ESLint 0 error，仅保留 `index.ts` 和 `preload/index.ts` 中 4 个既有格式 warning。
- `src/util/automation/aiRecruitReplyTaskRunner.js` 目标 ESLint 通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：256 个用例通过。
- `cd electron && npm run build` 通过。
- 根目录 `npm run build` 通过。
- `git diff --check` 通过。
- 最新 Electron build 原生定向冒烟通过：在 `showOverlay` 尚未 ready 时激活 BOSS，随后连续 4 次导航到 `/web/chat/index` 并往返主页/BOSS。
- 冒烟日志只有一次 `action=attach` 和一次 `action=detach`，导航期间没有 `action=reorder`；进程正常退出。
- 冒烟前后 `~/Library/Logs/DiagnosticReports` 未新增 `Electron-*.ips`。

## 未覆盖

- 尚未完成从后端触发真实回复任务到候选人处理结束的全链路复测；本次已验证原生蒙层、提前切页和 BOSS 导航竞态。
- 尚未验证 macOS 签名安装包和 Windows 安装包中的切页、导航、蒙层多次显示/隐藏。

## 数据影响

不修改后端接口、数据库表、字段、索引或迁移。
