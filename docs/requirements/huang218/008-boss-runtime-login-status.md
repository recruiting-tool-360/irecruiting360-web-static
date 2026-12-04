# 008 BOSS 运行状态登录信号

最后更新：2026-11-25

状态：已实现待真机联调

## 背景

AI 寻聘运行状态中的 BOSS 登录态当前直接读取 `AiRecruitClient.channelLoginState`。该字段来自后端 `channel-state` 响应，只有 BOSS 账号、完整职位和权益快照齐备并成功上报后才会变为 `LOGGED_IN`。因此登录成功但权益尚未采集完成时，运行面板无法显示真实登录态；刷新 SPA 后 `AiRecruitClient` 是新的内存状态，又会回到 `UNKNOWN`。

同时，Electron 主进程的 BOSS 常驻登录监视在 SPA 刷新后虽然重新注册监听，但内部 `loginState` 没有变化时不会再次发送当前状态。新 renderer 没有收到登录事件，即使主进程已知 BOSS 已登录，`ChannelConfig.BOSS.login` 也保持默认值。

## 目标

- BOSS 运行状态以常驻登录监视为准，不依赖权益采集或完整 `channel-state` 是否成功。
- SPA 刷新后主进程补发当前已知登录态，运行面板无需等待下一次 URL 导航。
- 登录态尚未确认时显示“BOSS 登录态检测中”，不误报已登录或未登录。
- 保留 `AiRecruitClient.channelLoginState` 作为后端渠道状态；不把本地页面登录态写入该字段。

## 非目标

- 不改变 `channel-state` 必须等待完整快照的身份门禁。
- 不恢复 BOSS 自动采集。
- 不把 BOSS 页面登录等同于客户端会话 `READY/BUSY` 或招聘侧执行上下文完成。
- 不修改后端字段契约。

## 实施

- `ChannelConfig` 增加仅运行期使用的 BOSS 登录态确认标记；收到常驻监视事件后标记为已知。
- `bossResidentWatcher` 收到登录事件时同时更新 `BOSS.login` 和确认标记。
- `startBossLoginWatcher()` 在 renderer 重连且当前状态未变化时补发一次 `boss:loginStatusChanged`。
- `AiRecruitRuntimePanel` 把常驻监视的登录态、确认标记和监视是否启用传给运行状态纯函数。
- `deriveAiRecruitRuntime` 优先使用已确认的常驻监视状态；监视运行但尚未确认时显示“检测中”，无监视时再回退到客户端渠道状态。

## 验收

- BOSS 页面登录后，即使权益尚未采集，运行面板显示“BOSS 已登录”。
- SPA 刷新后主进程补发当前登录态，面板不会长期停留未知。
- BOSS 退出登录后，面板显示“BOSS 未登录”。
- 主进程首次启动、监视尚未拿到 URL 时，面板显示“BOSS 登录态检测中”。
- 运行状态纯函数单测、根目录 lint、Electron typecheck 和差异检查通过。
- 按用户要求不执行 build。

## 实施结果

- `ChannelConfig` 新增运行期 `bossLoginStateKnown`。`channelConf.BOSS.login=false` 在确认标记为 `false` 时只表示初始值，不再直接解释为 BOSS 未登录。
- `bossResidentWatcher` 收到主进程 `boss:loginStatusChanged` 后同时更新 `BOSS.login` 和确认标记；停用监视时清除确认标记。
- `startBossLoginWatcher()` 保存 poll 前的状态；若本轮 poll 没有改变登录态，则向刷新后的 renderer 补发 `watcher_resync` 事件。
- `AiRecruitRuntimePanel` 将常驻监视登录态、确认标记和监视启用状态传给 `deriveAiRecruitRuntime`。
- `deriveAiRecruitRuntime` 优先使用已确认的常驻监视状态；监视运行但未确认时显示“BOSS 登录态检测中”；没有常驻监视时保留 `AiRecruitClient.channelLoginState` 回退。
- `AiRecruitClient.channelLoginState` 继续表示后端渠道状态，不写入本地页面登录结果，完整快照身份门禁保持不变。

## 验证

- `node --test src/util/aiRecruitRuntimeState.test.js`：6/6 通过。
- `node --test src/util/*.test.js`：129/129 通过。
- 定向 ESLint：通过。
- 根目录 `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- `git diff --check`：通过。
- 本轮未执行 build。

真实 Electron 客户端刷新后的补发事件、BOSS 登录/退出切换和运行面板展示仍需真机确认。
