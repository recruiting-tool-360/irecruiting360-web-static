# AI 寻聘回复任务跨轮次待回访

最后更新：2026-12-01

状态：已实现待联调

## 背景

前一轮回复任务对候选人发送固定文案和求简历动作后，候选人不会同时返回附件。当前下一轮回复任务只按当前任务的候选人记录判断缺失动作，因此会把上一轮已发送固定文案的候选人当成新候选人，无法形成跨轮次待回访闭环。

候选人的回复文字也不代表已经授予附件查看权限。每一轮仍必须在 BOSS 未读列表中重新发现候选人，并打开会话检查附件按钮是否真实可用。

## 目标

- 对同一 BOSS 账号、BOSS 公司和 BOSS 职位，跨回复任务识别最近 30 天内已成功发送固定文案、但尚未取得附件且尚未完成评分的候选人。
- 待回访候选人再次进入 BOSS 未读列表时优先处理，复用历史已完成动作，不重复发送固定文案或已经完成的工具动作。
- 候选人已有附件时直接进入现有截图、上传、评分和导入流程。
- 候选人仍无附件时补做缺失动作，并保持 `WAITING_ATTACHMENT`，后续轮次继续回访。
- 候选人一旦取得附件或产生评分记录，永久退出待回访，无论评分通过、低分还是评分失败。
- 30 天窗口按 `max(最近出站消息时间, 最近入站未读发现时间) + 30 天` 计算。
- BOSS 虚拟候选人列表滚动扫描到列表底部稳定为止，按完整 `data-id` 去重。
- 点击候选人后监听 `/wapi/zpjob/chat/geek/info`，校验响应 UID 和 BOSS 职位；监听能力不可用或身份不一致时停止当前回复职位，超时或响应无法解析时跳过当前候选人，禁止继续附件或动作操作。
- 回复任务触发后与搜索任务保持一致：BOSS 主签使用 `background: true` 打开或复用，真实渲染但 active 继续停留在 i快招，不调用 `tabs.activate` 自动切换页签。
- 消息页就绪必须同时校验 BOSS 页签实际 URL、页面 `location.href`、页签 loading 和聊天 DOM 都进入 `/web/chat/index`，不能只凭推荐页或残留 DOM 判定成功。
- “未读”筛选和 `.user-list` 容器是扫描前置条件；激活“未读”后等待列表异步重挂载完成，超时仍未就绪才以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败，只有页面完整就绪且列表确实为空时才允许空扫描完成。

## 非目标

- 不切换 BOSS“全部”消息筛选，只扫描“未读”。
- 不把候选人回复文字、姓名、头像、聊天正文或原始 UID 上传后端。
- 不处理用户人工回复、其他设备已读、会话自动打开导致转为已读等场景。
- 不下载原始附件，继续使用 iframe 截图。
- 不新增表、字段、索引或数据库迁移。
- 不改变搜索任务、打招呼时间窗、沟通额度和权益弹窗停止规则。

## 状态与接口

- 扫描请求新增可选 `locatorHash`、`legacyConversationId`、`legacyCandidateRef`。
- 扫描响应的候选人新增 `candidateSource`、`locatorHash`、`followUpState`、`followUpExpiresAt`、`lastFollowUpAt`。
- `candidateSource` 取值为 `FOLLOW_UP_RESPONSE`、`NEW_UNREAD`、`FOLLOW_UP_CLOSED`。
- 回访状态保存在 `reply_task_candidate.action_state_json.followUp`，不新增数据库列。
- `locatorHash` 是对 `externalJobId + "|" + dataId` 的稳定哈希；后端不保存原始 UID、`data-id` 或姓名。
- 为兼容本功能上线前使用 `jobName + dataId` 生成的会话标识，扫描请求额外携带旧格式哈希作为只读匹配线索。

## 处理规则

1. 扫描先激活“未读”，再从头到尾滚动虚拟列表；新卡片持续合并，到列表底部连续稳定后结束。
2. 后端先查当前回复任务候选人；不存在时，按企业、BOSS 账号、BOSS 公司和外部职位查询历史回复候选人。
3. 历史候选人固定文案为 `SUCCESS` 且 30 天内未关闭时，复制四个动作的既有状态到当前任务候选人，并标记 `FOLLOW_UP_RESPONSE`。
4. 历史候选人已有附件引用、简历摘要、评分记录或终态评分时，返回 `FOLLOW_UP_CLOSED`，当前轮不打开该候选人。
5. 历史交互超过 30 天视为新未读候选人，重新执行完整动作。
6. 待回访候选人未出现在本轮未读列表时不做更新，继续保留历史状态，后续重新进入未读仍可处理。
7. 回访候选人和其他未读候选人在同一次扫描结果中返回，前端先处理回访候选人。
8. 点击后 `geek/info` UID 必须等于 `data-id` 的 UID 前缀；响应 `jobId` 匹配当前数字职位 ID，或 `toPositionId` 匹配任务 `externalJobId`。
9. `geek/info` 监听能力不可用或身份明确不一致时停止当前回复职位；超时或无法解析时跳过当前候选人，不继续其附件和回复动作。
10. 打开消息页后轮询 BOSS 主签的真实 URL，只有页签 URL 和页面 URL 同时匹配 `/web/chat/index`、页签不再 loading 且聊天壳层出现后才继续职位切换。
11. 激活“未读”后必须确认筛选真实存在且处于 active，并在约 10 秒预算内等待 `.user-container .user-list` 或 `.user-list` 异步重挂载完成；扫描前后都要确认消息页路由和候选人列表仍然存在。超时仍未就绪才抛出 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 并以 `FAILED` 结束，不得返回空数组冒充“没有未读”。
12. 回复任务复用搜索任务的 background 语义，不自动激活 BOSS 页签；用户主动停留在 i快招时，任务在后台 BOSS `WebContentsView` 内完成。

## 验收

- [x] 30 天内历史固定文案成功候选人被识别为回访，且 `missingActions` 不再包含已完成动作。
- [x] 超过 30 天的历史候选人不合并，按新未读处理。
- [x] 已取得附件、已有简历摘要或已有评分记录的历史候选人返回 `FOLLOW_UP_CLOSED` 且不被处理。
- [x] 待回访未出现在未读列表时历史状态保持。
- [x] 新定位哈希和旧会话标识均能命中历史候选人。
- [x] 虚拟列表滚动到动态底部并去重，目标滚动到可视区后点击。
- [x] `geek/info` UID 或职位不匹配时不执行附件和动作。
- [x] 回访候选人仍有附件时直接截图评分；无附件时只补缺失动作。
- [x] 不新增数据库迁移，现有回复附件、权益弹窗和职位串行逻辑保持。
- [x] 实际 BOSS 页签 URL 和页面 URL 都匹配 `/web/chat/index` 后才允许继续扫描。
- [x] “未读”筛选不存在、未激活或候选人列表等待超时仍不存在时以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败，不完成空扫描。
- [x] 回复任务使用 `background: true` 打开或复用 BOSS 主签，执行器不调用 `tabs.activate` 自动切换到 BOSS。

## 实施结果

- BOSS 未读列表切换到“未读”后从顶部滚动到动态底部，连续稳定 3 轮才结束，按完整 `data-id` 去重。
- 回复任务输出 `[任务流程] [AI寻聘回复任务] step + phase` 诊断日志，记录任务忽略原因、实际 BOSS 页签 URL、消息页与职位切换、未读筛选、候选人 DOM/扫描数量、扫描上报、候选人选择、动作发起、附件截图/上传/评分/导入和最终 `finish`；空扫描额外输出页面诊断。
- 消息页等待同时读取 `tabs.list()` 的真实 URL 与页面 URL，任一路由不是 `/web/chat/index`、页签仍在 loading 或聊天壳层缺失时继续等待；超时抛出 `BOSS_REPLY_CHAT_PAGE_NOT_READY`。
- “未读”筛选缺失或激活失败立即失败；激活后轮询 `.user-container .user-list` / `.user-list`，允许页面在筛选切换时短暂卸载列表，约 10 秒仍未挂载才失败关闭。只有 URL、DOM、筛选和列表容器全部就绪时，空候选才按真实“无未读”完成。
- 后续单候选链路继续使用条件轮询：职位下拉、新会话 `data-id`、附件控件、固定回复输入/发送、工具栏动作/确认气泡和附件预览关闭均等待真实 DOM 状态；附件未渲染时返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`，扫描列表根节点替换时整轮重扫。
- BOSS 主签继续采用搜索任务同款 `background: true` 打开/复用语义，active 保持原页签；回复执行文件不存在 `tabs.activate` 调用。
- 稳定定位哈希使用 `externalJobId + "|" + dataId`，同时携带升级前 `jobName + dataId` 哈希用于历史匹配；原始 UID 和 `data-id` 不进入扫描请求。
- 点击候选人前监听 `/wapi/zpjob/chat/geek/info`，UID 和职位校验通过后才执行附件或动作；监听能力不可用或明确身份不一致停止当前回复职位，超时或无法解析只跳过当前候选人。
- 前端按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 排序，关闭候选人只更新运行态并跳过。
- 后端 29 个定向测试和前端 21 个 Node 测试通过，语法检查、根 lint 和 Electron Node/Web typecheck 结果见变更日志。

## 影响模块

- `src/util/automation/bossReplyScanner.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/aiRecruitReplyTask.js`
- `electron/src/main/TabManager.ts`
- `ihire-solution-service` 回复任务扫描服务与模型
- `ihire-solution-start` 扫描请求适配和客户端接口文档

