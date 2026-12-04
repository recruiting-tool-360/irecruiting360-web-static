# AI 寻聘回复任务租约丢失手动恢复

最后更新：2026-12-02

状态：已实现待联调

## 现象

客户端回复任务日计划显示 `STOPPED`、错误码 `TASK_LEASE_LOST` 后，“手动触发回复任务”按钮不可点击。

## 根因

手动触发存在前后端两个独立门禁：

- 前端 `isReplyPlanManuallyTriggerable()` 只允许 `COMPLETED`、`REPLY_WAITING` 以及 `STOPPED/CLIENT_CLOSED`。
- 后端 `triggerManualReplyTask()` 同样只允许 `STOPPED/CLIENT_CLOSED` 恢复。

`TASK_LEASE_LOST` 表示任务租约因进程崩溃、心跳中断或过期回收而丢失，属于可恢复执行中断，不应与登录失效、账号替换、权益耗尽和用户主动停止等永久业务终止共用禁用策略。

## 修改

- 前端新增 `isReplyPlanRecoverableStopCode()`，统一维护 `CLIENT_CLOSED/TASK_LEASE_LOST`。
- `isReplyPlanManuallyTriggerable()` 使用同一恢复白名单，租约丢失后按钮恢复可用。
- 设置弹窗对 `TASK_LEASE_LOST` 展示“任务执行中断，可手动重试”，对 `CLIENT_CLOSED` 保留原中文提示。
- 后端 `triggerManualReplyTask()` 使用同一恢复范围，复用原回复任务、渠道重置和立即排队流程。
- 不新增自动触发、不修改租约校验，也不放宽 `REPLY_RUNNING` 重复触发。

## 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- 前端目标 ESLint 通过。
- Web `npm run build` 通过，仅保留仓库既有 CSS、browserslist 和包体积 warning。
- 后端 `AiRecruitReplyTaskServiceImplTest`：41 个用例通过。
- 两个仓库 `git diff --check` 通过。

## 未验证

- 尚未部署前端和后端。
- 尚未在真实客户端对 `STOPPED/TASK_LEASE_LOST` 日计划点击手动触发并观察任务重新进入 `REPLY_WAITING`。
- 未验证真实执行中的租约丢失、重新打开客户端和手动恢复后的 BOSS 回复全链路。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/components/clients/SettingsModal.vue`
- `docs/requirements/huang218/029-ai-recruit-reply-trigger-visibility.md`
- 后端 `AiRecruitReplyTaskServiceImpl.java`
- 后端 `AiRecruitReplyTaskServiceImplTest.java`
