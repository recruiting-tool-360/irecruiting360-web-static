# 招聘授权与自动采集

基于需求 003、016、039、059、071，结合 MainLayout、会话心跳、ihrBridge 的本地授权状态和 bossSnapshotCollector 的取消机制。BOSS 登录监听继续运行。两个自动入口共用授权校验，授权失败、弹窗出现或会话失效时撤销本周期。恢复时由渠道同步合并重复触发，已覆盖当日的成功采集清除待刷新标记。手动入口未改。

全量 node --test --test-concurrency=2 src/util/*.test.js 通过 348 项，npm run lint 和 Web 构建通过。构建有既有 console 和 CSS 警告。另用临时脚本运行真实 Vuex 与渠道同步，模拟桌面状态接口、采集器、业务日切换及页面就绪，验证启动等待、过期拦截、收到授权失败时取消、跨天采集中止、授权恢复去重和卸载。未连接真实 QA2 或 BOSS。
