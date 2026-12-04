# AI 寻聘搜索筛选模式停止条件

最后更新：2026-11-29

状态：已实现待联调

## 背景

AI 搜索包含 `FILTER_ONLY` 和 `FILTER_AND_GREET` 两种职位模式，但桌面端执行守卫仍把沟通额度耗尽统一视为任务停止条件，手动搜索也统一要求期望简历数大于 0。该行为会让仅筛选职位在沟通额度为 0 时被错误阻断，也会让筛选并打招呼职位在期望简历数为 0 时无法启动。

## 目标

- `FILTER_ONLY` 的完成条件只由累计评分通过人数是否达到期望简历数决定。
- `FILTER_AND_GREET` 不按期望简历数停止，由沟通上限、BOSS 权益或候选池耗尽停止。
- `FILTER_ONLY` 不受沟通额度门禁影响。
- `FILTER_AND_GREET` 期望简历数为 0 时仍可手动搜索，批大小回退为 5。
- 详情评分通过只判断 `totalScore >= scoreLine`；列表预筛仍只判断硬性要求和一票否决。
- 不改变自动搜索与手动搜索共用执行器的结构。

## 非目标

- 不修改 BOSS 推荐、列表预筛、收藏、打招呼或 SSE 协议。
- 不把 `replyResumeEnabled` 引入搜索任务停止条件。
- 不新增数据库表、字段、索引或迁移。
- 不修改桌面端批大小上限；0 继续沿用现有回退值 5。

## 实现规则

1. `aiRecruitTaskExecutionGuard` 只对 `REPLY` 和 `FILTER_AND_GREET` 搜索检查 `effectiveRemainingCount`；`FILTER_ONLY` 永远跳过沟通额度停止分支。
2. `deriveManualSearchState` 只在 `FILTER_ONLY` 时添加 `EXPECTED_RESUME_COUNT_EMPTY`，并把归一化后的 `filterMode` 写入返回状态。
3. 搜索执行上下文缺失或非法筛选模式时继续按 `FILTER_AND_GREET` 失败关闭。
4. 任务快照和日计划对 `FILTER_ONLY` 要求期望数大于 0；对 `FILTER_AND_GREET` 允许 0 或缺失。
5. 日计划对 `FILTER_AND_GREET` 继续要求沟通额度大于 0；`FILTER_ONLY` 不再要求沟通额度。
6. 后端批次完成事件对 AI `FILTER_AND_GREET` 返回 `shouldContinue=null`，不按 `targetCount` 结束；`FILTER_ONLY` 和非 AI 历史任务保持原目标计数逻辑。

## 验收

- [x] `FILTER_ONLY` 在沟通额度为 0、期望数大于 0 时继续执行。
- [x] `FILTER_AND_GREET` 在沟通额度为 0 时停止。
- [x] `FILTER_AND_GREET` 期望数为 0 时手动搜索状态为可执行。
- [x] `FILTER_ONLY` 期望数为 0 时继续返回明确阻断原因。
- [x] `FILTER_ONLY` 沟通额度为 0 的职位仍可进入日计划。
- [x] `FILTER_AND_GREET` 期望数为 0 的职位仍可进入任务快照和手动搜索上下文。
- [x] 定向 Node 测试通过。

## 风险与回滚

- 仅修改前端纯判断和返回状态，不改接口字段；回滚前端构建即可恢复原门禁。
- 若旧响应缺少 `filterMode`，按现有失败关闭缺省值 `FILTER_AND_GREET` 处理，避免仅筛选误用沟通额度。

## 实施结果

- `aiRecruitTaskExecutionGuard` 已把沟通额度门禁限定到 `REPLY` 与 `FILTER_AND_GREET` 搜索；`FILTER_ONLY` 只保留客户端会话、登录态、租约和执行时间窗等通用门禁。
- `deriveManualSearchState` 已只对 `FILTER_ONLY` 校验期望简历数，并在返回状态中提供归一化后的 `filterMode`。
- 定向 Node 测试 26 个通过；全量 `node --test src/util/*.test.js` 199 个通过，根目录 `npm run lint` 通过。
- 按约定本轮未执行 build，也未在真实桌面端和 BOSS 页面完成两种模式的端到端长跑。
