# 2026-11-30-005 AI 寻聘启动前沟通额度预检查

## 目标

让 `FILTER_AND_GREET` 在打开 BOSS 推荐页和启动 RPA 前确认剩余沟通额度，避免额度已经耗尽时仍执行预筛、详情截图和评分，最后才在打招呼阶段停止。

## 实现

- `src/api/aiRecruit/SearchTaskApi.js` 新增 `/ai-recruit/task/greeting-quota/precheck` 调用。
- `src/util/aiRecruitCandidateAction.js` 新增无候选人结果的预检查 payload。
- `src/config/searchTaskConfig.js` 新增 AI 搜索批大小计算：仅筛选按期望简历数，筛选并打招呼按当前剩余额度且最多 5。
- `src/pages/IndexPage.vue` 在 `/execute` 合并租约后、`setPhase("OPENING")` 和 `showOverlay` 前执行预检查；拒绝或异常时设置推荐渠道 outcome、结束当前职位并直接返回。
- 预检查通过后将额度快照写入现有本地 Map，每轮批处理前根据最新任务上下文计算批大小；余额为 0 时不再进入下一批。
- 原有候选点击前 `/greeting-quota/check` 保持不变，继续处理预检查与实际点击之间的额度变化。

## 关键边界

- 预检查发生在推荐蒙层和 BOSS 推荐页启动前。
- `FILTER_ONLY` 不调用预检查，批大小仍取 `min(expectedResumeCount, 5)`。
- `FILTER_AND_GREET` 只把明确的剩余额度作为批次上限；无法确认额度时停止下一批。
- 普通非 AI 搜索保持原 `resolveScoreBatchSize` 逻辑。
- 不新增本地持久化字段或数据库结构。

## 验证

- 后端定向测试 `AiRecruitSearchCandidateActionServiceImplTest,AiRecruitCandidateActionControllerTest`：16 个通过，0 失败。
- 前端全量工具测试：215 个通过，0 失败。
- 前端定向 Node 测试：39 个通过。
- `src/config/searchTaskConfig.test.js`：通过。
- 目标 ESLint 和根目录 `npm run lint`：通过。
- 两个仓库 `git diff --check`：通过。
- 按用户要求未执行 build。

## 未验证

- 未部署测试环境，未在真实桌面客户端连接测试后端验证额度为 0、剩余 2、剩余 5 以上和跨批次成功扣减。
- 真实 BOSS 页面不再打开只能在前端顺序和后端接口测试层确认，需部署后结合客户端日志复测。
