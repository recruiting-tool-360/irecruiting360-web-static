# 手动触发回复任务

日期：2026-11-24

## 背景

搜索任务联调期间，如果自动搜索完成后立即生成回复任务，会意外进入 BOSS 回复流程，干扰搜索链路验证。当前阶段需要默认关闭回复任务自动生成，并在桌面端设置弹窗保留显式手动触发入口。

## 前端变更

- `SettingsModal.vue` 新增“回复任务”区域，展示当前账号回复状态和“手动触发回复任务”按钮。
- 仅当客户端会话为 `READY/BUSY`、BOSS 为 `LOGGED_IN`、今日日计划已生成、`searchCompletedAt` 已写入且日计划为 `COMPLETED` 时允许点击。
- `ReplyTaskApi.js` 新增 `POST /ai-recruit/task/reply-task/trigger`，请求携带当前 `clientSessionId/sessionEpoch`。
- `AiRecruitClient.js` 新增手动触发结果合并，按 `dayPlanId/planVersion` 防止旧响应覆盖新日计划，并更新 `REPLY_WAITING`、`currentReplyTaskId` 和 `nextReplyAt`。
- 自动物化关闭时，自动搜索结束只进入 `COMPLETED`，不会创建回复任务；手动触发的一轮回复结束后回到 `COMPLETED`，不自动开始下一轮。

## 验证

- 相关 Node 定向测试 23 个通过，0 失败。
- `npm run lint` 通过，0 error；仓库既有 no-console 等 warning 未新增为失败门槛。
- `npm run build` 成功生成 `dist/spa`，并产出独立的 `ReplyTaskApi` 分包。
- 构建保留仓库既有的 CSS 注释、CSS nesting、大 chunk 和 browserslist 数据过期警告。

## 未验证

- 尚未在测试环境完成桌面端到 i快招后端的真实 HTTP 联调。
- 尚未使用真实 BOSS 账号长跑“完成搜索 -> 手动触发 -> 回复轮次结束 -> 日计划回到 `COMPLETED`”全链路。
