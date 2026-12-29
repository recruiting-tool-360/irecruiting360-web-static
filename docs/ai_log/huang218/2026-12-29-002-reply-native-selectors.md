# 回复任务原生选择器

2026-12-29 完成[需求 102](../../requirements/huang218/102-reply-native-selectors.md) 的本地实现和模拟验证。

## 依据

核对 `automation-protocol.md`、`12-recommend-boss-cdp-automation.md`、`boss推荐任务完整流程.md`、`boss标签管理.md` 和 `boss地址资料.md`，保留后台标签与现有点击分发。结合 `plugin-bridge.md`、`electron-handover-plan.md`、`client-launcher-flow.md` 和主进程实现，确认点击接收 CSS 字符串，主文档优先，其次为可读的一级 iframe。复核接口、SSE、任务结果专题和需求 027、037、038、043、048、052、099、101，选择器仅供本地使用，权益不足仍结束当前职位。

## 改动与边界

- 扫描器删除 12 处写入、无消费方的 domMarker 与标记清理。职位及会话使用转义属性，重复入口和按钮按作用域、实时位置收窄，再用 querySelectorAll 核对唯一性和节点身份。等待后重新按动作文案定位确认气泡。
- 权益模块删除剩余 1 处写入，关闭前重新识别文档和弹窗类型。跨文档歧义不点击。共用检测也用于推荐与互动。
- Electron 仅调整点击诊断，避免 selector、查找失败诊断和遮挡文本暴露会话或职位信息。Web 与桌面端应一并更新，旧客户端仍可能打印原生选择器。未改 IPC、点击分发、滚轮方向、接口和任务协议。

## 验证

- Web 工具测试 496 项、自动化目录 26 项、Electron 测试 11 项通过。Web lint、构建和 Electron 类型检查、构建通过。Web 构建仍提示 console、CSS 和浏览器数据警告。
- Electron 目标文件 ESLint 通过。全量 lint 仍有 34 个错误、72 个警告，错误来自未修改的 afterPack、bump-version、patch-dev-app-name、publish-cos、autoUpdater 和 probeServer。
- 隔离 Electron 模拟页面使用虚构数据，替换页签、网络、等待和桥接入口，调用实际 dispatchClick。15 次点击顺序符合预期，覆盖特殊字符转义、未读顺序变更、虚拟行重建、禁用附件和隐藏弹窗、三个工具栏动作及确认、同源 iframe 权益关闭。观察到的主文档 data 属性写入为零。缺失目标的错误与点击日志未出现测试标识。
- 另一轮覆盖先搜索再选职、重复检查已选职位与未读、禁用动作跳过、旧版权益关闭后返回 BOSS_ENTITLEMENT_REQUIRED。未连接真实 BOSS、发送消息、购买权益或部署。
- 运行 npm run dev，按 HTML 请求首页，首页、IndexPage.vue、三个自动化模块和 Vue 依赖均返回 200。首次提前结束服务导致依赖预编译中断，重跑并等待依赖加载后正常退出。已撤回 Quasar 自动生成的无关文件变化。
