# 006 BOSS RPA 职位源与会话就绪提示

最后更新：2026-11-27

状态：已实现待真机联调

## 背景

职位画像卡片中的“BOSS直聘职位”下拉当前读取 `BossData.jobList`。该列表由 Electron 客户端监听 BOSS 页面自然请求后归一化，不来自招聘职位接口，也不通过 `fetch` 或 `universalRequest` 主动请求 BOSS 业务接口。用户看到的可选职位（如“产品经理 (10-11K)”）属于当前 BOSS 账号的 RPA 快照。

同一卡片还会请求 `GET /ai-recruit/client/manual-search-context`。该接口只查找 `READY/BUSY` 的客户端会话；仅有招聘 SSO 登录、客户端 `session/open` 成功或 BOSS 页面已登录都不等于可执行会话。i快招后端只有在渠道账号、职位快照和招聘配置同步完整，并收到招聘侧 `EXECUTION_CONTEXT_PUBLISHED` 后才把会话推进到 `READY`。

本次还发现初始心跳存在确定性问题：`session/open` 成功后本地 `channelStateVersion` 为 `0`，但后端心跳要求该值大于 `0`，因此首个及后续心跳会持续返回 `CHANNEL_STATE_VERSION_REQUIRED`，本地也一直误显示“客户端已连接”。

## 目标

- 明确职位画像卡片的 BOSS 职位只使用 RPA 快照中具有 `externalJobId/encryptJobId` 的开放职位。
- 修复新客户端会话初始 `channelStateVersion=0` 导致心跳被后端拒绝的问题。
- 区分“会话已打开但心跳尚未确认”和“客户端已连接”。
- `CLIENT_SESSION_NOT_READY` 展示具体同步语义，并在客户端会话进入 `READY/BUSY` 后自动重试招聘配置。

## 非目标

- 不调整后端 `manual-search-context` 的 READY/BUSY 门禁。
- 006 本身不恢复 BOSS 自动采集；职位分页随后由 007 单独恢复。
- 不把第一页 `PARTIAL` 快照伪装为完整 `channel-state` 身份上报。
- 不修改招聘侧同步表结构或接口契约。

## 实施

- `AIProfileActionPanel.vue` 继续从 `store.getters.getBossJobList` 构造下拉；只保留开放且具有 RPA 职位 ID 的条目，不再用职位名或数字 `jobId` 兜底成后端绑定 ID。
- 新增 `aiRecruitChannelStateVersion.js`，为每个新客户端会话生成大于 `0` 且单调递增的 `channelStateVersion`。
- `ensureAiRecruitClientSession` 在 `session/open` 成功时写入初始版本；恢复同进程已有会话时也补齐旧状态中的 `0`。
- 会话打开后连接状态先为 `CONNECTING`，只有心跳成功返回后才更新为 `ONLINE`；一次失败为 `UNSTABLE`，连续三次为 `OFFLINE`。
- 画像卡保存 `manualContextErrorCode`。错误为 `CLIENT_SESSION_NOT_READY` 时显示渠道账号、职位和配置尚未同步完成；监听客户端状态，在心跳返回 `READY/BUSY` 后自动重新读取上下文。
- 将“可展示本地 RPA 职位”和“可读取招聘侧手搜上下文”拆成两个条件：只要 `BossData` 中存在当前 BOSS 账号的完整职位、当前不在采集且有开放职位选项，职位画像卡和重试配置卡就可以展示下拉；招聘侧上下文仍只在 `READY/BUSY` 时读取。
- 会话尚未就绪时允许用户先选择当前 BOSS 账号下的职位，选择结果暂存在前端；客户端进入 `READY/BUSY`、上下文加载成功后再自动保存关联，不在本地伪造已生效关联。

## 验收

- 新客户端会话第一次心跳的 `channelStateVersion` 大于 `0`。
- 同一进程内 `channelStateVersion` 不回退；后续 `channel-state` 版本继续递增。
- 会话刚创建时 UI 不显示“客户端已连接”，心跳成功后显示。
- BOSS 职位下拉的 `value` 使用 RPA `externalJobId/encryptJobId`。
- `CLIENT_SESSION_NOT_READY` 不再只显示“BOSS 未登录”的歧义文案；会话进入 `READY/BUSY` 后卡片自动重试配置读取。
- BOSS 已登录且本地完整职位快照可用、但客户端会话尚未进入 `READY/BUSY` 时，职位下拉仍展示当前账号的开放职位。
- 会话未就绪时选择的职位不会丢失；上下文到达后自动提交绑定，失败时恢复原选择并提示。

## 请求时机补充修复（2026-11-27）

现场出现一次首屏十余次 `manual-search-context` 失败，根因不是 BOSS 登录失效，而是：

- `ensureAiRecruitClientSession` 尚未完成时，聊天历史中的多个职位画像卡已经立即请求上下文。
- 已执行任务后的历史画像卡虽然 `disabled=true`，原逻辑仍会请求。
- `RetryConfigCard` 的 `actionExecuted=true` 后也仍会请求。
- 后端只接受当前用户和招聘企业下最新 `READY/BUSY` 会话；普通会话打开、BOSS 登录或心跳在线都不满足该门禁。

修复规则：

- 前端只在 Electron 桌面端、卡片可编辑、存在职位和会话 ID、且本地客户端状态为 `READY/BUSY` 时请求 `manual-search-context`。
- 不满足可执行状态时展示“客户端会话正在建立”，不再先发请求制造 `CLIENT_SESSION_NOT_READY`。
- 历史已执行画像卡和 `actionExecuted=true` 的重试配置卡不再请求。
- 相同 `headcountId + chatId` 的并发上下文请求只保留一个网络请求；改绑后的显式刷新使用 `force=true` 绕过合并。
- 本地状态进入 `READY/BUSY` 或卡片从禁用恢复可编辑后，再自动读取上下文。
- 后端保持 `READY/BUSY` 安全门禁，只把错误文案细分为未找到会话、具体非可执行状态和渠道身份未同步完成。

补充验收：

- 会话未进入 `READY/BUSY` 时，不再从聊天历史卡片批量发起上下文请求。
- 已执行卡和只读历史卡不发起上下文请求。
- 会话进入可执行状态后，由当前可编辑卡自动读取配置。
- 直接调用后端时，错误信息能区分“没有会话”和实际生命周期状态。

## 后续变更（2026-11-28）

[012 职位可见性与手动搜索关联](012-ai-recruit-position-visibility-manual-binding.md) 将读取拆分为展示态和严格态：卡片可在客户端会话就绪前使用 `manual-search-context?displayOnly=true` 回显招聘配置和原关联；本需求中的 `READY/BUSY` 门禁继续适用于严格执行上下文和任务创建，不再阻止展示读取。

## 根因结论

截图中的 BOSS 职位下拉不是旧接口数据，数据源已经是 RPA。错误码来自 i快招后端 `AiRecruitManualSearchContextServiceImpl.findActiveSession`：它先按当前用户、企业、BOSS 渠道和 `state IN (READY, BUSY)` 查询；只要没有可执行会话，就统一返回“客户端会话未就绪或 BOSS 尚未登录”。因此 BOSS 页面已登录只能说明渠道登录态有效，不能证明以下链路已完成：

1. 客户端上报了可用于招聘投影的 BOSS 账号和公司。
2. 当前登录周期存在完整职位快照和账号权益。
3. 招聘侧生成并下发执行上下文。
4. 当前客户端会话已被后端推进到 `READY/BUSY`。

## 下拉可见性补充修复（2026-11-27）

现场截图显示 BOSS 已登录、账号权益已经采集，顶部渠道状态正常，但职位画像下拉仍停留在“正在同步当前 BOSS 账号职位…”，底部提示“客户端会话正在建立”。原因是两个组件把 `manual-search-context` 是否已加载当成了职位下拉是否可见的前置条件：

- `RetryConfigCard.vue` 直接要求 `manualContext` 存在后才展示 `BossData.jobList`。
- 会话状态即使已经是 `CHANNEL_LOGGED_IN` 或 `SSO_AUTHENTICATED`，只要还没到 `READY/BUSY`，招聘侧上下文就不会读取，下拉也因此被一起隐藏。
- 这不是 BOSS 职位为空，也不是权益采集失败；`READY/BUSY` 只代表完整渠道状态已上报且招聘侧执行上下文已发布，不应阻断本地 RPA 快照展示。

修复后：

- 两个职位配置卡都用 `canDisplayManualSearchBossJobs` 判断下拉：要求职位快照完整、非采集状态、账号/公司身份存在、存在开放职位，并在有招聘侧当前账号时校验账号一致。
- 下拉可先于执行上下文展示；上下文等待文案继续按客户端状态区分建立会话、BOSS 已登录、同步渠道数据、同步失败等阶段。
- 用户可先选择职位，`pendingBossJobId` 保存待提交选择；上下文就绪后再调用改绑接口，成功后以招聘侧重新读取结果为准。
- 后端 `READY/BUSY` 安全门禁不变，搜索按钮仍要求上下文达到可执行状态。

## 验证

- `node --test src/util/aiRecruitChannelStateVersion.test.js src/util/aiRecruitChannelState.test.js src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.test.js`：17/17 通过。
- `npx eslint` 覆盖本次修改文件：通过。
- `git diff --check`：通过。
- `node --test src/util/aiRecruitManualSearch.test.js`：9/9 通过。
- `node --test src/util/*.test.js`：137/137 通过。
- 针对 `aiRecruitManualSearch.js`、测试和两个职位配置卡的 `npx eslint`：通过。
- 本轮按用户要求不执行 build。

## 遗留

- 当前自动采集关闭时，客户端重启后已有快照仍需要一次当前登录周期内的手动完整采集才能进入全量 `channel-state` 上报。
- 007 已恢复 iframe 分页 RPA，完整职位数与 `totalSize` 一致后才允许进入 READY；真实账号 4 页/63 条职位仍需手工回归。
- 仍需在真实 Electron 客户端确认心跳返回值、客户端会话状态和招聘侧执行上下文是否按预期推进。
- 补充修复后前端工具测试 136/136、定向 `aiRecruitManualSearch.test.js` 8/8、相关 ESLint 通过；后端 `AiRecruitManualSearchContextServiceImplTest` 10/10 通过。按约定未执行 build。
