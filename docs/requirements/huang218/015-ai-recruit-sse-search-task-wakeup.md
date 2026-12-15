# AI 寻聘 SSE 搜索任务快速唤醒

最后更新：2026-11-28

状态：已实现待联调

## 背景

当前搜索任务由桌面端每 10 秒调用 `GET /search/task/current` 轮询恢复。后端在任务可执行时已经通过通用 SSE 发送 `AI_TASK/TASK_CONTEXT`，并在 SSE 建连或日计划变化时发送 `AI_RECRUIT_DAY_PLAN`。前端目前只处理任务租约和回复任务，搜索任务仍要等待下一次 `/current` 轮询，存在最多约 10 秒的启动延迟。

历史任务 SSE 指令协议要求前端消费 `STEP_COMMAND` 并回传步骤结果，但当前搜索执行主链路已经改为 `/current` 权威拉取后由 `runTask` 主动执行。本次不恢复旧指令协议，也不引入第二套任务事实源。

## 目标

- 收到与当前客户端会话匹配的非回复任务 SSE 后，立即触发一次已有的 `SearchTasks/resumeFromCurrent`。
- SSE 重连收到带 `currentSearchTaskId` 的日计划快照或变化事件时，立即恢复已有搜索任务。
- `/search/task/current` 仍是任务选择和恢复的唯一权威接口。
- 保留 10 秒 `CurrentTaskPoller` 作为 SSE 丢失、页面恢复和网络异常时的兜底。
- 本地已有运行中任务或待执行队列时，不重复触发恢复。
- 相同任务的重复 SSE 事件需要合并，避免短时间内重复调用 `/current` 或覆盖正在运行的任务。

## 非目标

- 不恢复 `STEP_COMMAND` 驱动搜索的旧协议。
- 不修改 `runTask`、聚合搜索、评分、打招呼、结果回写或 `/finish` 主流程。
- 不修改后端接口、任务租约、调度器或数据库表结构。
- 不改变 08:00 后自动任务优先、日计划当天只生成一次和服务端 30 秒调度周期。
- 不新增日计划查询接口。

## 范围

- `src/util/aiRecruitTaskSse.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/sse/SseManager.vue`
- `src/util/aiRecruitTaskSse.test.js`

## 实现方案

1. `AI_TASK` 中仅 `TASK_CONTEXT / CHANNEL_CONTEXT / STEP_COMMAND`、`taskKind=SEARCH`、带任务 ID 和租约代次的事件可以作为唤醒信号。
2. 事件携带的 `clientSessionId/sessionEpoch` 必须与当前 `AiRecruitClient` 一致，旧会话事件不得触发恢复。
3. `AI_RECRUIT_DAY_PLAN` 的 `DAY_PLAN_SNAPSHOT / DAY_PLAN_CHANGED` 在存在 `currentSearchTaskId` 时可以触发恢复；存在 `ownerClientSessionId` 时必须匹配当前会话。
4. 唤醒统一调用已有 `SearchTasks/resumeFromCurrent`，不把 SSE payload 直接转成执行任务。
5. `SearchTasks.runningTaskId` 非空或本地队列非空时跳过唤醒。
6. 使用模块级进行中 Promise 和短时间同任务去重，合并 `AI_TASK` 与 `AI_RECRUIT_DAY_PLAN` 的重复事件。
7. 保留 `CurrentTaskPoller`，SSE 仅作为低延迟提示。

## 实施结果

- `AiRecruitClient` 已接管搜索任务和日计划事件的条件判断、本地忙状态检查、`/current` 唤醒和事件去重。
- `AI_RECRUIT_DAY_PLAN` 继续先应用日计划状态，再按当前会话和 `currentSearchTaskId` 决定是否唤醒搜索任务。
- 回复任务仍由原回复执行器处理，搜索任务 SSE 条件不消费回复任务。
- 后端事件契约已核对：搜索任务上下文包含 `clientSessionId/sessionEpoch/taskLeaseEpoch`，日计划事件包含 `ownerClientSessionId/currentSearchTaskId`。
- 本地已有运行任务或 runtime 队列非空时跳过唤醒；同一会话同一任务使用进行中 Promise 和 5 秒窗口去重，不同任务不会被旧请求误合并。
- 10 秒 `CurrentTaskPoller`、`resumeFromCurrent -> processQueue -> runTask` 和所有搜索执行代码保持不变。

## 验收

- [x] 匹配当前会话的搜索任务 `TASK_CONTEXT / CHANNEL_CONTEXT / STEP_COMMAND` 到达后触发 `/current`，不再等待下一轮轮询。
- [x] 回复任务事件不会唤醒搜索任务模块。
- [x] 会话 ID、epoch、任务类型或租约上下文不匹配的事件不会触发 `/current`。
- [x] SSE 重连的日计划快照带 `currentSearchTaskId` 且归属当前会话时能够恢复当前搜索任务。
- [x] 本地已有运行任务或 runtime 队列时不会重复恢复。
- [x] 所有触发最终仍进入原有 `resumeFromCurrent -> processQueue -> runTask`。
- [x] 定向 Node 测试、目标 ESLint、全量 Node 测试、根目录 lint、Web build 和差异检查通过。
- [ ] 真实 Electron 客户端与测试环境 SSE 建连、重连、事件丢失和任务执行延迟仍待联调。

## 风险与回滚

- SSE 只负责唤醒，若事件丢失仍由 10 秒轮询兜底，不影响任务最终执行。
- 重复事件由本地进行中和同任务时间窗口去重；即使漏过防重，`resumeFromCurrent` 仍以 `/current` 返回值为准。
- 回滚仅需撤掉前端唤醒调用，原轮询链路保持不变，不涉及数据迁移或后端发布顺序。
