# AI 寻聘自动日计划任务 UI 会话身份对齐

最后更新：2026-12-02

状态：已实现待联调

## 背景

自动日计划搜索任务能够完成预筛、详情评分和结果落库，但左侧职位卡片没有展示排队中/执行中状态，自动任务开始时左侧职位没有选中，任务完成后也没有插入本次 `TASK_COMPLETION_CARD`，界面仍显示上一次搜索的结果卡片。

根因是自动任务曾把招聘职位 `headcountId` 写入 `search_task.chat_id`。该字段可以继续作为后端任务执行键，但左侧聊天列表的 `item.id` 是会话 UUID，`item.positionId` 才是 `headcountId`。前端拿执行键直接查 UI 会话时无法命中对应职位，导致状态卡、选中态、评分锚点和完成卡都落到错误的身份空间。

## 目标

- 自动和手动搜索任务共用同一套左侧职位状态、选中态、评分锚点和完成卡展示逻辑。
- 新自动任务在可解析时使用真实会话 UUID，不能继续把 `headcountId` 当作 UI 会话键。
- 旧自动任务仍以 `headcountId` 作为 `chatId` 时，前端按 `headcountId + position_id` 反查真实会话 UUID。
- 左侧列表尚未加载时，UUID 形式的 `chatId` 可以先作为 UI 会话键；数字 `headcountId` 不得被误认为 UI 会话 UUID。
- 后端 `/execute`、`/results`、`/finish` 的既有任务执行键保持不变，避免扩大协议和数据库改动。
- 完成卡写入 `conversation_history` 和推送时使用真实会话 UUID，`data-chat-id` 必须与左侧职位会话一致。

## 非目标

- 不修改 `search_task`、`conversation_history` 或其他表结构。
- 不合并 `chatId`、`positionId`、`headcountId` 的数据库字段语义。
- 不改变自动日计划生成、任务调度、预筛、评分、打招呼、回复、停止或租约规则。
- 不修复历史任务表中已经写入的旧 `chat_id`；只做运行时兼容映射。

## 实现方案

1. 前端任务状态新增 `uiChatId`，只承载左侧界面、历史卡片、评分更新和提示消息使用的会话 UUID。
2. `chatSelection.js` 按以下顺序解析 UI 身份：任务可命中的真实会话 UUID、显式 `uiChatId`、UUID 形式的执行 `chatId`；数字 `headcountId` 在列表未加载时返回空。
3. `SearchTasks` 同时为执行键和 UI UUID 建立任务索引；`getLatestTaskByChat`、`canCreateForChat`、任务队列水合和失败任务构造支持按 `positionId/headcountId` 回查。
4. `runTask` 在设置当前会话、评分锚点、延迟 `finish` 登记和终态清理前优先使用 `uiChatId`，执行器调用仍使用任务执行键对应的 `chatId`。
5. 后端自动任务创建前按当前用户和 `headcountId` 查询有效 `conversation_history`；查到真实 UUID 时写入任务及渠道 `chat_id`，查不到才回退原 `headcountId`。
6. 后端写完成卡前再次解析 UI 会话：先按执行 `chatId` 查会话，未命中再按 `headcountId` 的 `position_id` 查最新有效会话；HTML 和 `CHAT` 推送统一使用解析后的 UUID。

## 验收

- [x] 身份解析测试覆盖自动任务从 `headcountId` 映射到左侧会话 UUID。
- [x] 任务索引、队列水合和聚合状态查询已改为同时匹配执行键与 UI 身份。
- [x] 完成卡写入和推送路径已覆盖旧执行键按 `headcountId/position_id` 解析 UUID。
- [x] 列表未加载时 UUID 执行键可用，数字 `headcountId` 不会被误当成 UI 会话。
- [x] 旧任务按 `headcountId` 仍可被 UI 会话反查到。
- [x] 新自动任务可写入有效会话 UUID；无会话时保持旧执行键回退。
- [x] 完成卡写入和 SSE/CHAT 使用真实会话 UUID，并兼容按职位反查。
- [x] 前端全量 245 个 Node 用例、目标 ESLint、根 lint、Web build 通过。
- [x] 后端两个目标测试类 27 个用例通过。
- [ ] 部署前端和后端后，用新的自动日计划复测左侧排队中/执行中状态、自动选中和本次完成卡。

## 风险与回滚

- 若历史数据中同一 `position_id` 存在多份有效会话，查询使用最近更新时间的一条，与既有 `getConversationHistoryByPositionId` 契约一致。
- 若列表尚未加载且任务是旧数字执行键，前端暂时无法确定 UI UUID；列表加载后需由队列水合或任务恢复重新补映射。
- 回滚前端改动会恢复按执行键直接匹配 UI 会话的旧行为；回滚后端改动会让新自动任务重新把 `headcountId` 写入 `chat_id`，不涉及数据迁移。
