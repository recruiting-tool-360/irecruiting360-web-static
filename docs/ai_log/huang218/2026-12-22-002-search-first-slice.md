# 推荐简历首屏复用与延迟位移

依据：12-recommend-boss-cdp-automation.md 和 boss推荐任务完整流程.md 说明桌面输入与推荐流程。以 Web 截图实现及滚动诊断为准，保留原生输入边界和最终恢复。

实现：仅复用非空、从顶部开始且布局一致的首屏，接入既有 80px 重叠和缺片校验。下滚验证后直接处理下一片。顶部有缺口仍回顶修正。拖动及滚轮回退后限时读取真实位置，连续稳定且方向和正文位移匹配才通过。

验证：模拟桌面桥接、计时器和画布，验证两片拼接覆盖 0–1400px、5px 顶部缺口重截、iframe 跳过滚轮后迟到的 28.8px 位移，以及无位移、反向、正文静止时拒绝。node --test --test-concurrency=1 src/util/*.test.js src/util/automation/bossRecommendDetailRecovery.test.js 共 365 项通过。npm run lint、npm run build 成功，开发服务首页、IndexPage 和截图模块均返回 HTTP 200。未连接客户设备或真实 BOSS。
