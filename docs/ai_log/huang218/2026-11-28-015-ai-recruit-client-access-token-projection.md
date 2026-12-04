# 2026-11-28-015 AI 寻聘客户端状态合并招聘 Token 有效性

## 基本信息

- 维护者：huang218
- 状态：已实现待联调
- 需求：[016-ai-recruit-client-access-token-status-projection.md](../../requirements/huang218/016-ai-recruit-client-access-token-status-projection.md)
- 决策：[ADR-017](../../adr/huang218/adr.md)

## 依据

- 仓库根 `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`、`architecture`、`adr`、`roadmap` 和 `data-model`。
- `docs/07-ihr-client-usage.md` 的 accessToken / noauth 接入约定。
- `docs/ai-recruit-v2.1-technical-design-legacy-launch.md` 和接口设计中的客户端会话、心跳、`CLIENT_SESSION_CHANGED` 以及招聘投影读取边界。
- 当前代码：`electron/src/main/ihrBridge.ts`、`electron/src/preload/index.ts`、`src/util/aiRecruitClientSession.js` 和 i快招客户端会话/渠道状态/日计划服务。

## 问题定位

1. 招聘侧机器人开关读取客户端投影，而投影只根据桌面端心跳判断在线。
2. 桌面端主进程能判断招聘 Token 是否存在和临近过期，但心跳未携带该状态。
3. 招聘 Token 过期后招聘侧仍显示客户端在线，开关无法通过客户端状态关闭。
4. 直接把 Token 失效写入 `ERROR/CLOSED` 会终止会话和任务，不符合“只合并状态”的目标。

## 实现

1. 新增 `src/util/aiRecruitClientHeartbeat.js`，统一读取 `getAccessTokenStatus()`、转换布尔有效性和构造心跳 payload。
2. 有效条件严格为 `hasToken=true && expired=false`；接口调用异常按无效处理，旧 preload 没有接口时返回空值并省略字段。
3. 普通心跳携带同一布尔值，payload 不包含 Token、过期时间或 Cookie；`pagehide` 终止心跳保持直接 keepalive，避免先等待异步 IPC 导致关闭事件丢失。
4. i快招后端新增 `AiRecruitClientSessionProjection`：持久化会话生命周期与 `last_error_code` 共同决定招聘投影状态。
5. 心跳收到 `false` 时写入 `RECRUIT_ACCESS_TOKEN_EXPIRED`，收到 `true` 时只清除该标记；会话 `state` 不修改。
6. 心跳、渠道状态、日计划和关闭事件统一调用投影函数。Token 无效且非终态时输出 `OFFLINE`，渠道状态或日计划事件不会覆盖。
7. 心跳响应保留真实 `state`，`connectionState` 返回 `OFFLINE`；前端不会把 `OFFLINE` 写入本地生命周期。

## 验证

- `node --test src/util/aiRecruitClientHeartbeat.test.js`：5/5 通过，覆盖有效、过期、无 Token、旧 preload、接口异常和 payload 不含敏感字段。
- `node --test src/util/*.test.js`：182/182 通过，0 fail、0 cancelled、0 skipped。
- `npx eslint src/util/aiRecruitClientHeartbeat.js src/util/aiRecruitClientHeartbeat.test.js src/util/aiRecruitClientSession.js`：通过。
- 根目录 `npm run lint`：通过，0 error；输出 1512 个既存 `no-console` warning。
- `npm run build`：通过，仅有既存 CSS 压缩、chunk 体积和 browserslist warning。
- i快招定向 Maven：`AiRecruitClientSessionServiceImplTest`、`AiRecruitChannelStateServiceImplTest`、`AiRecruitDayPlanServiceImplTest` 共 27 个测试通过，0 failure、0 error、0 skipped，Maven reactor success。
- i快招全量 Maven：529 个测试通过，0 failure、0 error、3 skipped，Maven reactor success。
- 两个仓库 `git diff --check`：通过。

## 未验证与回滚

- 未在真实 Electron 客户端验证 Token 过期、招聘侧重新打开授权、机器人开关和下一次心跳恢复。
- 未部署测试环境，未执行真实招聘服务态事件消费验证。
- 回滚前端会停止上报字段；回滚后端会恢复原有生命周期投影。无数据库迁移；残留标记可由下一次 `true` 心跳清除。
