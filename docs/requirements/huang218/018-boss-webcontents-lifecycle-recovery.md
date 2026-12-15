# BOSS WebContents 生命周期恢复

最后更新：2026-12-02

状态：已实现；2026-12-02 16:35 的第三次同类崩溃由 042 继续收口

## 背景

开启 AI 寻聘任务后，本地 Electron 偶发直接闪退。两份崩溃报告都指向主线程
`EXC_BREAKPOINT / SIGTRAP`，栈顶为 `v8::Value::BooleanValue`，版本和 image offset 一致。
运行日志同时出现 BOSS 页面导航到 `/web/user`、`siteNetworkCapture` 收到 `target closed`，
但 `TabManager` 仍保留旧 `bossTabId`，且 `tab.view.webContents` 已经变成 `undefined`。

后续任务、登录监视或布局回调继续对失效 `WebContentsView` 调用
`isDestroyed/loadURL/setBounds/setVisible/addChildView/removeChildView`，普通 JS 防御无法
覆盖 Electron 宿主层断言。因此业务任务只是触发条件，根因是主进程页签生命周期没有统一收口。

## 目标

- 所有 `WebContentsView.webContents` 访问先经过安全 getter，不再直接解引用。
- WebContents 为空、已销毁或 renderer 退出时，幂等移除失效 tab 及 active、BOSS 单例、
  background-render 和锁定引用。
- 失效 tab 的后续布局、导航、点击、截图和自动化调用返回既有稳定错误，不继续进入 Electron 原生层。
- BOSS 登录监视在需要时按需重建新的单例 tab。
- 避免旧 WebContents 的延迟 `destroyed` 事件误删重建后的活 tab。

## 非目标

- 不修改 BOSS 页面自动化选择器、权益采集顺序或搜索任务业务规则。
- 不改变 BOSS 单例、背景主签、任务锁定和按需重建的产品行为。
- 不修改后端接口、数据库表、字段、索引或迁移。
- 不通过删除页面遮罩、忽略风控或关闭安全校验规避站点问题。

## 实现方案

1. `TabManager` 增加 raw/usable WebContents getter；缺失或已销毁时统一进入失效流程。
2. tab 失效时只处理当前 Map 中同一个对象，清理 `tabs/order/activeId/homeTabId/bossTabId/bgRenderId`。
3. 布局、激活、导航、前后退、reload、URL 加载、查询、锁定和窗口打开回调全部先校验可用性。
4. 失效 WebContents 不再调用 `removeChildView/setBounds/setVisible`，避免 Chromium 已释放 native view 后再次断言。
5. 监听 `destroyed` 时延迟到下一轮事件循环，并确认当前 tab 仍不可用后才清理；监听 `render-process-gone` 时立即失效。
6. 增加主进程内 `onTabInvalidated` 事件。自动化 runner 收到当前 tab 失效后中止脚本，并返回可处理的 `TAB_NOT_FOUND`。
7. automation overlay 使用同样的安全 getter；失效 overlay 不再访问原生属性，下次展示时重建。
8. BOSS 登录监视仍通过原轮询调用 `ensureBossSingletonTab()`，新单例使用正常 WebContents 重建。

## 2026-12-02 二次回归：z-order 重排不再断开原生 view

用户手动触发回复任务后，BOSS tab 已显示蒙层但尚未开始候选人操作，客户端发生闪退。
最新报告 `Electron-2026-12-02-150630.ips` 与 2026-11-27、2026-11-28 两份历史报告同为
Electron 38 主线程 `EXC_BREAKPOINT / SIGTRAP`，栈顶同为 `v8::Value::BooleanValue` 和
`v8::Exception::TypeError`。后端在 15:04:38 已处理当前任务 `FINISH`，原生崩溃发生在
15:04:40.794，说明问题不在回复任务业务接口本身。

继续排查发现页签和蒙层为了提升 z-order，仍有 `removeChildView + addChildView` 组合。
当 BOSS 页面导航、Chromium 重建原生视图与 JS 侧 `attached` 记录短暂不一致时，先断开
原生父子关系会触发 Electron 宿主层断言。修复如下：

1. `TabManager.bringActiveToFront()` 和 `focusHomeTab()` 对已挂载 view 直接重复
   `addChildView`，利用 Electron 的已存在子视图重排语义完成置顶。
2. `automationOverlay.bringOverlayToFront()` 使用同样方式置顶，不再先移除蒙层。
3. 蒙层隐藏只执行 `removeChildView`，不再额外先设置零尺寸。
4. 主窗口已销毁时，页签置顶逻辑直接返回。

新增验证：

- [x] `npm run typecheck:node` 和 Electron 完整 `npm run build` 通过。
- [x] `TabManager.ts`、`automationOverlay.ts` 定向 ESLint 通过。
- [x] `git diff --check` 通过。
- [x] 代码搜索确认主进程热路径不再存在 `removeChildView + addChildView` 相邻组合。
- [x] 开发客户端冷启动、BOSS 主签加载和后台登录监视持续运行，未产生新的 Electron 崩溃报告。
- [ ] 使用同一账号重新执行“回复任务显示蒙层并进入候选人操作”的完整链路。
- [ ] 在 macOS/Windows 安装包验证页签和蒙层多次置顶、切页及导航组合。

## 2026-12-02 第三次回归：重复 addChildView 也必须被抑制

`Electron-2026-12-02-163619.ips` 仍是同一主线程原生死锁/断言栈，但崩溃进程启动于
15:21:26，晚于本页上一轮修复文件时间 15:13:53。由此确认仅移除 `removeChildView + addChildView`
组合仍不足；`addChildView` 对已存在子视图会执行 reorder，导航、用户切到 BOSS 和蒙层恢复并发时，
重复 reorder 仍可能进入原生断言。

后续规则已收敛到 042：先读取 `contentView.children`，已是最上层时不再调用 `addChildView`；
蒙层实际覆盖 BOSS 时，页签置顶逻辑不得把 BOSS 重新放到蒙层上方。会话替换导致的恢复问题也由
042 一并处理。

## 验收

- [x] Electron Node TypeScript 类型检查通过。
- [x] 三个目标主进程文件 ESLint 无 error。
- [x] 本地 Electron 冷启动创建 `tab-1`，主进程正常进入 BOSS 登录监视。
- [x] 主动终止 BOSS renderer 后，日志输出 `tab invalidated ... render-process-gone:killed`，应用未闪退。
- [x] 下一轮登录监视轮询自动重建 `tab-2` 并重新挂载 network capture。
- [x] 代码搜索确认 `TabManager` 热路径不再直接解引用 `tab.view.webContents`。
- [ ] 使用真实 BOSS 账号重新复现“开启搜索任务后页面被站点关闭”的完整任务场景。
- [ ] 验证任务失败后用户再次点击搜索能够使用新 BOSS tab 正常执行。

## 风险与回滚

- 失效 native view 不再主动 `removeChildView`，依赖 Electron/Chromium 在 WebContents 销毁时自行释放；
  这是避免原生断言的保守选择，需在 macOS/Windows 安装包分别确认没有残留遮挡。
- 旧 BOSS tab 被清理后，正在使用旧 Playwright Page 的 remote-debug 脚本会以 `TAB_NOT_FOUND` 结束；
  后续任务必须重新获取 tabId，不能复用失效 Page。
- 已挂载 native view 的 z-order 调整必须重复 `addChildView`，禁止为了重新挂载而先执行
  `removeChildView`；只有真正隐藏或关闭时才允许移除子视图。
- 回滚只需恢复 `TabManager`、automation runner 和 overlay 生命周期改动，不涉及数据或接口迁移。
