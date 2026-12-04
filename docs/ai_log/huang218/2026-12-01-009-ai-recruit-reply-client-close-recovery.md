# 2026-12-01 AI 编码日志：回复任务客户端关闭恢复

## 任务

修复客户端正常关闭后日计划进入 `STOPPED/CLIENT_CLOSED`、重新打开后手动触发回复任务按钮不可点击的问题，并避免后续再次卡死。

## 依据

- `SettingsModal.vue` 和 `aiRecruitReplyTask.js` 的手动触发门禁。
- 后端 `triggerManualReplyTask`、`afterReplyChannelFinished` 和客户端任务终止链路的日计划状态处理。
- 既有“停止本次回复”需求要求只结束当前轮次并在 30-120 分钟后重新开始。

## 改动

- 前端手动触发门禁仅对 `STOPPED + CLIENT_CLOSED` 增加兼容恢复，其他停止原因继续禁用。
- 设置弹窗把日计划 `lastErrorCode` 纳入判断，并显示中文恢复状态；运行面板不再直接展示 `CLIENT_CLOSED` 英文码。
- 后端手动触发允许历史 `STOPPED + CLIENT_CLOSED` 计划复用原任务重置和渠道重置流程。
- 正常关闭客户端时，终止服务委托回复任务服务结束当前轮次并重新随机 30-120 分钟，不再清空下一轮并永久停止。
- 回复 `finish` 回调收到 `CLIENT_CLOSED` 时同样重新安排下一轮；登录、账号、会话等异常停止保持原行为。
- 补充历史状态恢复、正常关闭重排、终止服务委托和异常停止边界测试。

## 验证

```text
node --test src/util/aiRecruitReplyTask.test.js
mvn -pl :ihire-solution-start -am \
  -Dtest=AiRecruitReplyTaskServiceImplTest,AiRecruitClientTaskTerminationServiceImplTest \
  -DfailIfNoTests=false -Dsurefire.failIfNoSpecifiedTests=false test
```

结果：前端 16 个用例通过；后端 36 个用例通过，0 failure、0 error、0 skipped，Maven reactor `BUILD SUCCESS`。两个仓库 `git diff --check` 通过。

## 遗留

- 未部署测试环境。
- 需用真实客户端验证：执行中正常关闭后重新打开，日计划保持 `REPLY_WAITING`，并能在随机等待到期后自动领取下一轮。
- 对已经卡在 `STOPPED/CLIENT_CLOSED` 的旧数据，部署前后可通过手动触发恢复到 `REPLY_WAITING`。
