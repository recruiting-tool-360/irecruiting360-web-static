# 2026-12-01 AI 编码日志：AI 寻聘自动日计划结果条件恢复

## 任务

分析自动日计划任务 `#1779` 列表预筛成功但未进入详情评分的问题，并修复结果条件兼容与错误传播。

## 依据

- `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` 日志确认 `taskId=1779`、`taskChannelId=2350`、`prefilterBatchNo=1` 返回 1 名 `PASS`。
- `taskResumeBridge.js` 日志确认 `/results` 在发送前以 `searchConditionId` 缺失短路。
- 既有 `015-ai-recruit-result-condition-compatibility.md` 说明 AI 渠道任务条件可为空，旧结果表字段仍要求非空。
- 当前 `buildAiRecruitSearchExecutionContext` 可识别自动任务，但前端此前把“AI 任务”和“所有任务”的必填规则混在一起。

## 改动

- 新增 `taskResultCondition.js`，将结果条件来源解析为 `CHANNEL/REQUEST/SERVER_CONVERSATION/MISSING`。
- AI 自动任务允许在请求中传 `searchConditionId=null`，由后端使用会话历史兜底；普通任务仍要求条件。
- `taskResumeBridge` 对请求依赖、上下文、必填字段、业务响应、空候选人映射和网络错误抛出稳定错误码。
- `doFetchRecommend` 记录失败结果，`runRealAggregateSearch` 将失败继续传给任务执行器。
- 后端结果服务新增 `conversation_history.initial_search_condition_id` 兜底；自动任务按 `headcountId` 对应的 `position_id` 反查，并补充直接会话和职位反查两种服务测试。
- 更新需求、接口契约、架构、ADR、数据模型、路线图、变更日志和 AI 日志。

## 验证

```text
node --test src/util/taskResultCondition.test.js
node --test src/util/*.test.js
npm run lint -- --no-fix
npm run build
```

- 条件解析定向测试 4 个通过。
- 前端全量 Node 测试 234 个通过，0 fail。
- 根目录 lint 通过，0 error；项目既有 warning 不属于本次改动。
- Web build 通过。

后端定向测试：

```text
mvn -pl :ihire-solution-start -am \
  -Dtest=SearchTaskResultServiceImplTest \
  -Dsurefire.failIfNoSpecifiedTests=false test
```

- `SearchTaskResultServiceImplTest` 12 个用例通过，0 failure、0 error，Maven reactor `BUILD SUCCESS`。

## 遗留

- 尚未部署测试环境，未使用新的自动日计划任务验证 `/results` 请求实际发出、`taskResumes` 非空、Harness 评分回调和 `RESUME_SCORE_BATCH_COMPLETED`。
- 若会话历史也没有 `initial_search_condition_id`，后端会明确失败；需要在部署后观察该边界是否仍出现。
- 本次不修改数据库表、字段、索引或迁移；无需更新项目记忆。
