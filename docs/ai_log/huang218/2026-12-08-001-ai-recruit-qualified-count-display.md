# 2026-12-08 AI 寻聘符合条件人才数量展示

## 用户目标

修复“全渠道抓取 10 条，但真实只找到 5 名符合条件候选人”时状态卡仍显示 10 人的问题。期望完成前的状态卡和最终完成结果保持一致，统一展示“已抓取 5 条符合条件人才数据”，不再使用“已获取候选人 N 位”或渠道抓取数冒充最终符合条件数。

## 依据

- `AGENTS.md`
- `docs/README.md`
- `docs/legacy-docs.md`
- `docs/architecture/huang218/architecture.md`
- `docs/adr/huang218/adr.md`
- `docs/roadmap/huang218/roadmap.md`
- `docs/requirements/huang218/004-ai-recruit-structured-prefilter.md`
- `docs/requirements/huang218/015-ai-recruit-sse-search-task-wakeup.md`
- `docs/10-frontend-task-sse-integration(1).md`
- `docs/11-task-channel-execute-and-detail.md`
- `src/components/clients/TaskStatusCard.vue`
- `src/components/sse/SseManager.vue`
- `src/util/scoringBatch.js`
- `src/store/modules/SearchTasks.js`

## 原因

状态卡完成态直接使用 `totalResultsCount` 展示“已抓取全渠道 N 符合条件人才数据”，但该字段记录的是各渠道抓取结果数，不等于评分后最终符合条件人数。最终符合条件人数来自 `RESUME_SCORE_BATCH_COMPLETED` 的 `passedCount`。

`SseManager.vue` 原先只记录 `RESUME_SCORE_BATCH_COMPLETED` 日志，没有把评分批次完成统计回写到 `SearchTasks`，因此状态卡无法稳定拿到最终 `passedCount`，完成前展示和最终结果展示会使用不同口径。

## 实现

1. `TaskStatusCard.vue` 新增 `passedResultsCount`，只读取 `task.passedCount`。
2. 搜索和推荐完成态统一改为“已抓取 N 条符合条件人才数据”；`passedCount` 尚未进入任务状态时显示“正在确认符合条件人才数据...”。
3. `SseManager.vue` 收到 `RESUME_SCORE_BATCH_COMPLETED` 后校验 `taskId`，将 `scoreTotalCount`、`scoreCompletedCount`、`passedCount`、`failedCount` 和 `filteredCount` 回写到对应任务。
4. 数字字段统一通过 `countOrZero` 归一化；没有 `taskId` 的事件只记录警告，不误更新未知任务。

## 验证

- 目标文件 ESLint 0 error。
- `yarn build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。
- `yarn test` / `npm run test` 当前仍是占位脚本，不作为自动化通过证据。

## 未验证

- 尚未用真实 SSE 复现“全渠道抓取 10、最终符合条件 5”，并确认完成前后状态卡都显示 5。
- 尚未逐一确认后端所有 `RESUME_SCORE_BATCH_COMPLETED` 完成事件都携带 `taskId` 和 `passedCount`。
- 尚未在 Electron 客户端内完成真实任务全链路复测。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。本次仅调整前端任务状态展示和 SSE 事件回写。
