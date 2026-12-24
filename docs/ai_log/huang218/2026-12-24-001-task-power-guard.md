# 任务后台执行保护

## 依据

需求 059、090、092 和既有休眠处理、automation-protocol.md、plugin-bridge.md。保留后台标签隔离、帧订阅、已有超时与取消机制。按最后确认的 1、2、4、5 实施。

## 实现

Vuex 的本地搜索或回复执行状态需要与 ACTIVE 租约对应。只将是否执行传给主进程，检查主页、主框架和来源。重复同步不重复申请。结束、挂起、退出、导航、渲染进程异常或连续 90 秒无运行信号时释放并恢复原节流值。此计时不依赖服务端心跳是否成功，不更改续租逻辑。

每份搜索简历首屏订阅后主动重绘，后续切片仅重试时重绘。用 power.guard 对照 heartbeat.health 的定时偏差、在途请求、上次健康心跳距今时间和令牌读取耗时，结合 screenshot.frame 判断问题发生阶段。窗口可见性无法证明是否被其他窗口遮挡。

## 验证

Web lint 和构建完成，构建有既有警告。src/util/*.test.js 与 bossRecommendDetailRecovery.test.js 共 408 项通过。Electron 构建含类型检查通过，tests/*.test.mjs 共 11 项通过。改动的 Electron 文件 lint 0 错误、16 警告，全量 lint 的 34 个错误位于未改动的 build、scripts、autoUpdater.ts 和 probeServer.ts。未做 Windows 实机、省电模式或服务端联调。
