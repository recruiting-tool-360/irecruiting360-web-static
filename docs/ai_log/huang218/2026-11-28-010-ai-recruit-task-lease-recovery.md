# AI 寻聘任务租约回写恢复与 BOSS 推荐遮罩防护

日期：2026-11-28

维护者：huang218

需求：[013-ai-recruit-task-lease-write-recovery.md](../../requirements/huang218/013-ai-recruit-task-lease-write-recovery.md)

## 背景

桌面端手动创建 AI 搜索任务后，BOSS 推荐页点击被 `div.vip-mask` 遮挡，CDP 返回 `ELEMENT_OCCLUDED`。前端虽然进入失败分支，但后续 `/finish` 没有携带 `/execute` 刚下发的任务租约，后端拒绝终态回写；同时 Axios 包装层会把 `success=fail` 作为普通响应返回，旧执行器未校验业务 envelope，造成本地显示任务失败而后端仍停留 `RUNNING`。残留任务随后阻塞同职位任务，其中后继任务即使本地识别为 `DUPLICATE_TASK`，也可能因未领取租约而无法停止。

## 改动

1. `/execute` 成功后立即把 `clientSessionId/sessionEpoch/taskLeaseEpoch/leaseExpiresAt` 合并到任务和 `AiRecruitClient`，后续结果、终态和心跳复用同一租约。
2. `/results`、`/finish` 等写接口统一调用业务成功校验；失败 envelope 抛稳定错误，不再被本地误记为终态。
3. 任务上下文拆分客户端会话与任务租约：`clientSessionId/sessionEpoch` 来自当前客户端会话，`taskLeaseEpoch/leaseExpiresAt` 只在 `currentTaskId` 匹配时借用。
4. 后端允许当前用户会话以 `FAILED/STOPPED` 停止无租约 `WAITING` 任务；渠道终态更新必须同时满足父任务仍为 `WAITING` 且渠道仍为 `WAITING`，防止与刚启动的执行并发覆盖。
5. `RUNNING/RESTING` 终态回写继续强制校验完整租约；租约过期的运行任务由后端调度前回收为 `FAILED/TASK_LEASE_LOST`，释放客户端当前任务和日计划当前任务引用。
6. BOSS 推荐页新增 `.vip-mask` 可见性守卫，覆盖职位下拉、筛选项和推荐点击。遮罩存在时只等待自然消失，超时返回 `BOSS_PAGE_OCCLUDED`；首次 CDP 命中被该遮罩覆盖时最多等待并重试一次，不删除 DOM、不穿透点击。

## 验证

- `bossRecommendMaskGuard.test.js`、`aiRecruitTaskContext.test.js`、`aiRecruitApiError.test.js` 共 13 个 Node 测试通过。
- 任务上下文、`SearchTasks`、`taskResumeBridge`、`IndexPage` 和 BOSS 推荐自动化目标文件 ESLint 通过。
- 后端 `AiRecruitTaskLeaseServiceTest`、`SearchTaskChannelFinishServiceImplTest`、`SearchTaskControllerTest` 共 43 个用例通过，0 失败；后端 reactor 编译通过。
- 两个仓库 `git diff --check` 通过。

## 未验证

- 按用户要求未执行 Web/Electron build。
- 尚未在真实 BOSS 客户端执行完整重启和首轮复测，需要覆盖推荐页遮罩出现/消失、失败终态回写、重复 `WAITING` 任务停止、后端队列释放和同职位重新创建任务。
- 尚未部署测试环境，也未对历史残留 `RUNNING` 任务执行真实数据库回收演练。
