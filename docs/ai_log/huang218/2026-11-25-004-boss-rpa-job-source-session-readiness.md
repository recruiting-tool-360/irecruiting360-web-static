# BOSS RPA 职位源与会话就绪排查

日期：2026-11-25

## 背景

用户反馈职位画像卡片中的 BOSS 职位下拉展示“产品经理 (10-11K)”，同时卡片提示 `CLIENT_SESSION_NOT_READY: 客户端会话未就绪或 BOSS 尚未登录`。现场客户端已连接，BOSS 也已登录。

## 依据

- `AGENTS.md` 的 Web/Electron 边界、会话安全、风控和验证要求。
- `docs/README.md`、`docs/legacy-docs.md`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、`docs/plans/huang218/001-ai-recruit-v2.1-frontend-delivery.md`。
- V2.1 技术方案、接口设计、BOSS 权益分类和自动化协议原文与当前代码交叉核对。
- i快招后端 `AiRecruitManualSearchContextServiceImpl`、`AiRecruitChannelStateServiceImpl`、`AiRecruitClientSessionServiceImpl`、`AiRecruitDayPlanServiceImpl` 和客户端 API 文档。

## 数据源结论

- `AIProfileActionPanel.vue` 通过 `store.getters.getBossJobList` 读取职位。
- `BossData.js` 的 `jobList` 由 `bossSnapshotCollector.js` 在 BOSS 页面自然请求后归一化并持久化。
- 原下拉逻辑已经使用 RPA 数据，不调用招聘职位列表接口。
- 本次只收紧开放职位和 `externalJobId/encryptJobId` 校验，避免把展示名称当成后端职位绑定 ID。

## 错误链路结论

- 前端请求 `GET /ai-recruit/client/manual-search-context`。
- 后端 `findActiveSession` 只接受当前用户、企业、BOSS 渠道下 `state IN (READY, BUSY)` 的会话。
- `READY` 不是 `session/open` 或 BOSS 登录即可获得；招聘侧需要在渠道账号和职位投影后下发 `EXECUTION_CONTEXT_PUBLISHED`，i快招日计划服务随后推进状态。
- 当前自动采集关闭，且职位调试阶段只保留第一页；已有旧快照不能在重启后的新登录周期直接冒充完整渠道身份，第一页不完整时也不能上报完整 `channel-state`。
- 后端把“没有 READY/BUSY 会话”和“BOSS 未登录”合并为一条错误文案，导致 UI 看起来像登录态错误。

## 修复

- 新增 `src/util/aiRecruitChannelStateVersion.js` 和对应 Node 测试。
- `aiRecruitClientSession.js` 在会话建立或恢复时确保 `channelStateVersion > 0`，避免心跳被后端以 `CHANNEL_STATE_VERSION_REQUIRED` 拒绝。
- `AiRecruitClient.js` 支持保存初始渠道状态版本。
- 会话打开后的连接状态改为 `CONNECTING`，只有心跳成功后才进入 `ONLINE`。
- `AIProfileActionPanel.vue` 只从 RPA 开放职位中生成有效选项；保存 `CLIENT_SESSION_NOT_READY` 错误码并展示渠道同步语义。
- 客户端心跳返回 `READY/BUSY` 后，画像卡自动重试读取招聘配置，无需用户手动点击。

## 验证

- `node --test src/util/aiRecruitChannelStateVersion.test.js src/util/aiRecruitChannelState.test.js src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.test.js`：17/17 通过。
- `npx eslint` 覆盖本次修改文件：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- 本地验证不能证明线上客户端会话已经 READY；需要真实客户端日志和 i快招后端会话表确认当前 `channel-state`、招聘执行上下文和心跳返回。
- 用户当前打开的是开发客户端热更新环境；会话工具模块的首次初始化逻辑通常需要重新加载客户端 SPA 后生效。
