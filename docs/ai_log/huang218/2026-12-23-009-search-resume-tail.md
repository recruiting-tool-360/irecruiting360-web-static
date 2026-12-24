# 搜索简历末屏容错

## 依据

依据需求 088、用户提供的两组末屏测量、旧专题《12-recommend-boss-cdp-automation》和《plugin-bridge》，维持 Web 调度、桌面输入及截图分工。核对需求 054、064 和首片复用逻辑，保留回复附件独立的 1px 规则。

## 实施

旧路径在末屏判断前抛出滚动错误。剩余最多 10px 且首次下拖停滞时提前复核，更大尾差保留备用滚动。仅允许从头连续覆盖至少 95%、末屏无新增内容且复测容器和尺寸稳定的分片按真实高度拼接。复用现有日志记录 TAIL_STALLED、总高度及已覆盖高度。保留任务停止和清理流程，未修改 IPC 或后端。

## 验证

npm run lint、npm run build 通过。node --test src/util/*.test.js src/util/automation/bossRecommendDetailRecovery.test.js 共 397 项通过。模拟 8412、7378 两种高度下末屏倒退 1px，验证 1400px 页面剩余 70px、71px 的分界、正常补全及停止。未连接真实 BOSS 页面或验证线上上传。容错时末尾最多 5% 的内容可能缺失。
