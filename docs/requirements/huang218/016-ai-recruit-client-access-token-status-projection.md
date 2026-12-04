# AI 寻聘客户端状态合并招聘 Token 有效性

最后更新：2026-11-28

状态：已实现待联调；活动任务处理部分由 039 取代

> 2026-12-02 更新：招聘 noauth 请求实际返回授权失效时，客户端现在会停止活动任务并通过既有 `CLOSED` 心跳终止会话，详见 [039](039-ai-recruit-recruit-token-failure-task-stop.md)。本文保留的布尔有效性投影和 Token 恢复在线投影仍然有效；下文“不停止正在执行的任务”仅代表 016 当时行为，不再作为当前约定。

## 背景

桌面端进程在线时，心跳会持续让 i快招把客户端投影为 `READY/BUSY`。但招聘 noauth `accessToken` 过期后，招聘侧仍按桌面端进程状态显示客户端在线，机器人开关无法手动关闭，用户只能回到招聘侧重新打开客户端。

桌面端主进程已经通过 `window.api.ihrBridge.getAccessTokenStatus()` 提供 Token 是否存在的状态，返回 `hasToken/expireAt/remainMs/expired`。该状态包含临近过期的刷新缓冲，不暴露 Token 本体。

## 目标

- 每次客户端心跳读取招聘 Token 状态，并只向 i快招上报布尔值 `recruitAccessTokenValid`。
- Token 无效时，招聘侧读取的客户端投影进入 `OFFLINE`。
- Token 恢复后，下一次心跳自动恢复原 `READY/BUSY` 等生命周期投影，不要求重新登录 i快招。
- 016 当时约定不把 Token 无效当作客户端会话错误；该活动任务处理方式已由 039 取代。
- 所有 `CLIENT_SESSION_CHANGED` 发布点使用同一有效状态转换，避免渠道状态或日计划事件短暂覆盖离线状态。

## 非目标

- 不传输、持久化或记录 Token 本体、完整过期时间或 Cookie。
- 不新增客户端会话状态枚举、数据库表、字段、索引或迁移。
- 016 未修改任务调度、租约续期、搜索、回复或 BOSS 自动化执行状态机；授权失效停机由 039 单独实现。
- 不修改招聘前端和招聘后端已有的 `OFFLINE` 展示逻辑。

## 范围

- `src/util/aiRecruitClientHeartbeat.js`
- `src/util/aiRecruitClientSession.js`
- `src/util/aiRecruitClientHeartbeat.test.js`
- i快招后端的客户端心跳、会话投影、渠道状态和日计划事件发布点

## 实现方案

1. 心跳发送前调用 preload 的 `getAccessTokenStatus()`；只有 `hasToken=true && expired=false` 才上报 `true`，其余已实现状态上报 `false`。
2. 旧版 preload 没有 `getAccessTokenStatus()` 时不发送该字段，保持旧客户端兼容；状态接口存在但调用异常时失败关闭为 `false`。
3. 心跳 payload 只在布尔值明确时增加 `recruitAccessTokenValid`，不包含任何 Token 或过期时间字段。
4. i快招后端收到 `false` 时使用现有 `ai_client_session.last_error_code` 保存内部标记 `RECRUIT_ACCESS_TOKEN_EXPIRED`，不修改持久化生命周期 `state`。
5. 发给招聘的 `CLIENT_SESSION_CHANGED.state` 由生命周期状态和标记共同计算：标记存在且不是 `CLOSED/ERROR` 时投影 `OFFLINE`，否则保留原状态。
6. 心跳、渠道状态和日计划进入 `READY` 三类会话事件统一经过该转换；心跳响应 `state` 仍返回真实生命周期，`connectionState` 返回 `ONLINE/OFFLINE`。
7. 收到 `true` 时仅清除本功能设置的标记，并立即发布恢复后的原生命周期状态。

## 验收

- [x] Token 有效、过期、缺失和状态接口异常时，前端得到明确的布尔值或旧客户端兼容的空值。
- [x] 心跳 payload 不包含 Token 本体、过期时间或 Cookie。
- [x] Token 无效时 i快招持久化会话仍为 `READY/BUSY`，心跳响应 `connectionState=OFFLINE`。
- [x] Token 无效时 `CLIENT_SESSION_CHANGED.state=OFFLINE` 且携带 `lastErrorCode=RECRUIT_ACCESS_TOKEN_EXPIRED`。
- [x] Token 恢复后清除标记并恢复原生命周期投影。
- [x] 渠道状态和日计划 `READY` 事件不会把仍有标记的客户端投影覆盖回在线。
- [x] 前端定向 Node 测试、全量 182 个工具测试、目标 ESLint、根目录 lint 和 Web build 通过；后端三个定向测试类及全量 529 个测试通过。
- [ ] 真实 Electron 客户端与测试环境验证 Token 过期、重新打开招聘页面、自动恢复和招聘机器人开关状态。

## 风险与回滚

- Token 状态读取使用 preload 的临近过期缓冲，可能在真实过期前约 60 秒即显示离线，这是为了阻止即将失效的 noauth 调用。
- 016 只改变招聘投影语义，不阻止 i快招会话继续续租任务；该限制已由 039 的请求级授权失效门禁取代。
- 回滚前端可停止上报字段；回滚后端会恢复仅按桌面端心跳计算在线状态。两者都不需要数据库迁移。已有标记可通过下一次携带 `true` 的心跳自动清除，也可人工清空 `last_error_code`。
