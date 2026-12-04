# AI 寻聘任务租约回写与过期任务回收

最后更新：2026-11-28

状态：已实现待联调

## 背景

桌面端手动创建搜索任务后，BOSS 推荐页因 `.vip-mask` 遮挡导致点击失败。前端执行失败后调用 `/search/taskChannel/{taskChannelId}/finish` 时没有携带任务租约，后端拒绝终态回写；同时 `request.js` 将业务失败作为响应返回而不是抛异常，`runTask` 未检查 `success`，造成前端显示任务已中断、后端仍保持 `RUNNING`。

后续复测又确认心跳续租存在状态分裂：后端每 10 秒把任务租约延长到两分钟后，前端只更新 `AiRecruitClient.taskLeaseExpiresAt`，没有同步 `SearchTasks.tasksById[taskId].leaseExpiresAt`。执行守卫继续读取 `/execute` 返回的旧时间，任务运行约两分钟后被误判为 `TASK_LEASE_LOST`。

再次联调确认还有心跳响应乱序竞态：`/execute` 领取新 epoch 后，执行前发出的旧心跳响应可能晚到并返回 `LOST`。旧前端没有校验响应对应的 session/task/epoch，直接把刚领取的新任务停止。测试任务 1768 在 04:37:57 启动、04:38:15 左右领取 epoch 2，但 04:38:23 就按旧心跳结果结束，任务自身的 `leaseExpiresAt=04:40:15` 实际尚未到期。

## 目标

- 前端在 `/execute` 成功后立即保存并续用当前任务租约。
- 心跳续租成功后同步回写当前任务，不能只更新客户端级租约快照。
- 心跳租约响应必须与当前 `clientSessionId/sessionEpoch/currentTaskId/taskLeaseEpoch` 一致；过期响应不得覆盖本地新租约或停止任务。
- 所有 AI 搜索终态写回必须携带对应的 `clientSessionId/sessionEpoch/taskLeaseEpoch`。
- 执行守卫只采用明确匹配当前任务的客户端租约，并在任务和客户端都有到期时间时取较新值。
- 业务失败不得被当作成功更新本地终态。
- 后端回收租约已过期的 AI 搜索任务，解除同日计划当前任务引用，避免永久阻塞队列。
- 保持接口、表结构和历史数据兼容。

## 非目标

- 不修改已有数据库表结构。
- 不批量删除或重写历史任务。
- 不改变 BOSS 风控下的可信点击规则。
- 不把任务失败自动解释为成功或自动重新发起 BOSS 搜索。

## 范围

- `src/store/modules/SearchTasks.js`
- `src/api/searchTaskApi.js`
- `src/store/modules/AiRecruitClient.js`
- `src/util/aiRecruitClientSession.js`
- `src/util/aiRecruitTaskContext.js`
- `src/util/aiRecruitTaskExecutionGuard.js`
- `src/pluginSrc/util/taskResumeBridge.js`
- i快招后端租约、自动调度和任务终态服务。

## 实现方案

1. 新增前端任务写上下文工具，统一从 task/channel 读取客户端会话和租约字段。
2. `/execute` 响应必须经过业务成功校验，并把租约写回 task 与 `AiRecruitClient`。
3. 心跳返回 `taskLeaseState=ACTIVE` 时，必须把最新 `taskLeaseEpoch/leaseExpiresAt` 通过 `SearchTasks/patchTask` 回写当前任务；`LOST` 状态不得生成续租 patch。
4. `/finish` 和其他租约保护写接口复用同一上下文；业务失败时保留本地非终态并记录可诊断错误。
5. 执行守卫只有在客户端 `currentTaskId` 明确等于目标任务时才采用客户端租约；任务与客户端都存在有效到期时间时取较新值，避免旧任务对象覆盖心跳续期。
6. 租约过期判断统一解析 `Date`、毫秒数和 ISO 字符串，避免合法 ISO 时间因 `Number(value)` 得到 `NaN` 而跳过判断；完全缺失租约信息时继续沿用未知租约不误停策略，不能把其他任务的租约借给当前任务。
7. 后端定时扫描已过期的 `RUNNING` AI 搜索任务，使用内部终态服务收敛渠道与根任务，释放租约并清理日计划当前任务。
8. 回收过程必须幂等，重复扫描或并发心跳不得产生第二条终态事件。
9. `clientSessionId/sessionEpoch` 属于当前客户端会话，可以用于停止尚未领取租约的 `WAITING` 任务；`taskLeaseEpoch/leaseExpiresAt` 仍只在客户端当前任务匹配时回填，不能借用其他任务的租约。
10. BOSS 推荐页出现可见 `.vip-mask` 时只等待遮罩消失，不删除 DOM、不穿透点击；首次 CDP 命中报遮罩遮挡时最多等待并重试一次。
11. 发送心跳时保存请求级 session/task/epoch 快照；响应返回后先与当前客户端状态比对。session 已切换时忽略整个响应；task 或 epoch 已变化时只保留通用心跳时间，不应用 `ACTIVE/LOST/NONE` 租约字段，不生成任务 patch，也不执行停止流程。
12. 忽略过期租约响应后立即补发一次当前租约心跳，尽快恢复后端 session 的任务绑定；补发响应仍与当前 epoch 匹配且返回 `LOST` 时，才按真实租约丢失停止任务。

## 验收

- [x] `/execute` 返回租约后，task 和心跳均使用同一 epoch。
- [x] 心跳 `ACTIVE` 续租后，任务级和客户端级 `leaseExpiresAt` 保持同步；`LOST` 不生成续租 patch。
- [x] 执行守卫不会借用其他任务的客户端租约，并按同任务的最新到期时间判断。
- [x] `/execute` 前后乱序到达的旧心跳响应不会覆盖新 epoch，也不会停止新任务；会话切换后的旧心跳响应被整体忽略。
- [x] 忽略过期心跳后立即补发当前租约心跳，只有匹配当前 epoch 的 `LOST` 才进入停止流程。
- [x] 执行失败后的 `/finish` 携带完整租约，业务失败不会被记为成功。
- [x] 租约过期的 `RUNNING` 任务在一个回收周期内进入 `FAILED/TASK_LEASE_LOST`。
- [x] 回收后对应日计划不再引用该任务，同职位可重新创建搜索任务。
- [x] 未领取租约的 `WAITING` 任务可由当前用户会话停止或失败收口，运行时任务仍强制校验租约。
- [x] BOSS 推荐页出现 `vip-mask` 时等待恢复或失败关闭，不执行 DOM 删除和穿透点击。
- [x] 定向 Node 与 Maven 测试通过；未执行 build、测试环境部署和真实 BOSS 完整重启复测。

## 验证记录

- 前端任务上下文和执行守卫 2 个定向 Node 测试文件共 15 个用例通过。
- 前端全量 `node --test src/util/*.test.js` 最终复跑 172 个用例通过，根目录 `npm run lint` 通过；首次全量运行中既有 `bossRecommendMaskGuard` 计时用例偶发一次失败，单独复跑和全量复跑均通过。
- 目标 ESLint 和两个仓库 `git diff --check` 通过。
- 后端租约、渠道终态和控制器 3 个定向测试类共 43 个用例通过。
- 未执行 build；尚未在真实 BOSS 客户端完成“新进程首轮推荐搜索 + 遮罩出现/消失 + 失败终态回写”的完整复测。
