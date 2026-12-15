# AI 寻聘凌晨搜索时间窗

最后更新：2026-11-28

状态：已实现待联调

## 背景

i快招后端已把 AI 搜索模式细分为仅筛选和筛选并打招呼，并在日计划中冻结职位 `filterMode`。桌面端原执行守卫仍把所有 AI 搜索固定在 `08:00-24:00`，导致后端即使派发凌晨仅筛选任务，前端也会停止执行；同时缺失筛选模式时前端默认 `FILTER_ONLY`，可能放行本应失败关闭的打招呼任务。

## 目标

- `FILTER_ONLY` 搜索允许在 `00:00-24:00` 执行。
- `FILTER_AND_GREET` 搜索和回复任务只允许在 `08:00-24:00` 执行。
- 筛选模式优先从任务配置快照、渠道 `searchTaskConfig` 和手动执行快照读取。
- 筛选模式缺失或未知时按打招呼任务失败关闭。
- 手动搜索上下文在凌晨仅筛选职位可执行；打招呼职位显示明确提示，并在 08:00 后自动重读上下文。

## 非目标

- 不在前端自行恢复凌晨已跳过的自动任务。
- 不把打招呼职位自动降级为仅筛选。
- 不改变 BOSS 推荐、预筛、额度或回复执行协议。
- 不新增持久化字段或后端接口。

## 实现

- `aiRecruitTaskContext.buildAiRecruitSearchExecutionContext()` 的缺省模式由 `FILTER_ONLY` 改为 `FILTER_AND_GREET`。
- `aiRecruitTaskExecutionGuard.evaluateAiRecruitSearchExecution()` 接收 `filterMode`；只有 `taskKind=SEARCH + FILTER_ONLY` 使用全天窗口，回复和打招呼搜索保持 `08:00-24:00`。
- `IndexPage.vue` 的执行守卫在没有显式上下文时从当前任务和 BOSS 渠道构建上下文，并传入冻结的 `filterMode`。
- 手动搜索状态读取后端的 `manualSearchAllowed/manualSearchAllowedUntil/manualSearchBlockedReason`；旧响应没有 `manualSearchAllowed` 时继续兼容 `autoSearchCompleted=true`。
- 画像卡和重试配置卡在 `manualSearchAllowedUntil` 后刷新一次上下文，并在上下文切换、请求失败和组件卸载时清理定时器。

## 验收

- [x] 凌晨仅筛选搜索通过前端执行守卫。
- [x] 凌晨打招呼搜索和回复任务被前端执行守卫阻断。
- [x] 缺失筛选模式按打招呼任务失败关闭。
- [x] 凌晨打招呼手动搜索显示 `GREETING_OUTSIDE_WORK_PERIOD`，08:00 后自动重读上下文。
- [x] `aiRecruitTaskExecutionGuard`、`aiRecruitTaskContext`、`aiRecruitManualSearch` 定向 Node 测试 21 个通过。
- [x] 根目录 lint 通过，0 error。
- [x] Web build 通过。
- [ ] 测试环境部署后验证 01:00 仅筛选任务、08:00 边界和打招呼任务不恢复。

## 风险与回滚

- 无数据库或接口结构变更，可回退前端构建。回退会让仅筛选任务重新受 08:00-24:00 限制，但不会导致凌晨自动打招呼，因为后端仍有最终执行守卫。
