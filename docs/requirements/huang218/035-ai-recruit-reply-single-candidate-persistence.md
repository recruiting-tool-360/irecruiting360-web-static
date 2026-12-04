# AI 寻聘回复任务逐人落库并立即处理

最后更新：2026-12-02

状态：历史方案；当前由 [047](047-ai-recruit-reply-full-scan-hybrid-input.md) 恢复全量分类和全局排序，并保留逐人 `scan-result`

> 本文保留“取消 10 人窗口、每位候选人单独 `scan-result` 并立即处理”的历史演进。当前实现先扫描单职位最多 100 人并全量只读分类，再按全局回访优先逐人调用 `scan-result`，详见 [047](047-ai-recruit-reply-full-scan-hybrid-input.md)。

## 背景

034 已把回复任务调整为全量扫描、只读分类和全局排序，但执行阶段仍按每 10 人调用一次 `reply-candidates/scan-result`。如果任务在窗口中途停止，当前窗口内尚未执行的候选人已经写入 `reply_task_candidate`，会留下多条没有产生有效业务动作的待处理记录。

## 目标

- 保留完整 BOSS 未读扫描和只读分类（已由 047 恢复）。
- 保留 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序（已由 047 恢复）。
- 取消 10 人执行窗口；准备处理某位候选人时，才单独调用一次 `scan-result`。
- 当前候选人完成附件检查、动作、截图评分和导入后，才进入下一候选人。
- 每个候选人写库前重新校验任务租约和用户停止状态；停止后不得写后续候选人。
- `FOLLOW_UP_CLOSED` 仍只计数跳过，不落库、不打开会话。
- 运行面板展示单人进度，不再出现“批”或执行窗口。

## 非目标

- 不改变只读分类接口、全局排序规则或后端候选人唯一键。
- 不改变附件优先、固定文案、求简历、截图评分、导入和权益停止逻辑。
- 不新增执行批次、游标、恢复表或后端协议。
- 不处理扫描结束后才进入 BOSS 未读列表的新候选人。

## 接口

### `POST /ai-recruit/task/reply-candidates/classify`

保持只读批量接口，请求体使用当前单职位扫描结果，最多 100 名候选人。分类阶段不得写 `reply_task_candidate`。

### `POST /ai-recruit/task/reply-candidates/scan-result`

接口调用粒度保持每次 1 名候选人。响应仍作为当前候选人的最终执行依据，后端返回的 `candidateSource/missingActions/actionState` 覆盖本地分类。

## 执行流程

1. 扫描 BOSS 当前职位的全部未读候选人。
2. 对完整集合调用只读分类接口。
3. 全局排序并排除本地已判定为 `FOLLOW_UP_CLOSED` 的候选人。
4. 遍历可执行候选人，每位候选人开始前校验任务租约。
5. 只把当前候选人提交 `scan-result`，并等待后端快照。
6. 后端漏返当前候选人时记录 `BACKEND_SCAN_RESULT_MISSING` 并跳过，不伪造本地状态。
7. 当前候选人立即执行附件检查、前置动作、截图、上传、评分和导入。
8. 当前候选人逻辑结束后再进入下一人；停止或致命错误会终止循环。

## 一致性

- 数据库唯一键仍为 `company_id + search_task_id + search_task_channel_id + conversation_id`，同一任务重复扫描只会更新原记录。
- 正常情况下最多只有当前正在处理的 1 条记录尚未产生最终业务动作。
- 分类后状态发生变化时，以后端 `scan-result` 响应为准；如果后端回传 `FOLLOW_UP_CLOSED`，该记录已完成本轮关闭判定。
- 分类接口失败或当前候选人 `scan-result` 失败时，当前回复职位失败停止，后续候选人不会写库。
- 用户停止、租约失效或 BOSS 权益不足时，当前职位剩余候选人不会继续调用 `scan-result`。

## 验收

- [x] 删除 10 人执行窗口常量和分块调用。
- [x] 每位候选人单独调用 `scan-result` 并在响应后立即处理。
- [x] 全局回访优先和 `FOLLOW_UP_CLOSED` 跳过规则保持不变（历史方案）。
- [x] 运行面板改为“第 X / 共 N 人”，不再展示批次。
- [x] 不新增表、字段、索引、迁移或后端接口。
- [x] 前端 19 个定向用例、238 个全量工具测试、全仓 lint、目标 ESLint、语法检查和 SPA 构建通过。
- [ ] 测试环境使用 100 个以上真实未读会话、弱网和中途停止验证逐人落库行为。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`

## 数据库

不新增或修改表、字段、索引、唯一键和迁移。
