# 2026-12-01 AI 寻聘回复任务全局分类与执行窗口

> 历史日志：本文件记录的 10 人前端执行窗口已由 i快招前端需求 035 和后端契约 028 替代。当前桌面端在全量只读分类和全局排序后，仅即将处理当前候选人时调用一次单元素 `scan-result`，当前候选人结束后再进入下一人；10 人窗口不再作为当前实现。

## 任务

将回复任务从“扫描后按 500 人直接落库”调整为“全量只读分类、全局回访优先、每 10 人落库执行”，同时保证不改表结构。

## 初始问题

- 回复任务扫描 100 个以上未读时，原执行器会按大分片调用 `scan-result`，运行面板一次出现大量待处理候选人。
- 跨轮待回访优先级只在分片内排序，位于列表后部的 `FOLLOW_UP_RESPONSE` 可能排在新未读之后。
- 若为了全局排序先全量落库，则会提前写入最终可能因已有附件或评分而关闭的候选人。
- 分类若逐个候选人查询当前任务和历史回访，100 个以上未读会产生线性数据库查询次数。

## 实施

### 后端

- 新增 `POST /ai-recruit/task/reply-candidates/classify`，请求体与 `scan-result` 相同。
- 新接口使用只读事务，复用任务、渠道、客户端会话、epoch 和任务租约校验。
- 返回值包含 `receivedCount/unreadCount/newUnreadCount/followUpCount/closedCount` 和逐候选人分类。
- 当前任务候选人新增按任务和渠道执行单元批量查询。
- 历史回访候选人新增按公司、BOSS 账号、BOSS 公司和 BOSS 职位一次查询，最多 5000 条，再按 `conversationId` 和 `followUp.locatorHash` 建内存索引。
- 保留原写接口的逐候选人历史匹配逻辑，确保执行窗口落库时仍以数据库最新状态为准。
- 分类过程不调用 `insert/update`，不修改扫描时间、动作状态、回访次数或候选人状态。

### 前端

- 新增 `classifyReplyCandidates()` API。
- 扫描完整未读列表后先提交全量分类，再合并分类结果并全局排序。
- `FOLLOW_UP_CLOSED` 只计入分类统计，不写入 `replyCandidates`，不增加 `processedCount`。
- 可执行候选人按 `REPLY_EXECUTION_WINDOW_SIZE = 10` 切分。
- 每个窗口开始前调用原 `scan-result`；只有后端成功返回的窗口候选人才进入 `replyCandidates`。
- 使用后端返回的 `candidateSource/missingActions/actionState` 覆盖本地分类，处理分类与落库之间的状态变化。
- `replyRun` 新增分类数、待回访数、新未读数、关闭数、可执行数、窗口大小、当前窗口序号和本窗口人数。
- 运行面板增加分类汇总和当前执行窗口展示。

## 关键文件

- `ihire-solution-dao/.../ReplyTaskCandidateMapper.java`
- `ihire-solution-service/.../AiRecruitReplyTaskServiceImpl.java`
- `ihire-solution-service/.../AiRecruitReplyCandidateClassification.java`
- `ihire-solution-service/.../AiRecruitReplyCandidateClassificationResult.java`
- `ihire-solution-start/.../AiRecruitCandidateActionController.java`
- `src/api/aiRecruit/ReplyTaskApi.js`
- `src/util/aiRecruitReplyTask.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`

## 异常处理

- 分类接口失败：当前回复职位执行失败，不伪装成空未读。
- 窗口落库失败：停止当前回复职位，后续窗口不写入。
- 后端漏返窗口候选人：记录 `BACKEND_SCAN_RESULT_MISSING` 并跳过，不使用本地分类伪造动作。
- 分类项缺失：回退为 `NEW_UNREAD`，候选人不丢失。
- 分类后状态变化：以后端窗口响应为准。
- 历史查询达到固定上限：未命中项安全回退为新未读，后续写接口仍会按原逻辑重新匹配历史。

## 数据库

- 不新增或修改表、字段、索引、唯一键和迁移。
- 新增查询均为 `SELECT`，执行窗口仍使用现有 `reply_task_candidate` 写接口。

## 验证

```bash
node --check src/util/aiRecruitReplyTask.js
node --check src/util/automation/aiRecruitReplyTaskRunner.js
node --test src/util/aiRecruitReplyTask.test.js
npx eslint <目标前端文件>
mvn -pl :ihire-solution-start -am \
  -Dtest=AiRecruitReplyTaskServiceImplTest,AiRecruitCandidateActionServiceImplTest,AiRecruitCandidateActionControllerTest \
  -DfailIfNoTests=false -Dsurefire.failIfNoSpecifiedTests=false test
```

结果：

- 前端 `aiRecruitReplyTask.test.js` 19 个用例通过。
- 前端目标 ESLint 通过。
- 前端全量 `src/util/*.test.js` 238 个用例通过。
- 前端 `npm run lint` 0 error，`npm run build` 构建成功；构建保留既有 CSS/包体积警告。
- 后端三组定向测试 48 个用例通过。
- 后端全量测试 602 个用例通过，0 failure、0 error、3 skipped，`BUILD SUCCESS`。
- 后端测试覆盖只读分类、当前任务批量预取、历史回访批量预取、已评分关闭、Controller 路由和 Service 路由。
- 两仓库 `git diff --check` 通过。

## 未验证

- 真实 BOSS 100 条以上未读列表的全量扫描和分类耗时。
- 10 人窗口之间切换时的页面滚动、虚拟列表和慢网络表现。
- 待回访候选人位于 100 条之后时是否在第一个窗口执行。
- 分类后到落库之间候选人附件或评分状态变化的真实竞态。
