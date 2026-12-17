
## 2026-12-17 职位翻页遮挡处理

BOSS 权益采集翻页前间隔 150ms 确认页码和按钮位置、尺寸稳定。点击被遮挡后每 500ms 重新定位，最多等待 5 秒。jobs.next_page_occluded 记录页码、遮挡 class 和白名单提示词。

原逻辑遇到遮挡立即切换选择器。已核对点击错误格式与日志双端校验。node --test src/util/bossPaginationRetry.test.js src/util/bossJobActionTarget.test.js src/util/runtimeLog.test.js 通过 31 项，未在真实 BOSS 页面复现。
