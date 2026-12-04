# 2026-11-29-001 AI 搜索筛选模式停止策略

## 目标

按修正后的产品口径区分 AI 搜索任务停止条件：

- `FILTER_ONLY` 按累计详情评分通过人数达到期望简历数停止，不受沟通额度影响。
- `FILTER_AND_GREET` 不按期望简历数停止，由沟通上限、BOSS 权益、候选池耗尽或其他通用执行门禁停止。
- 详情评分只按 `totalScore >= scoreLine` 判断最终通过；列表预筛仍只消费硬性要求和一票否决。

## 实现

- `src/util/aiRecruitTaskExecutionGuard.js` 只对回复任务和筛选并打招呼搜索检查沟通额度。
- `src/util/aiRecruitManualSearch.js` 只要求 `FILTER_ONLY` 配置正数期望简历数，并返回归一化 `filterMode`。
- 后端 `ResumeScoreBatchCompletionService` 对 AI 筛选并打招呼任务返回 `shouldContinue=null`，仅筛选任务继续按通过人数与 `targetCount` 计算。
- 日计划、任务快照和手动搜索上下文按模式分别校验期望数与沟通额度。
- `HarnessResumeScoreCallbackService` 对 AI 搜索任务解析职位分数线，以总分是否达到分数线写入最终 `hard_rule_pass`；缺失分数线时以 `SEARCH_SCORE_LINE_MISSING` 失败关闭。

## 关键边界

- 每个候选人最多评分两次：列表预筛一次，详情评分一次。
- 列表预筛 `PASS/UNKNOWN` 进入详情评分，`REJECTED` 不进入。
- 批次人数继续为 `min(5, targetCount)`；`FILTER_AND_GREET` 期望数为 0 时回退 5。
- `shouldContinue=null` 表示没有目标数停止结论，前端继续下一批。
- 不修改数据库表结构，AI 搜索复用 `condition_resume.hard_rule_pass` 表示总分达到分数线。

## 验证

- 前端定向 Node 测试 26 个通过。
- 全量 `node --test src/util/*.test.js` 199 个通过。
- 根目录 `npm run lint` 通过。
- 后端定向测试 71 个通过，0 failure、0 error。
- 后端全量 `mvn -pl :ihire-solution-start -am test -Dmaven.test.failure.ignore=false`：560 个测试通过，0 failure、0 error、3 skipped。
- 两个仓库 `git diff --check` 通过；按用户要求未执行 build。

## 未验证

- 未部署测试环境。
- 未在真实桌面端、BOSS 推荐页和 Harness 回调环境验证 `FILTER_ONLY` 达标停止、`FILTER_AND_GREET` 沟通上限停止及权益耗尽停止。
