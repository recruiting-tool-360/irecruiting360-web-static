# AI 寻聘回复任务停止本次轮次

最后更新：2026-12-01

状态：已实现待联调

## 背景

回复任务默认自动运行并按 30-120 分钟随机间隔调度。用户需要在运行状态面板看到本轮执行时主动停止，但停止不能关闭自动回复，也不能把日计划设置为 `STOPPED`。原运行面板只有状态展示，没有安全的本轮停止入口。

## 目标

- 当前日计划为 `REPLY_RUNNING` 时，在“运行状态”卡片下方展示“停止本次回复”。
- 点击后二次确认，明确说明只结束本轮，30-120 分钟后自动开始下一轮。
- 停止请求成功后取消当前自动化脚本、清理本地租约并解锁 BOSS 页签。
- 用户停止按正常 `STOPPED_BY_USER` 收尾，不显示为执行失败。
- 等待下一轮和已完成状态不展示停止按钮。

## 非目标

- 不关闭自动回复，不修改 `08:00-24:00` 窗口。
- 不停止当天日计划，不清理当前业务日计划。
- 不改变候选扫描、附件优先、权益停止、评分和导入逻辑。
- 不新增表、字段、索引或数据库迁移。

## 实现规则

1. `isReplyPlanStoppable(planStatus)` 只在 `REPLY_RUNNING` 返回 true。
2. 按钮位于运行状态卡片的 `arr-state` 下方，使用稳定的停止图标、紧凑字号和移动端全宽布局。
3. 二次确认文案说明“本轮立即结束、30-120 分钟后下一轮、AI 自动回复不会关闭”。
4. 前端调用 `POST /ai-recruit/task/reply-task/stop`，携带当前 `clientSessionId/sessionEpoch`，不传日计划或任务状态作为授权依据。
5. 请求成功后先调用 `stopActiveReplyTask(taskId, taskLeaseEpoch)` 登记本地停止标记，再提交日计划响应、清理任务租约并调用 `cancelAllScripts()`。
6. 回复执行器在附件轮询、动作和候选人循环的租约检查中识别 `BOSS_REPLY_TASK_STOPPED_USER`，进入 `STOPPED/STOPPED_BY_USER`，不调用 `/finish` 覆盖后端停止事务。
7. `finally` 仍执行 BOSS 回复页签解锁和本地任务清理；用户停止不显示失败通知或失败错误。
8. 后端返回 `REPLY_WAITING` 时提示下一轮将在 30-120 分钟后开始；返回 `COMPLETED` 时提示今日不再安排下一轮。

## 验收

- [x] 只有 `REPLY_RUNNING` 展示停止按钮。
- [x] 等待状态不展示停止按钮。
- [x] 停止前显示二次确认，取消不会发请求。
- [x] 请求中按钮禁用并显示“正在停止…”。
- [x] 用户停止被归类为 `STOPPED`，不是 `FAILED`。
- [x] 停止后取消脚本并清理租约，不关闭自动回复。
- [x] 后端状态和响应字段沿用触发接口结果结构。

## 影响模块

- `src/api/aiRecruit/ReplyTaskApi.js`
- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`

## 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：15 个用例通过。
- 目标文件 ESLint 通过。
- 未执行 build，未部署测试环境，真实 BOSS 执行中取消和下一轮自动领取待联调。
