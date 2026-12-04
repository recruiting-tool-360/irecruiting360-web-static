# 2026-11-28-016 AI 寻聘搜索筛选上下文恢复

## 基本信息

- 维护者：huang218
- 状态：已实现待联调
- 需求：[017-ai-recruit-filter-context-recovery.md](../../requirements/huang218/017-ai-recruit-filter-context-recovery.md)

## 问题与定位

招聘侧“前端开发”职位的 BOSS 筛选为活跃度不限、近期没有看过关闭、是否与同事交换简历关闭，但桌面端手动搜索打开了 BOSS 原生筛选弹窗。

任务数据中的招聘配置本身正确。前端通过 `/search/task/current` 恢复任务时，接口响应缺少 `configSnapshotJson/executionSnapshotJson`，本地任务被覆盖后执行上下文得到 `bossFilters=null`。历史通用归一化将空值解释为 `{activeness:1,viewResume:0,exchangeResume:1}`，最终打开了筛选弹窗。

## 实现

- `bossSearchFilters.js` 独立增加 AI 寻聘全不限默认值，保留历史 BOSS 默认值。
- `aiRecruitTaskContext.js` 增加 AI 身份解析、任务元数据合并和执行响应快照回填；手动任务优先读取执行快照，自动任务继续读取冻结任务配置。
- `SearchTasks.js` 在 `/current` 恢复时保留已有任务和渠道冻结字段，在 `/execute` 后立即回填快照与租约。
- `IndexPage.vue` 手动创建任务携带 `aiRecruit=true`，推荐执行器按任务类型选择筛选归一化。
- i快招后端扩展 `/create`、`/current`、`/execute` 和渠道摘要响应，返回 AI 任务身份及冻结快照；没有数据库结构变化。

## 自动搜索影响

- 自动和手动任务继续共用 `runBossRecommend`，不存在两套搜索实现。
- 自动任务 `triggerSource=SYSTEM`，仍从 `configSnapshotJson` 读取冻结配置，并优先于旧渠道配置。
- AI 筛选全 `0` 默认只用于缺失上下文；招聘明确配置的筛选值会被保留。
- 普通非 AI 搜索没有设置 `aiRecruit=true`，继续使用原 `BOSS_FILTER_DEFAULTS`，不会因本次修改改变历史行为。

## 验证

- `node --test src/util/bossSearchFilters.test.js src/util/aiRecruitTaskContext.test.js src/util/searchTaskPayloadBuilder.test.js`：15/15 通过。
- `node --test src/util/*.test.js`：188/188 通过。
- 目标文件 `npx eslint`：通过。
- 根目录 `npm run lint`：通过。
- 后端 `SearchTaskControllerTest`、`SearchTaskExecutionServiceImplTest`、`SearchTaskServiceImplTest`：57/57 通过，0 failure、0 error。
- 后端 Maven reactor 构建：`BUILD SUCCESS`。
- `git diff --check`：两个仓库均通过。

## 未验证与回滚

- 尚未在测试环境用同一职位分别执行自动搜索和手动搜索，确认 BOSS 页面不再打开原生筛选弹窗。
- 未执行部署和真实 BOSS 长跑；本次无表结构变更。
- 回滚应用代码即可恢复旧响应和上下文处理，不需要数据修复。
