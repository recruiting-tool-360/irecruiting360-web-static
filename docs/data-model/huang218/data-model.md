# irecruiting360-web-static：数据模型

最后更新：2026-12-29

## 回复点击复核

`automation:clickOnTab` 可选参数 `replyGuard` 仅在本次点击使用。空对象指定主文档和严格命中。frameIndex 缺省或 -1 表示主文档，非负数为一级 iframe 下标。label 仅限未读、求简历、换电话和换微信。dataId 来自扫描到的会话行，页面暴露选中状态时核对，不持久化或写入诊断。

## 搜索简历取帧耗时

每次 search / screenshot.frame 只记录本次尝试，单位为毫秒。未进入阶段省略，0 表示不足计时精度或同一毫秒完成。

| 字段 | 范围 |
| --- | --- |
| frameStage | 最后进入的阶段 IPC、DECODE、CANVAS_CROP 或 PNG_EXPORT |
| ipcMs | 主页调用 captureTab 至收到响应或等待终止，含主进程耗时和调度等待 |
| mainDurationMs | 保留原口径，主进程取帧至 PNG 编码结束 |
| mainBase64Ms | 主进程将 PNG 转成 Base64 的时间，成功响应可选 |
| decodeMs | 主页创建 Image、设置数据源并等待 decode |
| canvasCropMs | 裁剪坐标换算、Canvas 初始化及 drawImage |
| pngExportMs | toDataURL、结果组装及收尾 |

ipcMs 已经包含两段主进程耗时。差值还包括调度、序列化及跨进程传递。frameStage 仅指最后进入的阶段，定位瓶颈时对比各段数值。

## 任务后台执行保护

app:task-active 只接收布尔值。power.guard 记录 onBattery、blockerActive、homeThrottled、bossThrottled、windowVisible、windowFocused、windowMinimized、mainLagMs 和 signalAgeMs。heartbeat.health 记录 webLagMs、heartbeatPending、healthyAgeMs、tokenReadMs 与总耗时 durationMs。电池供电不代表 Windows 已开启省电模式。

## 招聘画像模板与默认十三薪

历任公司使用 EMPLOYMENT，工作稳定性使用 EMPLOYMENT_TIME。薪资 display_value 兼容旧格式及带薪数区间的文本，金额按元展示。

## 搜索简历截图 IPC

取帧可携带 repaint、restoreViewport、deadline。resumeDrag 传入 tabId、operationId、x、startY、endY、steps、deadline，截止时间使用 Unix 毫秒。结果包含 ok、code、stage、durationMs、eventCount、safe。cancelResumeDrag 按标签和操作编号取消。运行状态不持久化，日志仅记录受限的状态、操作耗时、空帧数和窗口标记。

## 画像月薪统一为元

卡片和编辑框共用月薪解析，兼容万、千、K、元、单边及混合单位。保留薪数后缀，不改原始消息。等值比较使用元，历史未知格式保留原文。

## 画像评分格式和多轮确认

手动编辑保留分值原文，先校验正整数格式再生成数字载荷。格式错误时禁用保存并阻止从搜索提交。历史同维度同规则空分可保留，字母、空格等错误输入不能按空分放行。

## 加减分确认与历史空分值兼容

沿用 score 和待确认消息结构。加减分均为 1 至 10 的正整数，减分方向由 PENALTY 表达。两组分别最多 10 分，不参与权重 90 分的分配。原维度原规则的历史空值保留为空。

## 多轮权重确认与主动展示画像

流式和静态响应增加布尔字段 `showProfileCard` 和 `profileDraft`，分别表示主动展示、展示的是本地草稿。历史 Map 使用字符串形式的 `showProfileCard`，未发布草稿沿用 `profileChanged`。旧消息仍支持 `[&AI_SEARCH&]`。内部权重方案不返回前端。

## 待确认方案版本校验与自动搜索

画像接口可返回 weightExpiry 失效提示或 weightCheckError 校验失败提示。静态和流式聊天返回 weightExpired，失效时 positionProfile 为最新画像，profileChanged、weightPending 和 searchReady 均为 false。历史响应已含失效消息，按消息 ID 去重。无需数据库迁移。

## 搜索前确认是否放弃权重修改

GET `/ihire/chat/refreshHarnessProfile` 返回的 `data.weightConfirmation` 在有待确认方案时含 `id` 和 `summary`。POST `/ihire/chat/discardWeightPlan` 传查询参数 `chatId` 和 `planId`。成功返回助手消息，其中 `weightPending` 是字符串 `false`。方案不匹配、无权访问或并发更新返回空对象，客户端停止本次搜索。无需数据库迁移。

## 职位画像权重确认

流式及静态聊天响应新增布尔字段 `weightPending`，会话历史中为字符串。按会话取最近一次明确的状态，忽略无此字段的任务消息。待确认时 `profileChanged` 和 `searchReady` 均为 false。

## 职位画像版本校验

编辑基线由画像主体 ID、版本编码及状态组成。i快招提交 expectedProfileId、expectedProfileVersion 和 expectedProfileStatus，由招聘 i 快招代理读取平台当前画像比较，平台保存协议保持不变。CANDIDATE 和 PUBLISHED 分开校验，无需新增数据库字段。

## 职位画像规则与搜索保存

职位画像的 structured 和 tagContent 仅包含已有维度。标签的 rule_type 支持六种规则，weight 表示权重，score 表示加扣分。空标签组表示缺失，明确选择「不限」的维度保留。

## 简历滚动事件

搜索 screenshot.scroll 按截图尝试递增 scrollIndex，记录 START 和 DISPATCHED，沿用已有的位移确认和校验结果。回复 candidate.online_resume.scroll 的 PLAN 保存 dwellMs 和 scrollCount，每轮从 1 编号，按 inputMode 记录 START、SUCCESS、TIMEOUT 或 FAILED。durationMs 单位为毫秒，requestedDeltaY 和 actualDelta 单位为像素。回复取本轮首个变化容器的位移，changedCount 为变化容器数。无可比较采样时省略位移。候选人序号从 0 开始。

## 职位响应导出

jobBatch 新增可选 pages、complete，rows 可在有响应时为空。每页追加 jobs.response，包含 collectionId、请求页 page、type、原始 JSON 正文 bodyJson、原始数组长度 rawCount、解析数 normalizedCount、整批开放明细数 jobCount 和列表完整标记 complete。缺失或非数组时 rawCount 为 null，空数组为 0。解析未完成时 normalizedCount 为 null。channel.state 的 REQUEST 记录实际构造的上报条数，RESPONSE 记录服务端返回条数。

## 渠道职位快照协议

`channelStateVersion` 用于会话内请求排序和去重。`jobSnapshotVersion` 是服务端受理完整列表的递增版本，空数组也签发，缺少 jobs 时不推进。采集时间另看 occurredAt。下游 `channelJobSnapshotId` 为渠道职位 ID 加冒号和版本，超过 64 字符时使用名称型 UUID 替代前缀，externalJobId 保持原值。

## BOSS 开放职位权益与不限查看额度

「开放中」列表的 normalizedJobStatus 统一为 OPEN，旧版列表按 jobStatus 0/2 判定。开放职位仅内层路径包含 /vip/paid_rights_use 时使用 PURCHASED，其余使用 ACCOUNT_POOL。保留原始 jobStatus、rawRightsSource 和诊断原因，不再生成 proxyAccountPool。额度可信度独立计算，零额度仍为零。

账号查看项（countType 1）的 limit 或 usedCount 明确包含「不限」或「无限制」时，`channelExt.boss.accountPrivileges.viewQuota.unlimited=true`，保留已用量，总额和剩余量为 null。单纯零值和缺失不产生该标记。运行日志 `accountPrivileges.view` 的状态为 UNLIMITED、LIMITED 或 UNKNOWN。

## AI 寻聘职位画像当前版本

| 数据项 | 来源 | 持久化/用途 |
| --- | --- | --- |
| `positionHarnessProfileId` | 招聘 `application/position` | 写入 `conversation_history.position_harness_profile_id`，任务快照冻结后用于定位画像主体 |
| `positionHarnessProfileVersionId` | 招聘 `application/position` | 仅前端变更检测，长整型 JSON 字符串；不新增 chat 列 |
| `positionHarnessProfileVersionCode` | 招聘 `application/position` | 写入 `conversation_history.harness_profile_version` |
| `positionHarnessProfileStatus` | 招聘 `application/position` | 写入 `conversation_history.position_harness_profile_status` |
| `harnessProfileVersion` | `createChatPlus` 请求/响应 | 后端既有画像版本编码字段 |

招聘只在画像状态 `EFFECTIVE` 时返回版本 ID 和版本编码。i快招同步时允许接口省略画像字段，此时前端和后端都保留已有值。AI 任务评分前按冻结画像主体 ID 查询招聘当前画像，以查询结果构造仅用于评分的 `SearchConditionDO`；数据库 `search_condition.id` 不进入 AI 评分条件。该契约不新增表、字段、索引或迁移。

## 核对来源

- Vuex 模块：`src/store/index.js`、`src/store/modules/`。
- API 与 SSE：`src/api/`、`docs/05-api-contract.md`、`docs/10-frontend-task-sse-integration.md`、`docs/11-task-channel-execute-and-detail.md`。
- Electron 会话与桥接：`electron/src/main/recruitBridge.ts`、`electron/src/main/ihrBridge.ts`、`electron/src/preload/index.ts`。
- BOSS 本地快照：`src/util/automation/bossSnapshotCollector.js`、`src/util/automation/bossSnapshotNormalizer.js`、`src/store/modules/BossData.js`、`src/util/aiRecruitChannelSyncPolicy.js`、`electron/src/main/cdpInputDispatcher.ts`。
- 客户端启动参数：`src/pages/login/ClientLauncher.vue`、`electron/src/main/util/deepLinkCodec.ts`。
- V2.1 候选契约：`docs/ai-recruit-v2.1-technical-design-legacy-launch.md`、`docs/ai-recruit-v2.1-interface-design-legacy-launch.md`、`docs/ai-recruit-v2.1-table-design-legacy-launch.md`。

本仓库没有前端数据库、Entity、Mapper 或数据库迁移。以下描述仅覆盖已核对的本地状态和接口边界，不代表后端表结构。

## 对象与标识

| 对象             | 标识与用途                                                                                                                                                                                                      | 权威来源                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 用户与会话       | 用户信息、登录配置、当前聊天和职位选择由 Vuex 与后端接口维护。                                                                                                                                                  | `UserConfig.js`、`ChatConfig.js`、`chatList.js`                                     |
| 搜索任务         | `taskId`、`taskChannelId` 和渠道任务状态驱动搜索、SSE、结果查看和恢复。                                                                                                                                         | `SearchTasks.js`、任务 API/SSE                                                      |
| 搜索任务会话身份 | `chatId` 是后端执行键，`uiChatId` 是左侧会话 UUID；自动任务的数字 `headcountId` 必须映射到聊天列表 `positionId` 后才能用于 UI。                                                                                 | `SearchTasks.js`、`chatSelection.js`、`conversation_history`                        |
| 渠道配置         | 渠道启用状态、职位条件和采集配置按渠道 key 管理。                                                                                                                                                               | `ChannelConfig.js`、`src/pluginSrc/`                                                |
| BOSS 职位与推荐  | 本地职位快照使用 `externalJobId/encryptJobId`；推荐牛人按职位和任务上下文分桶。                                                                                                                                 | `BossData.js`、`BossRecommendData.js`、`bossSnapshotNormalizer.js`                  |
| BOSS 本地快照    | 账号、公司、完整职位、账号权益和购买职位权益的阶段化本地快照。                                                                                                                                                  | `bossSnapshotCollector.js`、`BossData.js`                                           |
| 查看历史结果     | 查看历史任务时按 `taskId` 隔离，避免污染当前运行任务状态。                                                                                                                                                      | `ViewingResults.js`                                                                 |
| 客户端启动参数   | 深链和 iframe 启动数据包含 action/intent、登录上下文和业务载荷。                                                                                                                                                | `ClientLauncher.vue`、deep link codec                                               |
| 客户端运行会话   | `recruitUserId + recruitCompanyId` 隔离；`clientInstanceId` 持久化，`clientSessionId/sessionEpoch` 只属于当前进程。                                                                                             | `AiRecruitClient.js`、`aiRecruitClientSession.js`                                   |
| 招聘 Token 状态  | 心跳只上报 `recruitAccessTokenValid` 布尔值，不上传 Token、过期时间或 Cookie；后端以 `last_error_code=RECRUIT_ACCESS_TOKEN_EXPIRED` 表示招聘投影离线。                                                          | `aiRecruitClientHeartbeat.js`、i 快招 `ai_client_session`                           |
| 招聘授权失效状态 | 运行期 `recruitAuthFailure` 保存 `tokenGeneration/gatewayCode/httpStatus/message/sourcePath/occurredAt`，不保存 Token；主进程另以单调 `tokenGeneration` 去重迟到失败。                                          | `aiRecruitAuthFailure.js`、`ihrBridge.ts`、`AiRecruitClient.js`                     |
| 渠道适配器元数据 | `channelCode/adapterVersion/extSchemaVersion/contractVersion/capabilities`，不兼容时失败关闭。                                                                                                                  | `aiRecruitChannelAdapter.js`                                                        |
| 回复任务运行态   | `taskId/taskChannelId/taskLeaseEpoch`、当前执行状态和最近错误。                                                                                                                                                 | `AiRecruitClient.js`、`aiRecruitReplyTaskRunner.js`                                 |
| 回复任务触发响应 | `dayPlanId/planVersion/status/replyTaskId/eligibleChannelCount` 来自触发接口响应，写入当前日计划快照。                                                                                                          | `SettingsModal.vue`、`AiRecruitClient.js`                                           |
| 回复任务本轮停止 | `REPLY_RUNNING` 时才允许停止；前端登记 `taskId + taskLeaseEpoch` 的本地停止标记，后端返回 `REPLY_WAITING/COMPLETED`。                                                                                           | `AiRecruitRuntimePanel.vue`、`aiRecruitReplyTaskRunner.js`、`ReplyTaskApi.js`       |
| 回复动作结果     | 固定文案、求简历、换电话、换微信的动作状态和幂等键。                                                                                                                                                            | `aiRecruitReplyTask.js`、后端 `reply_task_candidate.action_state_json`              |
| 回复固定文案池   | 20 条本地运行期文案；旧默认或空白配置在发送动作时随机选择，非默认自定义文案优先。不持久化最终选中的聊天正文。                                                                                                   | `aiRecruitReplyTask.js`、`aiRecruitReplyTaskRunner.js`                              |
| 回复回访状态     | `FOLLOW_UP_RESPONSE/NEW_UNREAD/FOLLOW_UP_CLOSED`、30 天有效期、稳定定位哈希和历史动作复用。                                                                                                                     | `aiRecruitReplyTask.js`、`bossReplyScanner.js`、`aiRecruitRuntimeState.js`          |
| 回复权益弹窗     | 运行期商业弹窗分类；命中后当前职位使用 `BOSS_ENTITLEMENT_REQUIRED` 失败，不持久化弹窗 DOM 或文案。                                                                                                              | `bossEntitlementDialog.js`、`bossReplyScanner.js`、回复执行器                       |
| 回复附件状态     | iframe 截图内容哈希、上传文件、评分状态、当前职位分数线和导入状态，不保存原始下载 URL。                                                                                                                         | `aiRecruitReplyAttachment.js`、回复附件后端接口                                     |
| 在线简历浏览     | 附件禁用后的运行期动作：按钮/弹窗状态、滚动次数、4-8 秒停留和关闭结果只用于日志，不保存简历正文或原始 URL。                                                                                                     | `bossReplyScanner.js`、回复执行器                                                   |
| 回复运行面板     | SSE 任务活动和本地回复执行器共同派生的只读展示状态，不持久化。                                                                                                                                                  | `AiRecruitClient.js`、`aiRecruitRuntimeState.js`、运行面板组件                      |
| 列表批量预筛     | `taskId/taskChannelId/prefilterBatchNo/uniqSign` 把异步批次结果映射回本地候选人。                                                                                                                               | `aiRecruitPrefilter.js`、`SearchTaskApi.js`、`IndexPage.vue`                        |
| 搜索停止策略     | `filterMode` 决定期望简历数、沟通额度和 `shouldContinue=null` 的业务含义。                                                                                                                                      | `aiRecruitTaskExecutionGuard.js`、`aiRecruitManualSearch.js`、批次完成 SSE          |
| 结果条件兼容     | 渠道值优先，其次请求值；AI 任务两者为空时允许后端使用 `conversation_history.initial_search_condition_id`。该值只兼容旧结果行，不成为新的搜索条件事实。                                                          | 任务渠道、`taskResumeBridge.js`、`taskResultCondition.js`、`recommendClientOutcome` |
| 打招呼额度       | `allocatedLimit/aiUsedCount/accountRemainingCount/effectiveRemainingCount` 只保存运行时状态，最终以服务端校验为准。                                                                                             | `aiRecruitSearchGreetingRunner.js`、`aiRecruitTaskContext.js`、`IndexPage.vue`      |
| 搜索执行时间窗   | `filterMode` 决定前端执行窗口；仅筛选全天，打招呼搜索和回复为 `08:00-24:00`，缺失时失败关闭。                                                                                                                   | 任务配置快照、渠道 `searchTaskConfig`、手动执行快照                                 |
| 手搜职位关联状态 | `bindingStatus/previousBinding/currentAccount/bindingSelectionRequired` 区分原关联与当前 BOSS 账号；`clientSessionReady/clientSessionState` 表示展示态可执行性，`bindingLocks` 表示其他系统职位占用的渠道职位。 | `aiRecruitManualSearch.js`、`AIProfileActionPanel.vue`、`RetryConfigCard.vue`       |
| 左侧职位可见性   | 在招白名单内的聊天职位还需要 `jobProfileEnabled=true` 且 `aiRecruitEnabled=true`。                                                                                                                              | `applicationPositions.js`、`LeftMenu.vue`                                           |
| 左侧职位选中状态 | 当前有效会话优先；当前会话为空时恢复持久化 `chosenJobId`；候选人来源 `headcountId` 只在两者均无效时兜底。`positionId` 与聊天 `id` 按字符串匹配。                                                                | `chatSelection.js`、`LeftMenu.vue`                                                  |

字段名、必填性、后端唯一性和状态枚举以实现及对应接口文档为准。前端不得自行补齐不确定字段或把设计稿字段当作后端事实。

## 搜索任务会话身份

- `task.chatId` 继续作为 `/execute`、`/results`、`/finish` 的执行键，不因 UI 展示改名或覆盖。
- `task.uiChatId` 只用于左侧职位选中、任务状态卡、评分状态锚点、提示消息和完成卡定位。
- 自动任务可从聊天列表按 `headcountId/positionId` 映射 `uiChatId`；列表未加载时只有 UUID 形式的 `chatId` 可直接作为 UI 会话。
- 旧任务按 `chatId`、`uiChatId`、`positionId`、`headcountId` 的联合身份匹配，字符串和数字 ID 统一转字符串比较。
- 新自动任务创建和完成卡写入优先使用真实会话 UUID，查不到有效会话时才回退 `headcountId`。
- 这些映射均为运行时兼容，不持久化到 Vuex，也不新增数据库字段。

## AI 搜索停止语义

| 字段或状态                    | 前端语义                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `filterMode=FILTER_ONLY`      | 期望简历数必须大于 0；沟通额度为 0 不阻断；累计详情评分通过人数达到期望数时后端返回 `shouldContinue=false`。                                                                  |
| `filterMode=FILTER_AND_GREET` | 期望简历数允许为 0；启动前要求 `effectiveRemainingCount > 0`，批次大小取 `min(effectiveRemainingCount, 5)`；不按期望数停止，由沟通上限、BOSS 权益、候选池耗尽或用户停止结束。 |
| `shouldContinue=null`         | 当前批次没有目标数停止结论，前端继续下一批，不能把空值解释为 `false`。                                                                                                        |
| `shouldContinue=false`        | 明确停止继续抓取；可能来自目标数达成、任务终态或执行门禁。                                                                                                                    |

`filterMode` 缺失或非法时按 `FILTER_AND_GREET` 失败关闭，这是唯一安全缺省值。`expectedResumeCount` 只参与 `FILTER_ONLY` 的完成判断；`replyResumeEnabled` 只影响回复任务候选职位，不参与搜索任务停止。

启动前预检查响应只写入当前桌面端内存：`aiUsedCount` 覆盖本地已用数，`effectiveRemainingCount` 作为当前批次可用上限。本地每成功打一次招呼扣减 1；预检查与真实点击之间仍可能变化，因此候选级 `/greeting-quota/check` 继续保留，不能被本地 Map 替代。预检查不新增持久化字段，`FILTER_ONLY` 不调用该接口。

打招呼结果通过 `candidate-action-result` 回写。客户端对同一 payload 最多尝试 3 次，重试不重新生成 `idempotencyKey`；后端首次成功写 `communication_type=0/immediate_chat_at`，重复请求按 `GREETING_SUCCESS + duplicate=true` 返回。今日 AI 已沟通数只在该成功结果落库后增加，全部重试失败时客户端停止当前职位，不能把本地成功计数视为后端已落库。

## V2.1 候选接口与状态契约

本节来自待评审的 V2.1 技术方案、接口设计和表设计，只用于前端影响分析，不代表当前代码已实现：

| 对象或字段                                    | 候选语义                                      | 当前状态                         |
| --------------------------------------------- | --------------------------------------------- | -------------------------------- |
| `clientInstanceId`                            | 客户端安装实例 ID，由服务端签发并在本地持久化 | 已接入；真实后端联调待验证       |
| `clientSessionId`                             | 一次客户端运行会话；SSE 和任务租约按此隔离    | 已接入；真实后端联调待验证       |
| `sessionEpoch`                                | 会话隔离和旧连接拒绝版本                      | 已接入；真实后端联调待验证       |
| `channelAccountId`                            | 渠道账号内部稳定 ID                           | 待评审、待实现                   |
| `externalCompanyId`、`externalJobId`          | 渠道公司和职位原始标识                        | 客户端本地已采集，后端映射待确认 |
| `taskKind`、`taskScopeKey`                    | 搜索/回复任务类型和任务幂等范围               | 已接入客户端任务分流             |
| `requestId`                                   | 手动搜索请求幂等标识                          | 待评审、待实现                   |
| `configSnapshotJson`、`executionSnapshotJson` | 任务配置或职位执行上下文快照                  | 待评审、待实现                   |
| `scoreBatchNo`                                | 搜索、详情和评分批次标识                      | 待评审、待实现                   |
| `prefilterBatchNo`                            | 列表预筛批次号，在渠道任务内单调递增          | 已接入；真实后端联调待验证       |

V2.1 设计中的权威边界为：招聘侧负责寻聘配置、职位关联和职位画像；i 快招负责客户端会话、任务编排、执行状态和结果事实。该边界在评审通过并进入实现前，不能被当作现有接口事实。

## BOSS 本地快照

`BossData` 当前维护以下本地字段：

| 字段                                                    | 语义                                                                               | 持久化 |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------ |
| `account`                                               | 白名单账号、公司、品牌和标题信息                                                   | 是     |
| `jobList`                                               | 标准化职位列表，兼容旧职位下拉读取，并保留岗位条件、看过我/沟通过/感兴趣等列表指标 | 是     |
| `jobsComplete`、`totalSize`                             | 职位列表是否与 BOSS `totalSize` 完整一致                                           | 是     |
| `accountPrivileges`                                     | `countType=1/2/4/7` 归一化后的账号权益与解析数量                                   | 是     |
| `purchasedJobPrivileges`                                | 一次 `/paid/detail` 响应返回的全部购买职位权益，显式保留查看和沟通权益             | 是     |
| `stageStatus`                                           | 阶段状态、采集时间和错误摘要                                                       | 是     |
| `snapshotStatus`、`lastCollectedAt`                     | `IDLE/SUCCESS/PARTIAL/FAILED` 与最近完整成功时间                                   | 是     |
| `snapshotVersion`、`adapterVersion`、`extSchemaVersion` | 本地快照版本信息                                                                   | 是     |
| `collectionStartedAt`、`collectionStage`、`collecting`  | 当前运行期采集状态                                                                 | 否     |
| `lastError`                                             | 最近一次运行期错误                                                                 | 否     |

持久化前必须经过归一化白名单。不得持久化完整 `/chat/config` 响应、原始 `viewRightsUrl`、Cookie、Token、密码、盐、生日、头像原图或其他非白名单字段。分阶段失败不得覆盖该阶段最近一次成功值；只有核心阶段全部成功且职位列表完整时，`lastCollectedAt` 才更新。

职位列表按 BOSS iframe 内 `bzl-pagination` 的 `part="next"` 按钮逐页采集，最多 50 页。每页先监听 `/wapi/zpjob/job/data/list` 自然响应，再通过 BOSS `tabId` 的 CDP 点击翻页；合并职位按 `externalJobId` 去重，`hasMore=false` 或累计数达到 BOSS `totalSize` 时停止。第一页已完整时不探测或点击分页器；最终与 BOSS `totalSize` 对齐才写入 `jobsComplete=true`。达到页数上限仍有更多数据、页码不推进或最终总数不一致时保留 `jobsComplete=false/PARTIAL`，该不完整快照不能用于构造完整 `channel-state` 身份上报。
本地 `BossData.jobs` 保留全部已采集职位；`channel-state.snapshot.jobs` 仅同步 `OPEN` 且具备 `externalJobId` 的职位。`NOT_OPEN/UNKNOWN` 只用于本地诊断，不进入招聘侧职位投影。

权益目标职位的有效集合为 `OPEN && (PURCHASED || ACCOUNT_POOL)`。`ACCOUNT_POOL` 职位复用 `accountPrivileges` 的账号查看/沟通额度；只有 `PURCHASED` 职位产生 `purchasedJobPrivileges`。只要存在开放购买职位，就选一个作为入口触发一次 `/paid/detail`，该响应包含全部购买职位权益，不能按职位重复打开。

购买职位权益的 `viewPrivilege` 和 `communicationPrivilege` 分别从 `jobDayUsedPrivilegeList` 的“今日消耗查看权益”“今日消耗沟通权益”提取；即使下游只读取便捷字段，也不能只保留沟通权益。渠道状态同步时，账号查看额度写入 `channelExt.boss.accountPrivileges.viewQuota`，职位查看额度写入 `channelExt.boss.viewQuota`。权益 `positionName` 的“竞招职位-/集招职位-”前缀只用于展示，关联职位时使用去除前缀后的名称。

`ChannelConfig.channelConf.BOSS.login` 和 `bossLoginStateKnown` 是运行期页面登录信号，不持久化。前者表示常驻登录监视最近确认的登录结果，后者区分“尚未收到监视结果”和“已确认未登录”。`AiRecruitClient.channelLoginState` 继续表示后端渠道状态，两者不得互相覆盖。

## 本地持久化

Vuex 使用 `localStorage` 键 `vuex` 持久化白名单字段，包括用户基础配置、当前职位选择、职位 JD 缓存、部分 AI 交互偏好、相似简历冷却、BOSS 本地快照/推荐缓存和置顶职位。

`SearchTasks` 明确不持久化。任务状态在启动和运行期间从后端队列、当前任务接口和轮询/SSE 恢复，避免本地残留 `WAITING` 或 `RUNNING` 状态造成假进度。

Electron 招聘站点 cookie、header 和登录态由独立站点 partition/session 管理，不写入 Vuex 持久化白名单。不得把 cookie、Token 或页面抓取凭据写入日志和文档。

## 状态与接口约束

- 任务创建、执行、结果回传和评分由后端协议驱动；前端 store 只做展示和流程编排。
- SSE 断线、重连、重复消息和任务恢复必须保持幂等，具体契约以现有 API 文档和代码为准。
- Electron preload 暴露的对象是对主进程能力的窄接口；新增字段需同时更新 preload 类型、主进程 handler 和调用方。
- BOSS 快照在 Electron 客户端可由登录态自动流程或设置页手动入口触发，统一通过 BOSS 页签内的页面自然请求采集；浏览器模式不展示手动入口，也不得退回 `fetch` 或 `universalRequest` 主动请求 BOSS 接口。
- 设置页手动采集读取 `BossData.collecting/snapshotStatus/lastCollectedAt` 展示进行中和最近成功状态，点击后强制采集；采集期间不得重复触发或同时保存渠道配置。
- 手动搜索使用 `manual-search-context?displayOnly=true` 在客户端会话就绪前读取展示配置，但只有 `clientSessionReady=true` 且严格上下文 `ready=true` 才能执行。`bindingStatus=ACTIVE` 表示当前关联可执行；`CLIENT_SESSION_NOT_READY` 可在当前 BOSS 账号和公司一致时回显原关联，但不得作为执行授权。
- `bindingLocks[]` 是当前企业每个系统职位最新有效 BOSS 绑定。前端按当前 BOSS 账号和公司过滤后，排除其他 `headcountId` 占用的 `externalJobId`；当前职位自己的绑定不能误排除。`CHANNEL_ACCOUNT_MISMATCH/EXTERNAL_COMPANY_MISMATCH` 等失效状态只展示原职位名称，不把旧 `externalJobId` 作为可执行选项，也不按名称猜测新职位。
- 用户选择新职位后立即通过现有绑定接口保存，提交当前 `channelAccountId/externalUserId/externalCompanyId` 和原 `bindingVersion`；保存成功后重新读取上下文，只有 `bindingStatus=ACTIVE` 才允许搜索。搜索前还会校验当前选中值等于招聘侧已接受值，避免本地展示值或未保存值绕过门禁。
- 回复任务只消费 `TASK_CONTEXT` 且要求 `taskKind=REPLY`，不进入旧聚合搜索队列；后端不再下发逐步扫描上下文。打开候选人会话后先检查附件按钮：附件可用时把缺失动作全部回传为 `SKIPPED/ATTACHMENT_AVAILABLE`，直接进入截图评分；附件不可用时才执行固定文案和缺失动作。固定文案优先读取 `configSnapshot.fixedReplyMessage`；配置缺失、空白或仍为旧默认文案时，在真正执行 `REPLY_MESSAGE` 时从 20 条本地话术池随机选择，非默认自定义文案原样使用。固定文案使用永久幂等键；其他可补做动作使用 `taskId + taskChannelId + conversationId + actionType + runNonce`，失败后下一轮可生成新键。
- 自动搜索完成后默认自动创建或复用回复任务并进入 `REPLY_WAITING`。开发/测试构建可在 `dayPlan.searchCompletedAt` 存在、日计划为 `COMPLETED` 或 `REPLY_WAITING`、客户端会话可执行且 BOSS 已登录时手动提前触发；点击后携带当前 `clientSessionId/sessionEpoch` 调用后端，同一轮重复请求按后端幂等结果提示。
- 只有日计划 `REPLY_RUNNING` 展示“停止本次回复”。停止成功后本地先登记 `taskId + taskLeaseEpoch` 用户停止标记再取消脚本；执行器以 `STOPPED/STOPPED_BY_USER` 收尾，不调用 `/finish`，保留 BOSS 页签解锁和本地租约清理。等待下一轮和完成状态不展示停止入口，停止不会关闭自动回复。
- 回复扫描只上传脱敏 `conversationId/candidateRef`、未读和附件存在状态，以及由 `externalJobId + dataId` 生成的 `locatorHash`；允许携带只读 `legacyConversationId/legacyCandidateRef` 兼容升级前哈希，不得上传原始 UID、`data-id`、候选人姓名、聊天正文、附件正文、Cookie 或 Token。
- BOSS 虚拟未读列表必须滚动到动态底部连续稳定，按完整 `data-id` 去重；点击前监听 `/wapi/zpjob/chat/geek/info`，UID 必须匹配 `data-id` 前缀，响应 `jobId` 匹配当前数字职位或 `toPositionId` 匹配任务 `externalJobId`。监听能力不可用或身份不匹配停止当前回复职位，响应超时或无法解析只跳过当前候选人。
- 回复任务单次、单职位最多扫描 100 名未读候选人，对完整扫描集合只调用一次只读 `reply-candidates/classify`，并按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序。`FOLLOW_UP_CLOSED` 只保留分类计数，不写当前任务候选人表。可执行候选人仍逐人处理：轮到当前候选人时才以单元素 `candidates` 调用一次 `reply-candidates/scan-result`，取得后端快照后立即完成附件/动作链路，再进入下一位。批量分类不落库，逐人写库不是业务批次，也不新增批次号或持久化状态。运行态只展示后端返回的回访状态，不在本地推断附件权限。
- 回复附件只使用 BOSS 附件预览 iframe 截图，不读取或下载原始附件。稳定引用由 `conversationId + 截图内容哈希 + image/png + size` 生成；原始 BOSS 下载 URL、附件正文和预览地址都不写入后端、日志或持久化 store。
- 附件禁用后的在线简历浏览只发生在当前候选人执行上下文内。打开、滚动、停留和关闭结果不写入后端动作状态；在线简历正文、姓名、iframe URL 和 BOSS 原始标识不得进入日志或持久化 store。
- 截图完成后立即关闭附件预览，再上传招聘文件中心取得 `fileId`，并让 i 快招后端按 `replyTaskCandidateId` 绑定 `resume_blind2/resume_detail2/resume_score_record`；不写 `condition_resume` 或搜索评分批次字段。
- 附件评分只允许当前职位分数线和当前招聘最新职位画像判定。`scorePass=true` 表示 Harness 已完成评分、硬性条件通过且总分不低于该职位分数线。
- 列表预筛必须先订阅 SSE 再 POST；只接受同时匹配 `taskId + taskChannelId + prefilterBatchNo` 的 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` 事件。事件 `results[].uniqSign` 对应提交时的本地候选人，缺失项标记 `UNKNOWN`。批次完成只等待 SSE，不查询或轮询后端快照；SSE 丢失时按 5 分钟总超时失败关闭。
- `PASS` 和 `UNKNOWN` 进入详情截图评分，`REJECTED` 不进入。POST 失败且无匹配 SSE、或等待超时，都表示当前爬取流程失败，不能把整批静默视为通过。
- 本地不持久化完整预筛批次；后端把活动批次放在 `search_task_channel.scan_cursor_json.activePrefilterBatch`，前端只读取 `lastPrefilterBatchNo` 生成运行期下一批次号，不通过查询接口读取当前批次状态。
- 附件导入状态为 `NOT_ATTEMPTED/IMPORTING/SUCCESS/REPEATED/FAILED/SKIPPED/PENDING_CONFIRM`。`PENDING_CONFIRM` 必须人工确认，客户端不得自动再次导入。
- `AiRecruitClient.replyRun` 记录本轮回复任务的阶段、已尝试人数、分类累计、待回访/新未读/关闭计数、当前候选人序号、处理数、当前候选人、当前动作和 `candidateLimit=100`；`currentCandidateTotal` 表示分类后的可执行候选人数，而不是整批落库人数。`replyCandidates` 以脱敏 `conversationId` 为 key，只包含已经由逐人 `scan-result` 成功落库的当前候选人和本轮历史已执行候选人，`replyCandidateOrder` 维持展示顺序。
- 运行面板中的候选人只展示脱敏标识、职位、后端实际返回的动作状态、附件评分、导入状态和错误摘要，不展示聊天正文、原始 BOSS URL、Cookie 或 Token。默认服务端只返回固定文案和求简历，桌面端不得为未返回的换电话、换微信补 `PENDING`；显式开启交换动作并返回旧状态时，前端按 `missingActions/actions` 展示四项。
- 普通动作失败显示“下次扫描重试”；`PENDING_CONFIRM` 显示“需人工确认”；低分附件和正常 `SKIPPED` 不提供自动重试提示。
- 附件已可截图时四个前置动作都以正常 `SKIPPED` 表达；动作按钮不存在或已经完成时也返回 `SKIPPED`。客户端重启后不恢复已经点击但未完成的候选人，下一轮只按 BOSS 当前未读列表重新发现。
- 当前候选人状态由 SSE 和本机回复执行器实时派生；招聘侧任务候选人查询接口尚未实现，接入后应以服务端分页结果作为事实源。
- 招聘导入先以 `isSelectPosition=false` 查重，再以 `isSelectPosition=true` 正式落库；成功回传必须包含 `resumeInfoId`。
- 深链载荷不得记录到持久化日志，客户端应校验 action、数据新鲜度和用户上下文。
- `AiRecruitClient.recruitUserId/recruitCompanyId` 共同判断当前客户端会话作用域；同进程切换任一值时关闭旧会话并生成新的 `openRequestId`，不能复用旧 `clientSessionId`。
- `accessToken` 每次变化生成新的 `tokenGeneration`。招聘 noauth 请求实际鉴权失败时，同一代次只允许处理一次；SPA 处理前再次读取当前代次，旧代次迟到事件必须忽略，不能停止重新授权后的新会话。
- 招聘授权失效时 `AiRecruitClient.recruitAuthFailure` 只存在于当前渲染进程，不持久化；本地会话最终标记 `state=ERROR/connectionState=OFFLINE`，后端任务通过既有 `CLOSED` 心跳终止。
- `recruitAuthFailure` 存在时，搜索恢复、任务启动、渠道会话自动重建和任务/day-plan SSE 唤醒全部失败关闭。重新授权成功后强制 `session/open`，以新的 `clientSessionId/sessionEpoch` 清空旧失败状态。
- 授权失效通知不新增客户端字段或招聘接口，继续使用后端 `TASK_TERMINATED` 事件和 `AI_RECRUIT_CLIENT_TERMINATED` 固定标题、正文。
- `clientInstanceId` 按招聘企业作用域持久化；`clientSessionId/sessionEpoch` 不持久化，页面或客户端重启后重新通过 `session/open` 获取。
- `connectionState` 独立于业务会话 `state`：`session/open` 成功但心跳未确认时为 `CONNECTING`，心跳成功为 `ONLINE`，一次失败为 `UNSTABLE`，连续三次失败为 `OFFLINE`；不得把连接状态写进业务状态机状态。
- 心跳 `recruitAccessTokenValid=false` 时，i 快招持久化生命周期仍保持原值，心跳响应 `state` 不回退，仅 `connectionState/OFFLINE` 和招聘侧 `CLIENT_SESSION_CHANGED.state` 表达 Token 无效；`lastErrorCode=RECRUIT_ACCESS_TOKEN_EXPIRED` 只作为投影标记，Token 恢复后清除。
- `channelStateVersion` 必须大于 `0` 且在同一客户端会话内单调递增。新会话使用时间戳初始化，后续 `channel-state` 只能增加；不能把初始 `0` 发送给要求正数的后端心跳。
- 招聘侧读取的客户端状态来自与当前 BOSS 账号匹配的 `CLIENT` 投影；没有匹配客户端时为空，不使用其他账号状态兜底。招聘页面的本地健康探测结果只属于浏览器唤起反馈，不是服务端会话或任务状态。
- BOSS 退出登录且存在客户端会话时，可发送不携带快照的 `NOT_LOGGED_IN`。BOSS 登录成功但尚未完成当前登录周期采集时，不发送 `channel-state`；只有同时具备 `externalUserId/externalCompanyId`、完整职位列表和账号权益时才允许发送 `LOGGED_IN` 全量快照。旧缓存可展示，但不得冒充当前账号最新快照。
- 空身份缺失不是接口失败，不进入 30 秒重试。只有已实际发起并失败的退出态或完整快照上报才保留待重试状态；`LOGGED_IN` 请求在发送前还会再次校验当前完整快照，防止其他调用点绕过同步门禁。
- 自动打招呼前必须调用服务端额度校验。`allowed=true` 才执行 BOSS 点击；`ALREADY_COMMUNICATED` 跳过；`AI_COMMUNICATION_LIMIT_REACHED`、`BOSS_ENTITLEMENT_REQUIRED` 和校验请求失败都停止当前职位打招呼循环。
- 回复任务检测到可见 BOSS 权益弹窗时，只标记关闭按钮并尝试关闭，不保存弹窗正文、购买信息或支付入口。命中后当前职位以 `BOSS_ENTITLEMENT_REQUIRED/FAILED` 结束，同一职位剩余候选人不继续；该错误码不能包含账号级关键字，日计划继续下一个 `WAITING` 职位。
- 搜索执行守卫只对 `taskKind=SEARCH + filterMode=FILTER_ONLY` 放行 `00:00-24:00`。`FILTER_AND_GREET`、`taskKind=REPLY`、缺失或非法筛选模式都按 `08:00-24:00` 失败关闭；前端不能根据默认值把未知配置当成仅筛选。
- 前端不持久化最终额度。`aiUsedCount/accountRemainingCount/effectiveRemainingCount` 来自执行上下文和服务端响应，本轮结束或页面重启后重新读取。

## 未覆盖

- 后端数据库表、索引、外键和迁移顺序不在本仓库。
- 现有 V2.1 DDL 文档描述的是跨项目后端方案，不能视为本仓库已执行迁移。

## 2026-12-10 本地运行日志

2026-12-17 搜索截图诊断沿用本地 JSONL。任务与渠道内，`collectionBatchNo` 从 1 开始，独立于评分 `batchNo`，`candidateIndex` 从 0 开始，`detailAttempt` 从 1 开始。`candidate.collection RETRY` 记录刚失败的尝试。截图事件的 `state` 标识阶段，`sliceNo` 为 0 表示尚未进入正式分片，`sliceCount` 只计已收集分片。

`screenshot.scroll` 的 `actionType` 区分校验、优先拖动、滚轮、换落点和回退拖动。位置与高度单位为像素，`requestedOffset` 是内容偏移，`targetScrollTop` 是容器目标。`actualDelta` 带方向，`waitedMs` 为本次等待时长。拖动达到有效位移时可能成功但 `targetReached=false`。单次超时后可能恢复，最终以 `screenshot.capture` 结果为准。新增字段仅对搜索截图和采集事件开放，不传递原始诊断对象。

运行事件包含 UTC 毫秒时间、进程序号、应用版本、流程、步骤和阶段，以及允许的任务编号、采集编号、动作状态和计数。

本地 dom.click 通过进程内 clickId 关联定位和事件观测。pointTag 是命中测试的标签，actualTag 是捕获到的点击事件目标标签。domChange 表示点击后 500 毫秒内同一文档是否发生 DOM 变动；无法观测记 UNKNOWN。回复任务 dom.wait 超时仅记录能确认的布尔状态和耗时。

任务归属字段是 taskId 与 taskChannelId。多渠道任务按实际启动的渠道建立上下文；无法确认归属的异常允许缺省。log.dropped 的 droppedCount 统计当前主进程自上次成功补记以来因队列容量或文件写入失败丢失的事件数。

system.power 事件的 phase 为 LOCK_SCREEN、UNLOCK_SCREEN、SUSPEND 或 RESUME。session 分组下 power.recovery / END / HEARTBEAT_CONFIRMED 表示唤醒后的新会话已确认心跳。

## 2026-12-17 开放职位诊断

JSONL 运行事件 collection/jobs.rights/RESULT 的 collectionId、batchNo（从 1 开始）对应追加的 jobs.raw 行。后者包含整行 raw、reason、rightsSource、rawRightsSource 和 rightsPagePath。reason 区分 VIEW_RIGHTS_URL_MISSING、OUTER_URL_INVALID、H5_URL_MISSING、INNER_URL_INVALID、UNSUPPORTED_RIGHTS_PATH、PURCHASED 和 ACCOUNT_POOL。

RuntimeLogFilter 在 start、end、taskId 之外支持可选 jobBatch，含 collectionId、capturedAt 和 rows。仅在支持此能力、无任务筛选且时间命中左闭右开范围时附带。每条 raw 保留接口原始对象，外层元数据由共享格式化函数构造。

## 2026-12-22 推荐简历采集统计与提示

任务内存字段 collectionStats 包含 success、failed 和分阶段 failures。统计仅覆盖实际采集，成功表示上传成功，不代表评分达标。渠道完成沿用 errorCode、errorMessage。RESUME_COLLECTION_FAILED 对应 FAILED，RESUME_COLLECTION_PARTIAL 对应 COMPLETED。无表结构变更。
