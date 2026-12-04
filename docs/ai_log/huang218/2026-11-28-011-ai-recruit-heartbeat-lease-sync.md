# AI 寻聘心跳续租回写同步

日期：2026-11-28

维护者：huang218

需求：[013-ai-recruit-task-lease-write-recovery.md](../../requirements/huang218/013-ai-recruit-task-lease-write-recovery.md)

## 背景

桌面端搜索任务执行约两分钟后被本地守卫判定为 `TASK_LEASE_LOST`，但客户端心跳仍然成功。后端租约有效期为两分钟，每 10 秒心跳会返回新的 `taskLeaseEpoch/leaseExpiresAt`；旧实现只更新 `AiRecruitClient.taskLeaseExpiresAt`，没有同步 `SearchTasks.tasksById[taskId].leaseExpiresAt`。执行守卫继续读取 `/execute` 返回的旧任务时间，因此续租成功仍会错误中断任务。

## 改动

1. 新增 `buildAiRecruitHeartbeatLeasePatch()`，仅在心跳状态为 `ACTIVE` 且能确定当前任务 ID、租约代次和到期时间时生成任务回写 patch。
2. 心跳成功后通过 `SearchTasks/patchTask` 同步当前任务的 `taskLeaseEpoch/leaseExpiresAt`，保证后续执行守卫读取到最新续租结果。
3. 执行守卫只有在客户端 `currentTaskId` 与目标任务明确匹配时才采用客户端租约；任务和客户端都有到期时间时取较新值，避免旧任务对象覆盖心跳续期。
4. `LOST` 状态和 epoch 不一致只对明确匹配的当前任务生效，不能把其他任务的租约借给当前任务。
5. 到期时间解析统一支持 `Date`、毫秒数和 ISO 字符串，修复 ISO 时间经 `Number(now)` 转为 `NaN` 后过期判断被跳过的问题。

## 验证

- `aiRecruitTaskContext.test.js`、`aiRecruitTaskExecutionGuard.test.js` 定向 Node 测试 14/14 通过。
- 全量 `node --test src/util/*.test.js` 171/171 通过。
- 目标 ESLint、根目录 `npm run lint` 和差异检查通过。

## 未验证

- 按用户要求未执行 Web/Electron build。
- 尚未在测试环境完成超过两分钟的真实搜索任务长跑，仍需确认心跳续租后任务不再触发 `TASK_LEASE_LOST`。
