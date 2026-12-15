# AI 寻聘回复任务蒙层二次防护与会话替代恢复

最后更新：2026-12-02

状态：已实现待部署真机复测

## 背景

2026-12-02 16:35，回复任务显示 BOSS 蒙层后，用户手动切到 BOSS 页签等待操作，客户端再次以
`EXC_BREAKPOINT / SIGTRAP` 闪退。崩溃进程 PID `40786` 启动于 15:21:26，而上一轮页签和
蒙层 z-order 修复文件修改于 15:13:53，因此本次不能继续归因于“旧主进程未重启”。

重新启动客户端后，新的 `clientSessionId/sessionEpoch` 会将崩溃前的旧会话关闭为
`SESSION_SUPERSEDED`。后端随后把回复日计划置为 `STOPPED/SESSION_SUPERSEDED`，但前后端手动
恢复白名单不包含该原因，导致用户无法再次触发回复任务。

## 目标

- 已位于最上层的 `WebContentsView` 不再重复执行 `addChildView`。
- BOSS 蒙层已覆盖当前 active 渠道时，不再把 BOSS 页签重新顶到蒙层上方。
- 用户切回非蒙层渠道时，先恢复目标页签层级，再由蒙层显隐逻辑移除遮罩。
- 回复任务因会话替换终止时，会话本身记录 `SESSION_SUPERSEDED`，任务和日计划记录
  `TASK_LEASE_LOST`。
- 兼容已经写入 `STOPPED/SESSION_SUPERSEDED` 的历史日计划；只有当前客户端会话、账号、
  BOSS 登录态和租约门禁全部通过时才允许手动恢复。
- 不放宽任意 `STOPPED` 原因，不绕过回复任务现有执行窗口和租约校验。

## 非目标

- 不改变回复扫描、附件优先、固定文案、求简历、截图评分、导入和权益停止逻辑。
- 不改变 BOSS 后台执行策略，不自动激活 BOSS 页签。
- 不删除 `WebContentsView` 或注入 BOSS 页面 DOM 来规避站点风控。
- 不新增表、字段、索引、唯一键或数据库迁移。

## 实现

1. `TabManager` 和 `automationOverlay` 通过 `contentView.children` 判断目标 view 是否已是最上层；
   已置顶时只刷新 bounds，不再调用 `addChildView`。
2. 新增蒙层 attached-channel 判断。蒙层已覆盖当前 BOSS 页签时，
   `bringActiveToFront()` 不再把 BOSS 页签加到蒙层之上。
3. `applyOverlayVisibility()` 只在首次显示时 attach；已 attach 时交给带顶部判断的
   `bringOverlayToFront()`，避免导航事件重复调整原生子视图顺序。
4. 后端客户端终止服务保留会话 `close_reason=SESSION_SUPERSEDED`；对 `taskKind=REPLY` 的当前
   任务、渠道和日计划改记 `TASK_LEASE_LOST`，与任务租约丢失语义和历史设计一致。
5. 前后端恢复白名单加入 `SESSION_SUPERSEDED`，仅用于兼容已经落库的旧错误码；实际触发仍要求
   当前会话为 `READY/BUSY`、BOSS 已登录、账号公司一致、自动搜索完成且日计划可恢复。
6. 回复任务因 `TASK_LEASE_LOST` 或招聘授权失效进入终态时，`afterReplyChannelFinished()` 只停止
   当前日计划，不再派发同一任务下的下一职位。

## 验收

- [x] 已在顶层的页签和蒙层不会重复 `addChildView`。
- [x] 蒙层覆盖 BOSS 时不会因页签置顶被压到下层。
- [x] 回复任务被新会话替换后，任务和日计划记录 `TASK_LEASE_LOST`。
- [x] 历史 `STOPPED/SESSION_SUPERSEDED` 可由当前有效会话手动恢复。
- [x] `TASK_LEASE_LOST` 终态不会继续派发下一回复职位。
- [x] 前端回复恢复门禁 24 个 Node 用例通过。
- [x] 后端客户端终止和回复任务 46 个定向用例通过。
- [x] Electron Node typecheck 和两个主进程文件 ESLint 通过。
- [x] Web SPA 和 Electron 完整构建通过。
- [ ] Electron 冷启动和真实回复任务长跑检查。
- [ ] 部署后重新执行“显示蒙层、切换 BOSS、职位/未读扫描”的真实回复任务。
- [ ] 验证崩溃重连后的 `SESSION_SUPERSEDED` 日计划可直接手动恢复。

## 影响模块

- `electron/src/main/TabManager.ts`
- `electron/src/main/automationOverlay.ts`
- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/components/clients/SettingsModal.vue`
- `ihire-solution-service` 客户端任务终止和回复任务恢复白名单

## 数据影响

不新增或修改表、字段、索引、唯一键和迁移。仅调整既有任务和日计划错误码写入及恢复判断。
