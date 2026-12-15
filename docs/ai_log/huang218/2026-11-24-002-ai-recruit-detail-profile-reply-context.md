# 回复任务上下文收敛与详情评分画像对接

日期：2026-11-24

## 背景

i快招后端已将回复任务 SSE 收敛为 `TASK_CONTEXT`，前端不能继续等待 `REPLY_SCAN_CONTEXT`。同时 AI 搜索任务的详情评分由后端根据任务快照画像 ID 查询招聘当前画像，前端不复制评分条件。

## 前端变更

- 新增 `isReplyTaskContextEvent()`，只匹配 `TASK_CONTEXT` 且 `context.taskKind=REPLY`。
- `AiRecruitClient` 改为使用该匹配启动现有 `aiRecruitReplyTaskRunner`。
- 固定回复文案优先读取任务 `configSnapshot.fixedReplyMessage`，缺省使用“你好，方便发一份简历过来吗？”。
- 删除运行状态对 `REPLY_SCAN_CONTEXT` 的展示兼容。
- 回复执行器继续自行扫描 BOSS 未读会话、发送文案、补做缺失动作并回传结果，不依赖后端逐步指令。

## 验证

- 回复任务、运行时状态、任务上下文和相邻 AI 寻聘工具相关 Node 测试 51 个通过，0 失败。
- `npm run lint` 通过，0 error；`npm run build` 成功生成 SPA，构建过程保留仓库既有的 CSS/chunk 警告。
- 三个仓库 `git diff --check` 通过。

## 未验证

- 真实 BOSS 未读会话、职位切换、求简历、换电话和换微信页面动作仍未长跑验证。
- 搜索任务真实页面闭环由用户后续主导联调；前端侧随联调结果修正。
