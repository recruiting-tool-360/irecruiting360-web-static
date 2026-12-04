# AI 寻聘回复任务客户端关闭恢复

最后更新：2026-12-01

状态：已实现待联调

## 背景

客户端正常关闭时，正在执行的回复渠道虽然应以 `STOPPED/CLIENT_CLOSED` 收口，但当天日计划也被置为 `STOPPED` 并清空下一轮时间。用户重新打开客户端后，自动搜索已完成、BOSS 已登录且客户端会话可执行，手动触发按钮仍因日计划状态不是 `COMPLETED/REPLY_WAITING` 而不可点击。

这与既有“结束当前回复轮次后重新计时，不关闭当天自动回复”的规则冲突，也会让旧客户端关闭产生的卡死状态缺少恢复入口。

## 目标

- 正常关闭客户端时，只结束当前回复轮次，日计划回到 `REPLY_WAITING` 或按窗口进入 `COMPLETED`。
- 已经落在历史 `STOPPED/CLIENT_CLOSED` 状态的当日计划允许手动触发恢复。
- 其他账号级停止、登录异常、会话替换和搜索结果异常仍不允许借手动入口绕过。
- 前后端状态判定保持一致，不新增表、字段、索引或数据库迁移。

## 非目标

- 不恢复客户端重启前已经点击但未完成的候选人。
- 不改变 BOSS 回复扫描、附件优先、评分、导入、权益弹窗和 08:00-24:00 执行窗口。
- 不放开任意 `STOPPED` 日计划。
- 不改变正式构建隐藏手动测试入口的策略。

## 实现规则

1. 前端 `isReplyPlanManuallyTriggerable` 除 `COMPLETED/REPLY_WAITING` 外，仅接受 `STOPPED + lastErrorCode=CLIENT_CLOSED`。
2. 设置弹窗把 `lastErrorCode` 传入门禁，并将该状态展示为“客户端已关闭，可手动恢复”；其他停止原因继续显示“任务已停止”。
3. 后端手动触发接口仅在 `STOPPED + CLIENT_CLOSED` 时复用原任务重置、渠道重置和立即排队逻辑，其他 `STOPPED` 继续返回不可触发。
4. 后端正常关闭终止回复任务时不再直接把日计划永久置为 `STOPPED`，而是复用回复轮次结束逻辑重新随机 30-120 分钟；跨业务日进入 `COMPLETED`。
5. 回复 `finish` 回调收到 `CLIENT_CLOSED` 时与正常关闭终止路径保持一致，不进入账号级永久停止。
6. 运行状态中的旧 `CLIENT_CLOSED` 告警只显示中文“客户端已关闭”，不把内部错误码暴露给用户。

## 验收

- [x] `STOPPED + CLIENT_CLOSED` 可手动触发。
- [x] `STOPPED + INTERRUPTED` 等其他停止原因仍不可手动触发。
- [x] 正常关闭正在执行的回复任务后，下一轮重新进入 30-120 分钟等待。
- [x] 手动恢复后清除日计划旧错误码并重新排队。
- [x] 不修改数据库结构。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/components/clients/SettingsModal.vue`
- `src/components/clients/AiRecruitRuntimePanel.vue`
- `ihire-solution-service` 回复任务和客户端终止服务

## 验证

- 前端 `aiRecruitReplyTask.test.js` 16 个用例通过。
- 后端 `AiRecruitReplyTaskServiceImplTest` 34 个、`AiRecruitClientTaskTerminationServiceImplTest` 2 个，共 36 个定向用例通过。
- 两个仓库 `git diff --check` 通过。
- 未部署测试环境，未验证真实客户端关闭后重新打开和下一轮自动领取。
