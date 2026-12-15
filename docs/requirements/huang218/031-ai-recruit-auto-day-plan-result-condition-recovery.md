# AI 寻聘自动日计划结果条件恢复

最后更新：2026-12-01

状态：已实现待联调

## 背景

自动日计划任务 `#1779`、渠道任务 `#2350` 的列表预筛批次已完成并返回 1 名 `PASS` 候选人，但桌面端在调用 `/results` 前记录“必填字段缺失 [searchConditionId]”并跳过请求。后续日志中的 `geekList=1 -> taskResumes=0` 和“后端可能未触发评分链路”属于连带误导：请求未发出，后端没有收到候选人，也没有进入详情评分。

AI 自动搜索任务不创建旧画像条件，后端渠道任务的 `search_condition_id` 允许为空；前端此前却对所有任务统一要求请求携带 `searchConditionId`。这与既有“请求条件兼容旧结果表非空字段”的方案冲突。

## 目标

- AI 自动任务渠道值和请求值都为空时，仍允许发出 `/results`。
- 后端按“渠道任务条件 > 请求条件 > `conversation_history.initial_search_condition_id`”解析兼容条件。
- 普通非 AI 任务缺少 `searchConditionId` 时继续失败关闭，不降低旧任务契约。
- `/results` 失败、响应映射为空或推荐流程失败必须显式返回失败，不能继续把任务标成成功。
- 不伪造条件 ID，不修改表结构，不改变 AI 详情评分画像来源。

## 非目标

- 不把会话初始条件回写到 `search_task_channel.search_condition_id`。
- 不要求兼容条件在 `search_condition` 中存在。
- 不修改 Harness 评分、分数线、自动打招呼或回复任务规则。
- 不新增数据库迁移或修复历史任务数据。

## 实现方案

1. 新增前端纯函数 `resolveTaskResultSearchCondition`，明确渠道、请求、AI 服务端兜底和缺失四种来源。
2. `taskResumeBridge` 仅在 AI 寻聘任务允许 `SERVER_CONVERSATION`；非 AI 任务保留 `searchConditionId` 必填检查。
3. `/results` 的依赖、上下文、必填字段和空映射改为结构化错误；网络或业务失败不再返回空数组。
4. `doFetchRecommend` 返回 `SUCCESS/FAILED/SKIPPED` 并写入 `recommendClientOutcome`；`runRealAggregateSearch` 将 `FAILED` 继续传给 `runTask`。
5. 后端结果服务在渠道和请求条件均为空时，先按当前任务 `chatId` 和用户读取有效会话；自动任务以 `headcountId` 作为任务会话键时，再按 `headcountId` 对应的 `position_id` 反查有效会话的 `initial_search_condition_id`；仍为空时明确失败。

## 验收

- [x] 渠道任务有条件时始终优先使用渠道值。
- [x] 渠道为空、请求有条件时使用请求值。
- [x] AI 任务渠道和请求都为空时允许后端从会话历史兜底。
- [x] 普通非 AI 任务空条件仍判定为缺失。
- [x] `/results` 请求失败不再被静默转换为空候选人列表。
- [x] 推荐失败会向上返回 `FAILED`。
- [x] 前端全量 Node 测试、lint 和 Web build 通过。
- [ ] 部署后使用自动日计划任务复验 `/results` 发出、`taskResumes` 非空、评分回调和批次完成 SSE。

## 影响

- 自动日计划不会因为 AI 任务没有旧画像条件而在保存候选人前被前端短路。
- 如果会话初始条件也不存在，任务会明确失败，不需要靠“卡住”或空结果排查。
- 本轮不新增表、字段、索引或数据库迁移。
