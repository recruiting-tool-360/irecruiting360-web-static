# 2026-12-01 AI 寻聘回复任务逐人落库并立即处理

## 任务

将回复任务从“每 10 人先批量写 `scan-result`，再逐个执行”调整为“即将处理当前候选人时才单人写库并立即执行”，避免批量写入后任务中途结束留下多条待处理记录。

## 初始问题

- 034 的全量分类和全局排序解决了跨窗口回访优先级，但执行窗口仍会提前落库最多 10 人。
- 如果窗口内只处理了少量候选人后停止，其余候选人已经在当前任务下产生无有效动作的记录。
- 一次写入大量待处理候选人不符合“处理一个再进入下一个”的执行节奏。

## 实施

- 保留完整 BOSS 未读扫描、只读 `reply-candidates/classify` 和全局排序。
- 删除 `REPLY_EXECUTION_WINDOW_SIZE`、`chunkReplyCandidates` 和窗口序号运行态。
- 每位可执行候选人开始前重新校验任务租约，并单独调用 `reply-candidates/scan-result`。
- 只有当前候选人取得后端快照后才进入运行面板并执行附件、动作、截图评分和导入。
- 当前候选人执行结束后才进入下一人；停止、租约失效或致命错误会中断剩余循环。
- 运行面板改为展示 `currentCandidateIndex/currentCandidateTotal`，不再出现“批”。

## 关键文件

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`

## 异常处理

- 分类接口失败：当前职位失败停止，不进入逐人写库。
- 当前候选人 `scan-result` 失败：当前职位失败停止，后续候选人不写库。
- 后端漏返当前候选人：记录 `BACKEND_SCAN_RESULT_MISSING` 并跳过。
- 用户停止或租约失效：下一次写库前校验失败，不再写后续候选人。
- 后端回传状态变为 `FOLLOW_UP_CLOSED`：保留后端事实并结束当前候选人，不再执行动作。

## 数据库

- 不新增或修改表、字段、索引、唯一键和迁移。
- 复用现有 `company_id + search_task_id + search_task_channel_id + conversation_id` 唯一约束。

## 验证

```bash
node --check src/util/aiRecruitReplyTask.js
node --check src/util/automation/aiRecruitReplyTaskRunner.js
node --test src/util/aiRecruitReplyTask.test.js
npx eslint src/util/aiRecruitReplyTask.js src/util/aiRecruitReplyTask.test.js \
  src/util/automation/aiRecruitReplyTaskRunner.js \
  src/store/modules/AiRecruitClient.js \
  src/components/clients/AiRecruitRuntimePanel.vue
```

结果：

- `aiRecruitReplyTask.test.js` 19 个用例通过。
- `node --test src/util/*.test.js` 238 个用例通过。
- 两个目标文件语法检查通过。
- 目标文件 ESLint 通过。
- `npm run lint` 0 error；`npm run build` SPA 构建成功，保留既有 CSS 和包体积警告。
- 代码中不再存在 `REPLY_EXECUTION_WINDOW_SIZE`、`chunkReplyCandidates` 或旧窗口状态字段引用。

## 未验证

- 真实 BOSS 100 条以上未读列表下的逐人写库耗时。
- 弱网附件截图和评分期间的用户停止、租约失效。
- 测试环境部署后确认中途停止时最多只遗留当前 1 条未完成记录。
