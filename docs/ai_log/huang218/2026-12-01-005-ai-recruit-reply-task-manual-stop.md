# 2026-12-01 AI 编码日志：AI 回复任务停止本次轮次

## 任务

在桌面端运行状态面板增加当前回复轮次停止入口，并确保停止后仅重新计时，不关闭自动回复。

## 依据

- `AiRecruitRuntimePanel.vue` 的日计划状态和回复运行态展示。
- `aiRecruitReplyTaskRunner.js` 的任务租约、执行队列和 BOSS 页签清理。
- 后端 `POST /ai-recruit/task/reply-task/stop` 的 `REPLY_WAITING` 响应和用户停止语义。

## 改动

- 新增 `stopAiRecruitReplyTask` 和 `isReplyPlanStoppable`。
- 运行状态卡片下方只对 `REPLY_RUNNING` 展示停止按钮，加入二次确认、请求中状态和移动端全宽样式。
- 停止成功后先登记 `taskId + taskLeaseEpoch` 用户停止标记，再提交日计划响应、清理本地租约并调用 `cancelAllScripts()`。
- 回复执行器把 `BOSS_REPLY_TASK_STOPPED_USER` 归类为 `STOPPED`，跳过 `/finish`，保留租约清理和 BOSS 页签解锁。
- 附件评分轮询增加任务租约/停止检查，避免停止后继续轮询。
- 更新需求、架构、ADR、变更、路线图和数据模型说明。

## 验证

```text
node --test src/util/aiRecruitReplyTask.test.js
```

结果：15 个用例通过，0 fail、0 cancelled、0 skipped。

目标文件 ESLint 和 `git diff --check` 通过。按约定未执行 build。

## 遗留

- 在真实 BOSS 回复执行中验证停止按钮、脚本取消和页签解锁。
- 验证后端下一轮重新随机 30-120 分钟并能自动领取。
- 验证等待状态和跨业务日完成状态不展示停止入口。
