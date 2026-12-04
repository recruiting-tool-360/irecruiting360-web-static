# BOSS 运行状态登录信号

日期：2026-11-25

## 背景

用户提供 AI 寻聘运行状态截图：BOSS 列显示“BOSS 登录态未知”，但 BOSS 页签实际已登录。该状态只有在完整权益采集并成功上报 `channel-state` 后才可能变为已登录；刷新 SPA 后 `AiRecruitClient` 内存状态清空，又回到未知。

## 根因

1. `AiRecruitRuntimePanel` 的 BOSS 状态只读取 `AiRecruitClient.channelLoginState`。
2. `AiRecruitClient.channelLoginState` 来自后端 `channel-state` 响应，受完整账号、职位和权益快照门禁约束。
3. main 进程 `bossLoginWatcher` 在 SPA 刷新后重新收到 start 调用，但内部 `loginState` 没有变化时 `setLoginState` 不会发送事件；新 renderer 没拿到当前状态。
4. `ChannelConfig.BOSS.login` 默认 false 无法区分“已确认未登录”和“刷新后尚未收到监视结果”。

## 依据

- `AGENTS.md` 的 Web/Electron 边界、渠道登录态、风控和验证要求。
- `docs/README.md`、`docs/legacy-docs.md`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、`006-boss-rpa-job-source-session-readiness.md`、`008-boss-runtime-login-status.md`。
- `docs/boss标签管理.md` 的 BOSS 单例 tab 和常驻登录监视行为。
- 用户截图与当前运行状态代码。

## 实施

- `ChannelConfig` 新增运行期 `bossLoginStateKnown`、mutation 和 getter；停用监视时复位。
- `bossResidentWatcher` 收到登录事件后同时更新 `BOSS.login` 和确认标记。
- `startBossLoginWatcher()` 记录 poll 前状态；若本轮 poll 未改变登录态，则补发 `reason=watcher_resync` 的 `boss:loginStatusChanged`。
- `AiRecruitRuntimePanel` 将常驻监视登录态、确认标记和 watcher active 状态传入运行状态推导。
- `deriveAiRecruitRuntime` 的优先级为：已确认常驻监视状态 → watcher 检测中 → `AiRecruitClient.channelLoginState` 回退。
- `AiRecruitClient.channelLoginState` 保持后端语义，不由本地页面登录事件直接覆盖。

## 验证

- `node --test src/util/aiRecruitRuntimeState.test.js`：6/6 通过。
- `node --test src/util/*.test.js`：129/129 通过。
- 定向 ESLint：通过。
- 根目录 `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- 本次改动涉及 Electron main 进程 `bossLoginWatcher.ts`，需要重启开发客户端加载，不能只刷新 SPA。
- 本地单测不能替代真实 BOSS 页面刷新、登录失效和重新登录验证。
- BOSS 页面登录不等于客户端会话 `READY/BUSY`，也不绕过完整快照 `channel-state` 门禁。
