# AI 寻聘搜索筛选上下文恢复

最后更新：2026-11-28

状态：已实现待联调

## 背景

招聘侧将“前端开发”配置为 BOSS 活跃度不限、近期没有看过关闭、是否与同事交换简历关闭，但桌面端手动搜索仍打开了 BOSS 原生筛选弹窗。日志和任务数据确认招聘配置已经正确同步，问题发生在任务响应没有回传已经冻结的配置快照和执行快照。

`/search/task/create`、`/search/task/current` 原先只返回任务基础状态，前端恢复任务时会用缺少 `configSnapshotJson/executionSnapshotJson` 的响应覆盖本地任务。执行器随后收到 `bossFilters=null`，历史归一化逻辑回退为 `{activeness:1,viewResume:0,exchangeResume:1}`，因此打开了筛选弹窗。

## 目标

- AI 寻聘任务从 `/create`、`/current`、`/execute` 恢复完整冻结上下文。
- 手动搜索优先使用渠道 `executionSnapshotJson`，自动搜索继续优先使用任务 `configSnapshotJson`。
- AI 寻聘任务缺失 BOSS 筛选时按三项全部“不限”处理，不回退历史 BOSS 默认筛选。
- 保留普通非 AI 搜索任务原有的 `{activeness:1,viewResume:0,exchangeResume:1}` 默认值。
- 不改变自动搜索的配置选择、调度时间窗、任务状态机或执行入口。

## 非目标

- 不修改数据库表、字段、索引或迁移。
- 不把 BOSS 全局默认筛选改成全部不限。
- 不修改自动任务和手动任务的创建规则。
- 不在前端重新生成或猜测招聘侧尚未冻结的配置。

## 范围

- `src/util/bossSearchFilters.js`
- `src/util/aiRecruitTaskContext.js`
- `src/store/modules/SearchTasks.js`
- `src/pages/IndexPage.vue`
- `src/util/automation/bossRecommend.js`
- i快招后端的搜索任务创建、当前任务、执行和渠道摘要响应

## 实现方案

1. 独立定义 `AI_RECRUIT_BOSS_FILTER_DEFAULTS`，仅在 AI 寻聘上下文缺失筛选时返回全 `0`。
2. `buildAiRecruitSearchExecutionContext` 解析并返回 `aiRecruit`；自动任务读取冻结任务配置，手动任务读取执行快照和冻结配置兜底。
3. `/current` 恢复时合并已有 AI 任务元数据和渠道快照，接口未返回的字段不再覆盖本地已冻结值。
4. `/execute` 成功后立即将 `configSnapshotJson/executionSnapshotJson` 回填任务和渠道，再启动推荐执行器。
5. 手动创建 AI 搜索任务显式携带 `aiRecruit=true`；推荐执行器收到 AI 标记后使用 AI 筛选归一化。
6. i快招后端扩展任务响应，返回 `aiRecruit/triggerSource/dayPlanId/headcountId/channelAccountId/externalCompanyId/configSnapshotJson` 和渠道 `executionSnapshotJson`。

## 自动与手动任务影响

- 两类任务继续共用 BOSS 推荐执行器，但上下文来源保持分离：`SYSTEM` 自动任务使用任务冻结配置，`USER_CLICK` 手动任务优先使用渠道执行快照。
- 自动任务已有明确筛选值时原样保留；只有 AI 任务缺失筛选时才补全 `{activeness:0,viewResume:0,exchangeResume:0}`。
- 普通非 AI 搜索继续走 `normalizeBossFilters`，历史默认值不变。

## 验收

- [x] 招聘配置为三项不限时，AI 手动搜索不会因 `bossFilters=null` 打开 BOSS 筛选弹窗。
- [x] 自动搜索仍从冻结 `configSnapshotJson` 读取筛选，不被手动执行快照覆盖。
- [x] `/current` 空字段不覆盖已经恢复的任务冻结上下文。
- [x] `/execute` 返回的快照能在首次推荐执行前回填。
- [x] 历史非 AI BOSS 默认筛选保持不变。
- [x] 前端 3 个定向测试文件 15 个用例通过，目标 ESLint 通过。
- [x] 前端全量 188 个 Node 测试和根目录 lint 通过。
- [x] 后端 3 个定向测试类 57 个用例通过，0 失败。
- [ ] 测试环境使用同一职位分别验证自动任务和手动任务的实际 BOSS 筛选面板行为。

## 风险与回滚

- 本次要求后端和桌面端同时发布；只升级一侧时，前端仍有本地上下文兜底，但无法完全保证 `/current` 后不丢失快照。
- AI 任务与普通任务依赖 `aiRecruit/dayPlanId/channelAccountId` 区分，回归测试必须同时覆盖两类任务。
- 回滚不需要数据处理或迁移；后端恢复旧响应、前端恢复旧上下文合并即可。
