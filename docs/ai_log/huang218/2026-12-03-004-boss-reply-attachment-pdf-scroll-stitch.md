# BOSS 回复任务附件 PDF 滚动截图拼接日志

日期：2026-12-03

维护者：huang218

需求：[054-boss-reply-attachment-pdf-scroll-stitch.md](../../requirements/huang218/054-boss-reply-attachment-pdf-scroll-stitch.md)

## 问题

回复任务打开 BOSS 附件 PDF 后，页面视觉上发生了滚动，但生成的长图出现重复、错位或异常高度。附件预览与在线简历使用不同 DOM：

- 在线简历是 `new-resume-online-main-ui`，实际滚动容器位于外层 `.resume-detail-wrap`。
- 附件 PDF 是 `bzl-office/pdf-viewer-b` iframe，iframe 内部的实际滚动容器是 `.bzl-office-pdf`。

旧实现会从 iframe 中查找任意可滚动元素，再根据两张截图的像素重叠反推拼接距离。PDF 内存在大量 `overflowY=visible` 的文本层节点，容易选错滚动器；像素比较也可能受缩放、抗锯齿和渲染时序影响，导致拼接比例错误。

## 真实诊断

现场诊断文件：

`/Users/huangjiahao/.codex/attachments/fa0beebf-5084-4fdb-ba7f-cad09d51c323/Pasted text.txt`

关键数据：

- 附件 URL 为 `https://www.zhipin.com/bzl-office/pdf-viewer-b`。
- 可访问的 iframe document 数量为 1。
- 真实滚动容器为 `div.bzl-office-pdf`。
- 一次滚轮事件后，真实 `scrollTop` 从 `0` 变为 `295`。
- iframe 视口尺寸为 `765 x 834`。
- `scrollHeight=2166`，`clientHeight=834`。
- 最大可滚动距离为 `1332`。
- 页面上约 312 个“看似可滚动”的节点，主要是 `overflowY=visible` 的文本层 `span`，不能作为滚动器。

结论：应锁定 `.bzl-office-pdf`，直接按真实 `scrollTop` 增量计算两张截图需要裁掉的像素。只有 iframe document 不可访问时，才保留像素重叠兜底。

## 实现

`src/util/automation/bossResumeScreenshot.js`

- 增加 PDF 专用选择器 `.bzl-office-pdf`。
- `readFrameState()` 优先读取 `.bzl-office-pdf`；选择器不可用时，才回退到可见且 `overflowY` 为 `auto/scroll/overlay` 的元素。
- 状态补充 `innerDocAccessible`、滚动器 class、`scrollTop`、`scrollHeight`、`clientHeight`、PDF 页数和内容就绪标记，便于后续定位同类问题。
- 等待 PDF 布局连续两次保持稳定后再开始截图。
- 每个分片等待渲染稳定，并以两张视觉相等截图作为可拼接帧。
- 滚轮后等待真实 `scrollTop` 连续两次稳定，不再只按固定时间假定滚动完成。
- 长图拼接比例改为 `scrollDelta / iframe viewport height`，像素重叠只用于日志交叉校验。
- 增加底部检测；到达 `scrollHeight - clientHeight` 后停止。
- 截图上限从 30 提高到 80；达到上限仍未到底时抛出 `ATTACHMENT_SCROLL_LIMIT_REACHED`，不返回可能缺失尾页的长图。
- iframe document 不可访问时，保留原有像素重叠回退路径。
- revision 更新为 `2026-12-03-pdf-scroller-stitch-v1`。

在线简历查看和附件 PDF 截图继续使用两条独立流程，不共享错误的滚动器假设。

`src/util/automation/bossRecommendDetailRecovery.test.js`

- 覆盖 PDF 滚动指标、底部判断和真实 `scrollTop` 拼接比例。
- 覆盖无效尺寸和超出视口边界的比例计算。

## 验证

定向测试：

```bash
node --test --test-concurrency=1 src/util/automation/bossRecommendDetailRecovery.test.js
```

结果：9 个测试通过，0 失败。

全量 Node 测试：

```bash
node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js
```

结果：286 个测试通过，0 失败。

代码检查和构建：

```bash
npx eslint src/util/automation/bossResumeScreenshot.js src/util/automation/bossRecommendDetailRecovery.test.js
npm run lint
npm run build
git diff --check
```

结果：目标 ESLint 0 error；根 lint 0 error，保留仓库既有 1557 个 warning；Web SPA build 成功，保留既有 CSS、browserslist 和大 chunk warning；差异检查通过。

## 未验证

- 尚未在真实 Electron 客户端中重新执行 BOSS 回复任务，验证多屏 PDF 的滚动、稳定帧、长图尺寸和尾页完整性。
- 尚未验证长图上传、Harness 评分和评分结果导入的完整链路。
- 尚未覆盖不同 PDF 页数、缩放比例、弱网加载、iframe 跨域和滚动容器 DOM 替换。
- 单测与构建不能替代真实 BOSS 页面、上传服务和评分服务的联调。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
