# AI 寻聘回复任务全局分类与执行窗口（历史方案）

最后更新：2026-12-02

状态：历史方案，已由 035 替代；全量分类和全局排序仍有效，10 人执行窗口不再是当前实现

## 背景

回复任务会一次扫描 BOSS 当前职位的全部未读会话。原实现按每个 500 人分片直接写 `scan-result`，运行面板也会在写接口返回后一次创建大量“待处理”候选人；而跨轮待回访又要求在所有未读中优先处理 `FOLLOW_UP_RESPONSE`。只在分片内排序会让后面的待回访候选人排到新未读之后，直接全量落库则会让当前任务候选人表和处理面板一次膨胀到上百条。

## 目标

- BOSS 未读列表仍然先完整扫描，获得全部候选人和稳定定位哈希。
- 新增只读分类接口，对全部候选人统一返回 `FOLLOW_UP_RESPONSE/NEW_UNREAD/FOLLOW_UP_CLOSED`。
- 前端基于全量分类结果排序，确保所有待回访候选人都排在所有新未读之前。
- 每 10 人作为一个执行窗口调用现有 `scan-result` 落库并执行；当前窗口处理完后才进入下一窗口。
- 未进入当前执行窗口的候选人只保留在局部内存，不写入后端，也不进入运行面板候选人列表。
- `FOLLOW_UP_CLOSED` 只展示分类计数并跳过，不提前写入当前任务 `reply_task_candidate`。
- 分类阶段只读，不更新扫描时间、回访次数、动作状态、候选人状态或任务时间。
- 不新增或修改表、字段、索引、迁移和数据库约束。

## 非目标

- 不改变 BOSS 未读扫描、附件优先、固定文案、求简历、截图评分和导入流程。
- 不改变搜索任务、沟通额度、权益弹窗停止、回复任务触发和停止策略。
- 不把 10 人执行窗口定义成新的业务批次，不在后端保存窗口号或窗口状态。
- 不把分类结果作为最终执行事实；每窗口落库响应仍以服务端返回的 `candidateSource/missingActions/actionState` 为准。
- 不处理扫描完成后才新进入未读列表的候选人；这些候选人由下一轮回复任务重新发现。

## 接口

### `POST /ai-recruit/task/reply-candidates/classify`

请求体与 `/reply-candidates/scan-result` 相同，最多 500 名候选人。响应返回：

- `receivedCount/unreadCount/newUnreadCount/followUpCount/closedCount`。
- `candidates[]` 包含 `conversationId/candidateRef/candidateSource/locatorHash`。

接口复用任务、渠道、客户端会话、epoch 和任务租约校验，使用只读事务。当前任务候选人和同账号、公司、职位的历史成功固定文案候选人分别按职位批量预取，再在内存中按 `conversationId`、旧格式会话标识和 `followUp.locatorHash` 匹配，避免逐个未读候选人重复查库。

### `POST /ai-recruit/task/reply-candidates/scan-result`

保持原接口和写语义，仅由前端将调用粒度从 500 人调整为每个执行窗口最多 10 人。后端响应是该窗口最终执行依据。

## 执行流程

1. 扫描 BOSS 当前职位的全部未读候选人。
2. 将全部扫描结果提交只读分类接口。
3. 按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 做全局稳定排序。
4. 统计待回访、新未读和已评分跳过数量；关闭候选人不进入运行态。
5. 将可执行候选人按 10 人切分，但分组只存在于当前内存。
6. 开始一个窗口时，才把这批候选人提交 `scan-result`。
7. 使用该批后端返回值在运行面板创建候选人，并逐个检查附件、执行动作、截图评分和导入。
8. 当前窗口全部结束后再落库并执行下一窗口。

## 异常与一致性

- 分类接口失败时，当前回复职位以执行失败结束，不把分类异常降级为“没有未读”。
- 单个窗口 `scan-result` 失败时停止当前回复职位；后续未开始窗口不落库。
- 分类后到窗口落库前，候选人状态可能变化；后端返回的 `candidateSource` 覆盖本地分类，变为 `FOLLOW_UP_CLOSED` 时当前窗口内跳过。
- 后端漏返某个已提交窗口候选人时记录 `BACKEND_SCAN_RESULT_MISSING` 并跳过该候选人，不根据本地分类伪造动作状态。
- 分类接口缺少某候选人的分类项时，前端安全回退为 `NEW_UNREAD`，不丢候选人。
- 当前窗口内部件加载慢、权益不足、用户停止或页签失效仍沿用既有停止和恢复规则。
- 历史查询设置固定上限，极端超限时未命中的候选人会安全回退为新未读，后续写接口仍会复用原有历史匹配，不会直接丢失。

## 验收

- [x] 新增只读分类接口，分类调用不写 `reply_task_candidate`。
- [x] 历史回访和新未读混排时，全量待回访优先于后续窗口中的新未读。
- [x] 25 人扫描结果可全局排序并按 10 人执行窗口切分。
- [x] 缺少分类项时回退为 `NEW_UNREAD`。
- [x] `FOLLOW_UP_CLOSED` 只计数，不提前写入运行态或当前任务候选人表。
- [x] 当前任务和历史回访候选人在分类阶段各按职位批量预取一次。
- [x] 运行面板展示分类统计和当前执行窗口，不展示未进入窗口的候选人。
- [x] 不新增表、字段、索引或数据库迁移。
- [ ] 测试环境使用 100 个以上真实未读会话验证全量扫描、分类、10 人窗口和跨窗口回访优先。

## 验证结果

- 前端定向 `node --test src/util/aiRecruitReplyTask.test.js`：19 个用例通过。
- 前端全量 `node --test src/util/*.test.js`：238 个用例通过。
- 前端 `npm run lint`：0 error；`npm run build`：SPA 构建成功，保留既有 CSS/包体积警告。
- 后端三组定向测试：48 个用例通过，`BUILD SUCCESS`。
- 后端全量 `mvn -pl :ihire-solution-start -am test`：602 个用例通过，0 failure、0 error、3 skipped，`BUILD SUCCESS`。
- 两仓库 `git diff --check`：通过。

真实 BOSS 100+ 未读、弱网窗口切换和跨窗口回访联调仍未执行。

## 影响模块

- `ihire-solution-dao` 的 `ReplyTaskCandidateMapper` 只读查询。
- `ihire-solution-service` 的回复任务只读分类服务与分类模型。
- `ihire-solution-start` 的候选人动作 Controller 和客户端 API 文档。
- `src/api/aiRecruit/ReplyTaskApi.js`。
- `src/util/aiRecruitReplyTask.js`。
- `src/util/automation/aiRecruitReplyTaskRunner.js`。
- `src/store/modules/AiRecruitClient.js`。
- `src/components/clients/AiRecruitRuntimePanel.vue`。
