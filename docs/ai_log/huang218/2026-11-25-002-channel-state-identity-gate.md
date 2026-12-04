# 2026-11-25-002 BOSS 未采集时的渠道状态请求门禁

## 背景与目标

BOSS 检测到登录后，前端会立即向 `/web-manage-api/ai-recruit/client/channel-state` 发送 `LOGGED_IN`。此时当前登录周期尚未采集账号和公司，请求没有 `externalUserId/externalCompanyId`，后端返回 `CHANNEL_IDENTITY_REQUIRED`。失败状态又被保留为待重试登录态，随后按 30 秒间隔继续发送同样的空身份请求。

本次目标是让“BOSS 已登录”和“可上报渠道身份”分离：登录成功但未采集完成时不发 `channel-state`；当前登录周期完整快照就绪后只上报一次可用快照；退出登录仍即时上报；10 秒会话心跳不受影响。

## 依据

- 读取 `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`、维护者架构/ADR/路线图/数据模型和 003 需求。
- 读取 V2.1 技术设计与接口设计中关于 `channelLoginState=LOGGED_IN`、`externalUserId/externalCompanyId`、`channel-state`、完整职位同步版本和会话心跳的约束。
- 核对 `src/util/aiRecruitChannelSync.js`、`aiRecruitChannelStatePayload.js`、`aiRecruitClientSession.js`、`BossData` 与现有定向测试。
- 后端实际错误码优先于旧接口文档中“仅登录时只传状态”的宽泛描述；当前后端要求 `LOGGED_IN` 必须携带稳定账号和公司身份。

## 原因

- 登录态 watcher 在 `login=true` 时无条件调用通用登录态上报，没有检查账号、公司、职位和权益快照是否就绪。
- `pendingLoginState` 同时承载 `LOGGED_IN/NOT_LOGGED_IN`，把身份缺失造成的业务拒绝错误地当成可延迟补发的登录态。
- `reportChannelState` 只检查客户端会话，没有在请求边界再次验证 `LOGGED_IN` 必须附带完整快照。

## 实现

- 新增 `src/util/aiRecruitChannelSyncPolicy.js` 和单元测试，集中定义两个门禁：存在会话时允许退出态上报；登录态只在当前登录周期、非采集状态且完整快照可用时上报。
- `aiRecruitChannelSync.js` 登录成功时不再发送空快照；改为监听快照变化，等待账号、公司、完整职位和账号权益齐备后调用全量同步。
- BOSS 退出登录仍立即发送 `NOT_LOGGED_IN`，该请求不要求账号或公司身份。
- `reportChannelState` 增加发送前兜底：`LOGGED_IN` 且 `fullSnapshot=false` 或完整快照校验失败时直接返回，不产生 HTTP 请求。
- 重试模型改为 `pendingLogoutReport + pendingSnapshotReport`，只重试实际发送失败的退出态和完整快照；缺失身份仅保持本地等待，不进入 30 秒重试。
- BOSS 登录周期切换时清理旧退出待办和旧快照待办，避免登录状态快速切换后补发过期事件。
- `aiRecruitClientSession.js` 未修改，心跳继续在会话建立后立即上报，之后每 10 秒一次。

## 验证

```bash
node --test src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.test.js src/util/aiRecruitChannelState.test.js
```

结果：13/13 通过。

```bash
node --test src/util/*.test.js
```

结果：118/118 通过。Node 仍输出仓库既有的 `MODULE_TYPELESS_PACKAGE_JSON` warning，不影响测试结果。

```bash
npx eslint src/util/aiRecruitChannelSync.js src/util/aiRecruitChannelSyncPolicy.js src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.js src/util/aiRecruitChannelSyncRetry.test.js
npm run lint
```

结果：定向 ESLint 通过；全量 lint 0 error，保留 1488 个仓库既有 warning。

```bash
npm run build
git diff --check
```

结果：Web SPA Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk warning。`git diff --check` 通过。

## 未验证与边界

- 未使用真实 Electron 客户端和真实 BOSS 登录账号复测“登录但未采集、手动采集完成、退出登录”三种请求时序。
- 未与真实后端确认修复后 `channel-state` 的完整快照字段和响应；本地测试只证明前端不会在身份缺失时发起 `LOGGED_IN` 请求。
- 自动采集开关仍为 `AUTO_BOSS_COLLECTION_ENABLED = false`，本次不恢复桌面端启动自动采集。

## 证据

- `src/util/aiRecruitChannelSync.js`
- `src/util/aiRecruitChannelSyncPolicy.js`
- `src/util/aiRecruitChannelSyncPolicy.test.js`
- `src/util/aiRecruitChannelSyncRetry.js`
- `src/util/aiRecruitChannelSyncRetry.test.js`
- `src/util/aiRecruitChannelStatePayload.js`
- `src/util/aiRecruitClientSession.js`
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`
