# 2026-11-28-014 AI 寻聘 SSE 搜索任务快速唤醒

## 基本信息

- 维护者：huang218
- 状态：已实现待联调
- 需求：[015-ai-recruit-sse-search-task-wakeup.md](../../requirements/huang218/015-ai-recruit-sse-search-task-wakeup.md)
- 决策：[ADR-016](../../adr/huang218/adr.md)

## 依据

- 仓库 `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`、`docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md` 和前端实施账本。
- 旧任务与 SSE 专题：`docs/05-api-contract.md`、`docs/10-frontend-task-sse-integration(1).md`、`docs/11-task-channel-execute-and-detail.md`、`docs/automation-protocol.md`。
- V2.1 技术设计中的 SSE 日计划快照、`ownerClientSessionId/currentSearchTaskId`、断线恢复和 `/current` 权威恢复规则，以及接口设计中的客户端会话路由规则。
- 当前前端代码：`src/components/sse/SseManager.vue`、`src/store/modules/AiRecruitClient.js`、`src/store/modules/SearchTasks.js`、`src/util/automation/currentTaskPoller.js` 和 `src/util/aiRecruitTaskSse.js`。
- 当前 i快招后端只读核对：`SearchTaskExecutionServiceImpl` 的 AI_TASK context 会携带 `clientSessionId/sessionEpoch/taskLeaseEpoch`；`AiRecruitDayPlanSnapshotServiceImpl` 和 `AiRecruitDayPlanSseEvent` 会携带 `ownerClientSessionId/currentSearchTaskId`。本轮未修改后端。

## 关键结论

1. 现有搜索主链路已经由 `/search/task/current` 驱动，SSE payload 不能再作为任务执行事实源。
2. 搜索任务后端当前主事件为 `TASK_CONTEXT`，兼容保留 `CHANNEL_CONTEXT/STEP_COMMAND` 作为唤醒类型，但不执行旧步骤协议。
3. 回复任务必须继续走 `taskKind=REPLY` 专用执行器，搜索唤醒 gate 必须先排除回复任务。
4. `DAY_PLAN_SNAPSHOT/DAY_PLAN_CHANGED` 可用于重连后恢复当前搜索任务，但仍应以 `/current` 返回的实际任务状态为准。
5. 本地已经运行或已排队的任务不能被重复 SSE 覆盖，SSE 丢失时 10 秒轮询必须保留。

## 实现

1. `aiRecruitTaskSse.js` 新增搜索任务、日计划唤醒条件和本地忙状态判断。
2. `AiRecruitClient.js` 在任务事件中先处理租约，再隔离回复任务，最后对匹配搜索任务调用 `SearchTasks/resumeFromCurrent`。
3. `AI_RECRUIT_DAY_PLAN` 改为 dispatch `handleAiRecruitDayPlanEvent`，先应用 `planVersion` 状态，再按当前任务和会话归属触发恢复。
4. 唤醒使用同一会话同一任务的进行中 Promise 和 5 秒窗口去重；不同任务不会被旧 Promise 误合并。
5. `/current`、`processQueue`、`runTask`、租约、搜索执行、结果回写和 `/finish` 均未修改；10 秒 `CurrentTaskPoller` 保留。

## 验证

- `npx eslint src/util/aiRecruitTaskSse.js src/util/aiRecruitTaskSse.test.js src/store/modules/AiRecruitClient.js src/components/sse/SseManager.vue` 通过。
- `node --test src/util/aiRecruitTaskSse.test.js` 通过，8/8 测试成功。
- `node --test src/util/*.test.js` 通过，175/175 测试成功，0 fail、0 cancelled、0 skipped。
- 根目录 `npm run lint` 通过，0 error；输出 1511 个既存 `no-console` warning。
- `npm run build` 通过，仅出现既有 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过。

## 未验证与回滚

- 未在真实 Electron 客户端和测试环境验证 SSE 建连、重连日计划快照、重复事件、旧会话事件过滤和任务实际启动延迟。
- 未部署测试环境；本轮没有后端代码改动，也不需要数据库迁移。
- 回滚前端改动即可恢复仅 10 秒轮询，不会改变任务协议或已入队任务。
