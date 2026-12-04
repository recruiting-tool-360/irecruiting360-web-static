# AI 寻聘启动前沟通额度预检查

最后更新：2026-11-30

状态：已实现待联调

## 背景

筛选并打招呼搜索原先只在候选人收藏、即将真实点击 BOSS 打招呼时校验额度。职位沟通额度已经用完时，客户端仍会打开推荐页并执行预筛、详情、上传和评分，造成无效 RPA，用户也会误以为任务已经开始。

## 目标

- `FILTER_AND_GREET` 在 `/execute` 领取租约后、打开 BOSS 推荐页和执行 RPA 前先检查剩余沟通额度。
- 额度为 0 或预检查失败时不显示 BOSS 蒙层、不打开推荐页、不执行候选人操作，直接结束当前职位。
- 剩余 1 至 4 时批次人数取剩余额度，剩余大于等于 5 时最多取 5。
- 后续批次按本地已成功扣减的额度重新计算，不继续抓取超过剩余额度的候选人。
- `FILTER_ONLY` 跳过预检查，批大小继续取期望简历数与 5 的较小值。
- 候选人点击前的 `/greeting-quota/check` 继续作为最终兜底。

## 非目标

- 不修改后端额度计算公式、BOSS 权益采集规则或业务日口径。
- 不把 `FILTER_AND_GREET` 降级成 `FILTER_ONLY`。
- 不新增数据库表、字段、索引或迁移。
- 不通过预检查替代真实点击前的候选级校验。

## 实施

1. `SearchTaskApi` 新增 `precheckAiRecruitGreetingQuota`，请求只携带任务、渠道和租约上下文。
2. `buildSearchGreetingQuotaPrecheckPayload` 不要求 `candidateRef/taskResumeId`，避免在尚未产生候选人结果行时依赖结果记录。
3. `IndexPage` 在 `/execute` 成功并回填租约后调用预检查；只有通过后才进入 `OPENING`、显示蒙层和启动推荐 RPA。
4. 预检查通过后把 `aiUsedCount/effectiveRemainingCount/allocatedLimit` 写入现有本地额度 Map。
5. 每批开始前用最新任务上下文和本地剩余额度计算批大小；`FILTER_AND_GREET` 剩余为 0 时不启动下一批。
6. 普通非 AI 搜索继续使用原 `resolveScoreBatchSize`，不改变历史行为。

## 验收

- [x] 无候选人结果行时也能完成启动前预检查。
- [x] 额度为 0 时前端在 `OPENING` 前停止，不显示蒙层、不打开 BOSS。
- [x] 剩余 1 至 4 时批大小等于剩余数。
- [x] 剩余大于等于 5 时批大小等于 5。
- [x] `FILTER_ONLY` 不调用预检查且不受沟通额度影响。
- [x] 预检查网络或接口失败时失败关闭。
- [x] 候选级额度校验和已沟通候选人跳过逻辑保持。
- [ ] 测试环境验证额度为 0、剩余 2、剩余 5 以上以及跨批次扣减。

## 验证

- 前端全量 `node --test --test-concurrency=1 src/util/*.test.js`：215 个通过，0 失败。
- 前端定向 Node 测试 39 个通过。
- `src/config/searchTaskConfig.test.js` 定向测试通过。
- 目标 ESLint 和根目录 `npm run lint` 通过。
- 按约定未执行 build。

## 风险与回滚

- 预检查与真实点击之间仍有时间窗，因此候选级校验不能删除。
- 旧前端不调用新接口时保持原行为；回滚前端即可恢复原启动时机。
- 不涉及数据库变更。
