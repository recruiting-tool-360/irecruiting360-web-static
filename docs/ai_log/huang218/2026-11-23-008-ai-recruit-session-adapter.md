# 2026-11-23-008 AI 寻聘客户端会话、适配器契约与退出闭环

## 范围

- 完成 `IHF-01` 至 `IHF-05` 的桌面端基础能力：渠道适配器契约、统一 API 错误模型、SSO 后创建客户端会话、10 秒心跳和账号/公司上下文变化后的会话重建。
- 收口 `IHF-26` 至 `IHF-29`：正常/异常退出、旧配置入口开关、敏感日志收敛和职位画像招聘权威源。
- 不修改现有 deep link、SSO、launch payload 或 `satoken` 登录协议。

## 实现

### 渠道适配器与兼容版本

- 新增 `src/util/aiRecruitChannelAdapter.js`，声明桌面端适配器契约版本、统一能力枚举、BOSS 能力和版本兼容规则。
- BOSS 当前声明自动搜索、列表预筛、详情、自动打招呼、回复求简历、未读扫描、附件简历、动作确认、账号权益和职位权益能力；不声明多公司上下文能力。
- `channel-state` 构造时校验 `adapterVersion` 主版本和 `extSchemaVersion`，不支持时失败关闭，不提交快照。
- `BossData` 的默认适配器版本改为与 BOSS 归一化常量同源，避免前后不一致。

### API 错误与会话

- 新增 `src/util/aiRecruitApiError.js`，把网络、超时、企业映射、SSO 企业不一致、实例冲突、会话上下文变化和会话版本失效等错误归一为稳定错误码及 `retryable` 标记。
- `session/open` 成功响应必须包含 `clientInstanceId/clientSessionId/sessionEpoch`，缺失时不进入在线状态。
- 客户端会话按“招聘用户 + 招聘企业”隔离；同一进程切换用户或企业时先关闭旧会话，再生成新的 `openRequestId` 和 `clientSessionId`。
- `clientInstanceId` 继续按企业作用域持久化；后端返回新值后覆盖当前企业的安装实例标识。
- 渠道状态接口返回 `SESSION_CONTEXT_CHANGED` 时清理旧本地会话并重新调用 `session/open`，再重试一次渠道状态上报。

### 心跳与 SSE

- SSO 成功后立即发送第一次心跳，之后每 10 秒发送一次。
- 单次失败标记 `UNSTABLE`，连续三次失败标记 `OFFLINE`；下一次心跳成功自动恢复 `ONLINE`。
- 浏览器 `online` 事件会立即触发补发心跳；SSE 仍沿用现有指数退避、页面恢复和网络恢复重连。
- SSE 连接继续使用现有 `satoken`，在会话就绪后追加 `clientSessionId/sessionEpoch`。会话变化会主动重建 SSE。
- 快照只在上报登录态后、且当前登录周期内采集时间足够新的情况下向服务端提交，避免切换 BOSS 账号后把上一个账号的缓存职位当成当前账号数据。

### 退出、回滚和日志

- 主动退出和认证失效退出在删除 `satoken` 前尝试上报 `CLOSED`，并清理 Electron 持久化 launcher 数据；失败不阻塞退出。
- Electron 窗口关闭前通过 `app:before-quit` 与 SPA 做短时握手，正常关闭时由 SPA 发送关闭心跳；页面崩溃或无响应时由服务端心跳超时兜底。
- 旧 AI 寻聘设置入口由 `VUE_APP_AI_RECRUIT_LEGACY_SETTINGS_VISIBLE` 控制，默认隐藏，显式开启时回滚。
- AI 寻聘、简历导入、评分、SSO、任务、附件和 Electron bridge 日志统一脱敏，不打印完整简历、候选人、Token、Cookie、Deep Link、URL 查询参数或 SSO payload。
- 职位画像保存后以招聘侧重新读取的权威画像覆盖本地显示；保存失败保留编辑态，聚合搜索前不允许使用未保存本地画像继续提交。

## 验证

```bash
node --test src/util/*.test.js
```

结果：62 个测试通过，0 失败。新增覆盖：版本不兼容失败关闭、重复/未知能力拒绝、稳定 API 错误码、可重试判定和失败响应关闭。

```bash
npm run lint
```

结果：通过。

```bash
npm run build
```

结果：Web SPA 构建成功，仅有仓库既有 CSS 注释、CSS target 和大 chunk warning。

```bash
cd electron && npm run build
```

结果：Node/Web typecheck 和 Electron main/preload/renderer 构建均成功。

## 未验证与边界

- 尚未与 i快招后端真实 `session/open`、心跳和 `channel-state` 接口联调；当前验证基于接口契约、纯函数测试和构建。
- 未使用两个真实 BOSS 账号完成“登录、切换账号、切换公司、重新登录”长跑；服务端返回 `SESSION_CONTEXT_CHANGED` 的恢复路径已实现，但仍需联调确认。
- 正常退出握手依赖 SPA 仍可执行脚本；崩溃、强制结束进程和断网退出仍以服务端 30 秒心跳超时为主要兜底。
- BOSS 自动采集仍由 `AUTO_BOSS_COLLECTION_ENABLED = false` 临时关闭；恢复自动采集后需要重新验证登录周期内快照上报。
- Electron 全量 lint 仍受既有 `build/afterPack.js`、`scripts/*.js` 和未改造文件影响；本轮以 Electron build/typecheck 作为桌面端验证证据，未声称全量 lint 通过。

## 证据

- `src/util/aiRecruitChannelAdapter.js`
- `src/util/aiRecruitApiError.js`
- `src/util/aiRecruitClientSession.js`
- `src/util/aiRecruitChannelSync.js`
- `src/util/aiRecruitChannelStatePayload.js`
- `src/store/modules/AiRecruitClient.js`
- `src/pages/login/SSOLogin.vue`
- `src/pages/login/SSOLogin2.vue`
- `src/components/sse/SseManager.vue`
- `src/util/aiRecruitLogoutCleanup.js`
- `src/util/logRedaction.js`
- `src/components/clients/JobProfileCard.vue`
- `src/util/portrait/profilePersistence.js`
- `docs/plans/huang218/001-ai-recruit-v2.1-frontend-delivery.md`
