# AI 寻聘自动化蒙层任务级生命周期

最后更新：2026-12-02

状态：已实现待全链路复测

## 背景

回复任务手动触发后会先显示 BOSS 蒙层，再等待随机间隔并导航 BOSS 消息页。如果用户在任务开始后的等待窗口内提前切到 BOSS，页签激活、蒙层首次挂载和 BOSS 整页导航会同时发生。现有实现会在多个导航事件中再次调整 `WebContentsView` 的 z-order，导致 Electron 38 主线程在原生视图树操作期间触发 `EXC_BREAKPOINT / SIGTRAP`。

崩溃报告中的故障线程和 image offset 与历史原生崩溃一致，且崩溃进程加载的是最新构建，因此不是回复任务 DOM、后端接口或旧主进程代码问题。

## 目标

- 一次自动化任务只建立一个蒙层生命周期，避免导航和切页反复调整原生子视图。
- 蒙层内容加载完成后再允许 RPA 继续，防止空白蒙层或未就绪视图参与导航。
- 用户可以在任务开始后的等待期提前切到 BOSS；切换只改变蒙层 bounds 和可见性。
- BOSS 页面在蒙层下方导航时不调用 `addChildView`、`removeChildView` 或重复置顶。
- 搜索、回复和 BOSS 权益采集继续复用同一蒙层，依靠任务串行约束确保单 owner。
- `hideOverlay` 支持可选 owner 校验，迟到的旧任务清理不能关闭新任务蒙层。

## 非目标

- 不支持多个自动化任务并发使用蒙层。
- 不改变 BOSS 后台执行策略，不自动激活 BOSS 页签。
- 不改变回复任务的扫描、分类、附件、动作、评分、导入或停止协议。
- 不修改招聘后端、表结构、字段、索引或数据库迁移。
- 不使用 BOSS 页面 DOM 注入或删除站点元素规避风控。

## 实现方案

1. `automationOverlay` 使用 `IDLE/PREPARING/VISIBLE/CLOSING` 任务级状态机。
2. `showOverlay` 复用或创建唯一 `WebContentsView`，等待本地 data URL 加载完成后返回 `ready=true`。
3. 蒙层在任务开始时挂载一次；当前 active 通道不匹配时仅设为零尺寸并隐藏。
4. `setActiveChannel`、窗口 resize 和后续导航只更新 bounds/visible，不改变 `contentView.children`。
5. `hideOverlay` 在任务结束时移除一次；旧 owner 的迟到清理直接忽略。
6. `TabManager` 删除 BOSS 导航事件中的蒙层恢复调用，页签激活不再重新挂载或置顶蒙层。
7. BOSS 蒙层开始前确保 BOSS 主签已存在，避免任务运行中首次创建主签改变原生视图顺序。
8. 回复任务把 `taskId/taskChannelId/taskLeaseEpoch` 组合成 owner，并将 owner 传给隐藏请求。

## 验收

- [ ] 回复任务开始后立即切到 BOSS，蒙层稳定显示且客户端不闪退。
- [x] BOSS 从职位管理页导航到 `/web/chat/index` 期间不再由导航事件调整原生子视图。
- [x] 原生定向冒烟中用户切回 i快招时蒙层隐藏，再切到 BOSS 时直接恢复，未重复挂载。
- [ ] 搜索任务继续显示 BOSS 蒙层，门户页不被遮挡。
- [ ] 权益采集继续复用蒙层，不出现多 owner 覆盖。
- [x] 回复任务失败、用户停止和授权失效都会在 `finally` 中按 owner 移除蒙层。
- [x] Electron typecheck、目标 ESLint、Web SPA build 和 Electron build 通过。

## 影响模块

- `electron/src/main/automationOverlay.ts`
- `electron/src/main/TabManager.ts`
- `electron/src/main/index.ts`
- `electron/src/preload/index.ts`
- `electron/src/preload/index.d.ts`
- `src/util/automation/aiRecruitReplyTaskRunner.js`

## 数据库

不新增或修改表、字段、索引、唯一键和迁移。

## 验证记录

- 使用最新 Electron build 启动客户端，在 `showOverlay` 尚未 ready 时直接激活 BOSS。
- 蒙层完成加载后只出现一次 `action=attach`；随后连续 4 次导航到 `/web/chat/index` 并往返主页/BOSS，未出现导航触发的 `action=reorder`。
- 任务结束时只出现一次 `action=detach`，进程正常退出。
- 验证前后 `~/Library/Logs/DiagnosticReports` 未新增 `Electron-*.ips`。
- 该冒烟直接验证原生蒙层、页签激活和 BOSS 导航竞态，不替代真实回复任务全链路复测。
