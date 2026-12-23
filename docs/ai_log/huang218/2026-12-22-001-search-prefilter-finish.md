# 搜索预筛与任务结束

依据：10-frontend-task-sse-integration.md、11-task-channel-execute-and-detail.md、12-recommend-boss-cdp-automation.md 和 boss推荐任务完整流程.md 用于核对结果与完成时序。现行执行器在页面等待预筛和评分 SSE，Vuex 负责上报渠道完成。

调整：队列调度在执行和停止清理都完成后交接。预筛、评分与沟通绑定原任务，停止取消监听。执行被跳过时重新获取执行权，沿用 20 分钟上限。普通成功要求 DONE，保留权益和额度终止协议。

验证：npm run lint、npm run build 通过。并发运行时出现遮罩等待用例超时，单独复跑通过，node --test --test-concurrency=1 src/util/*.test.js 共 347 项全部通过。开发服务首页与页面、调度模块 HTTP 加载通过。

未连接真实 BOSS 或生产服务。待联调预筛等待超过 15 秒、停止后立即重搜、迟到回调和正常完成。保留原有凑批及采集失败处理。
