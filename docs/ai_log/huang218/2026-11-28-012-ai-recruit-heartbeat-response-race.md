# AI 寻聘心跳响应乱序竞态修复

日期：2026-11-28

维护者：huang218

需求：[013-ai-recruit-task-lease-write-recovery.md](../../requirements/huang218/013-ai-recruit-task-lease-write-recovery.md)

## 现象

新任务进入队列并开始执行后很快被 `FAILED/INTERRUPTED` 收口，`errorMessage=任务租约已失效，当前职位任务停止`，但 `/finish` 携带的 `leaseExpiresAt=2026-11-28T04:40:15.361141352` 尚未到期。

## 排查

1. 测试环境 `search_task=1768` 在 `04:37:57` 进入 RUNNING，`/execute` 返回 epoch 2 和 `04:40:15` 到期时间。
2. 对应 RECOMMEND/BOSS 渠道在 `04:38:23` 已按 `INTERRUPTED` 结束，仅比领取新租约晚约 8 秒，不是两分钟租约自然过期。
3. 旧心跳请求可能已在 `/execute` 前发出，携带上一 epoch 或空任务。`/execute` 将本地和后端租约推进到 epoch 2 后，旧心跳响应才返回 `LOST`/`NONE`。
4. 旧实现不校验响应属于哪次请求，直接覆盖 `AiRecruitClient.taskLeaseState/currentTaskLeaseEpoch`，并对当前任务执行 `stopForChat`，导致新租约被旧响应误停。

## 改动

1. 新增心跳 session 响应校验：请求与当前 `clientSessionId/sessionEpoch` 不一致时忽略整个响应，避免旧会话覆盖新会话。
2. 新增心跳租约响应校验：请求与当前 `currentTaskId/taskLeaseEpoch` 不一致时，只更新通用心跳时间，不应用 `ACTIVE/LOST/NONE`，不更新任务租约，也不触发停止。
3. 忽略过期租约响应后立即补发一次当前租约心跳，尽快恢复后端 session 的当前任务绑定。
4. 只有响应与当前 session/task/epoch 完全匹配且返回 `LOST` 时，才进入停止任务流程。
5. 增加纯函数单元测试，覆盖旧 epoch 晚到、session 已切换、当前 epoch 匹配三类场景。

## 验证

- `aiRecruitTaskContext.test.js` 与 `aiRecruitTaskExecutionGuard.test.js` 定向 Node 测试 15/15 通过。
- 全量 `src/util/*.test.js` 最终复跑 172/172 通过；首次运行中既有 `bossRecommendMaskGuard` 计时用例偶发一次失败，单独复跑和全量复跑均通过。
- 目标 ESLint、根目录 `npm run lint` 和差异检查通过。

## 未验证

- 按用户要求未执行 Web/Electron build。
- 尚未在测试环境重新创建真实任务确认客户端控制台出现“忽略过期任务租约心跳响应，补发当前租约心跳”后任务可以持续执行。
