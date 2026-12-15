# BOSS 回复任务附件 PDF 滚动截图拼接

最后更新：2026-12-03

状态：已实现待真实 Electron/BOSS 复测

## 背景

回复任务打开附件简历后，页面视觉上发生了滚动，但长截图出现重复、错位、缺失分片或
`ATTACHMENT_SCROLL_NOT_ADVANCING`。真实 DOM 和运行诊断确认附件不是在线简历，而是
`iframe.attachment-iframe` 内的 `/bzl-office/pdf-viewer-b`：

- 实际滚动容器为 `html > body > #app > .pdf-viewer > .bzl-office-pdf-container > .bzl-office-pdf`。
- 当前样本视口为 `765x834`，`scrollHeight=2166`，`clientHeight=834`，最大滚动距离为 `1332px`。
- 一次真实滚轮把 `.bzl-office-pdf.scrollTop` 从 `0` 推到 `295`。
- iframe 内虽然有 312 个高度略有溢出的 textLayer `span`，但滚轮事件只会改变 `.bzl-office-pdf`。

旧实现按“垂直滚动范围最大的元素”选择容器，并完全依赖截图像素猜测拼接距离。该策略对 PDF
viewer 不可靠，也无法识别 PDF 真实底部。

## 目标

- 优先锁定 BOSS PDF viewer 的 `.bzl-office-pdf` 滚动容器。
- 使用滚动前后真实 `scrollTop` 差值计算拼接比例。
- 将截图视口高度作为比例分母，避免像素匹配猜测造成重复、缺页和错位。
- 截图前等待 PDF 布局和连续画面帧稳定，避免抓到滚动前的旧帧。
- 识别 PDF 已滚到底部，并在达到分片上限时明确失败，不静默返回截断长图。
- iframe 文档不可访问时保留像素重叠回退，不扩大 BOSS 接口或原始附件下载范围。

## 非目标

- 不下载、读取或解析 BOSS 原始附件文件。
- 不修改在线简历 4-8 秒浏览逻辑、求简历、常用语、评分和导入流程。
- 不新增接口、数据库表、字段、索引、唯一键或迁移。
- 不通过删除 DOM、修改 BOSS viewer 状态或绕过蒙层获取截图。

## 实现

1. `readFrameState()` 优先使用 `.bzl-office-pdf`，仅在不存在时回退到可见且 `overflowY` 为
   `auto/scroll/overlay` 的滚动容器，过滤 textLayer 小 `span`。
2. 返回文档可访问性、滚动容器 class、`scrollTop/scrollHeight/clientHeight`、PDF 页面数和内容就绪状态。
3. 打开附件后等待 iframe、PDF 页面和滚动尺寸连续稳定，再截取首屏。
4. 滚轮后等待 `scrollTop` 连续两次不变，取得稳定滚动终点。
5. `resolveBossReplyAttachmentScrollMetrics()` 统一计算最大滚动距离、剩余距离、顶部和底部状态。
6. `resolveBossReplyAttachmentStitchRatio()` 以 `scrollDelta / iframe视口高度` 作为拼接比例。
7. 每屏截图先等待固定渲染时间，再要求两次截图一致；内容仍未更新时返回稳定失败。
8. 像素重叠只用于诊断校验；与真实滚动比例偏差较大时记录 warning，但以真实 `scrollTop` 为准。
9. 每次滚动后判断是否到达底部；循环上限为 80 屏，未到底部时返回 `ATTACHMENT_SCROLL_LIMIT_REACHED`。
10. iframe 文档不可访问时，继续使用原有像素重叠匹配并等待画面相同后结束。

## 验收

- [x] `.bzl-office-pdf` 被作为首选滚动器，不再从 textLayer 小元素中猜测。
- [x] 诊断样本 `0 -> 295`、视口 `834` 被换算为真实拼接比例 `295 / 834`。
- [x] `scrollHeight=2166`、`clientHeight=834` 的最大滚动距离按 `1332` 计算并识别底部。
- [x] 滚动后截图先等待稳定，不直接使用固定等待后的首个旧帧。
- [x] 真实滚动成功但截图内容不变时返回 `ATTACHMENT_SCROLL_NOT_ADVANCING`。
- [x] 达到 80 屏仍未到底部时返回 `ATTACHMENT_SCROLL_LIMIT_REACHED`。
- [x] iframe 文档不可访问时保留像素匹配回退。
- [x] 定向 9 个、全量 286 个 Node 测试通过，0 fail。
- [x] 目标 ESLint、根 lint、Web SPA build 和 `git diff --check` 通过。
- [ ] 在真实 Electron/BOSS 中验证多屏 PDF 长图无重复、无缺页，并完成上传、评分和导入。

## 风险与回滚

- `.bzl-office-pdf` 是当前 BOSS PDF viewer 的稳定业务 class；如果 BOSS 改版，代码会回退到通用滚动容器，但需要重新采集 DOM。
- PDF 页面懒加载可能持续改变 `scrollHeight`；实现以每次滚动前后的最新尺寸为准，并在布局稳定阶段等待尺寸连续一致。
- 真实滚动增量大于一个 iframe 视口时无法保证截图重叠，当前明确返回 `ATTACHMENT_SCROLL_OVERLAP_MISSING`。
- 回滚只需恢复旧的通用滚动器选择、固定等待和像素比例拼接，不涉及接口、数据或发布顺序。

## 2026-12-08 完整覆盖验收（替代原像素回退策略）

上传前必须验证可读取的正文滚动容器、首片顶部和稳定的底部。每片按实际文档坐标记录新增区间，使用在线简历的连续区间拼接函数。单屏附件也需验证正文完整可见。跨域不可测、分片未推进、位置漂移、布局变化及达到分片上限均停止本次上传和评分。日志记录成功片数、滚动位置、覆盖高度和结束原因。

### 2026-12-10 附件滚动输入调整

回顶和逐片下滚均优先拖动 PDF 正文滚动条，拖动未推进时以实际位置计算剩余滚轮距离。页面探测只读滚动位置；单屏附件无需滚动。清理阶段直接关闭附件。验收覆盖非顶部打开、滚轮回退、滚动不足、分片有缺口，以及完整到达底部后上传。

附件末片在布局稳定、连续覆盖且距离滚动底部与剩余正文均不超过 1 CSS px 时，按实际覆盖高度拼接。搜索首片正向偏差不超过 10px 时重新定位、重截一次，仍缺失则失败。搜索达到分片上限或尾部不可达也停止上传。

附件拖动和滚轮前后按输入位置采样命中层、标签类型及正文 scrollTop，随回复任务标识导出。

### 2026-12-15 末页诊断
布局比较失败时保存变化字段和前后值。测试客户端在末页首截或原位重截判空时分别保存实际裁剪图，复现时用任务、渠道和时间对应本地日志。诊断失败不影响截图和拼接。
