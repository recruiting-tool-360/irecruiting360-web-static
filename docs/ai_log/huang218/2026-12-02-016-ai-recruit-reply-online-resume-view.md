# 2026-12-02 AI 编码日志：回复任务查看在线简历

## 目标

在回复任务附件不可用时增加在线简历浏览：打开候选人当前在线简历、向下滚动模拟查看、停留 4-8 秒后关闭，再继续现有求简历优先和固定文案兜底。附件可用时仍只走附件截图评分链路。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`。
- 回复任务 026、028、038、040、043、045、047 需求。
- `aiRecruitReplyTaskRunner.js`、`bossReplyScanner.js`、`bossReplyHumanize.js`、`aiRecruitReplyTask.js` 当前实现。
- 用户提供的浏览器插件在线简历流程和 BOSS DOM 样本。

## 代码变更

- `aiRecruitReplyTask.js`
  - 新增在线简历按钮/弹窗状态归一化。
  - 新增 4-8 秒停留时间范围和安全随机取值。
- `bossReplyScanner.js`
  - 使用 `.conversation-main .resume-btn-online` 定位在线简历按钮，不使用动态 `d-c`。
  - 使用 `.resume-recommend.resume-common-wrap`、`.resume-detail`、`.resume-box`、`.new-resume-online-main-ui` 和可见 iframe 判断弹窗就绪。
  - 新增在线简历正常关闭标记与关闭确认；致命停止时保持页面当前状态。
  - 优先通过 `automation.mouseWheel` 发送 Chromium 原生滚轮，并以实际 `scrollTop` 位移确认；无位移时回退到 CDP 和 DOM 滚动。
  - 在线简历打开、停留和关闭均加入随机等待；停留期间分片校验租约。
  - 按钮缺失/禁用、加载超时、跨域 iframe 或滚动失败按非致命结果返回；任务停止、租约丢失、职位变化和权益不足继续抛出致命错误。
- `aiRecruitReplyTaskRunner.js`
  - 附件 `DISABLED` 后先调用 `viewBossOnlineResume()`，再探测 `REQUEST_RESUME`。
  - 新增在线简历运行日志，不写后端动作状态。
- `bossReplyHumanize.js`
  - 新增 `onlineResume.open [1000,2000]`、`onlineResume.dwell [4000,8000]`、`onlineResume.close [1000,2000]`。

## 稳定性边界

- 在线简历不解析正文、不上传、不参与 Harness 评分，不改变附件评分和导入协议。
- 在线简历普通失败不会跳过候选人，也不会阻止后续求简历或固定文案。
- 在线简历查看只存在当前执行上下文，客户端重启后不恢复。
- 100 人扫描、全局回访优先、逐人 `scan-result`、附件截图、权益弹窗停止和用户停止语义不变。
- 普通查看结束或非致命失败时关闭弹窗；用户停止、租约丢失等致命停止不执行关闭清理。

## 验证

- 回复任务、在线简历状态和 Humanize 区间定向测试：33 个用例通过，0 fail。
- 全量 `node --test --test-concurrency=1 src/util/*.test.js`：261 个用例通过，0 fail。
- 回复相关目标 ESLint：0 error。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build`：成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- Electron `npm run typecheck`：通过。
- Electron `npm run build`：通过。
- `git diff --check`：通过。

## 未验证

- 尚未使用真实 BOSS 会话验证在线简历按钮、弹窗加载态、内容容器和关闭动画。
- 尚未确认真实页面中原生滚轮、CDP 和 DOM 回退能否稳定推动外层 `.resume-detail-wrap`。
- 尚未确认查看在线简历是否消耗 BOSS 查看权益，以及关闭后求简历按钮的可用性是否变化。
- 单测和构建不能替代真实账号长跑验证，不承诺规避 BOSS 风控。

## 2026-12-03 后续修复

- 用户补充 DOM 表明 iframe 使用完整内容高度，实际滚动容器为外层 `.resume-detail-wrap`。
- 滚轮命中坐标已改为外层滚动视口；原生、CDP 和 DOM 三条路径都必须验证 `scrollTop` 变化。
- 固定文案发送后，“求简历”增加独立工具栏刷新等待；用户手动停止时保持在线简历弹窗现状。
- 详细记录见 [2026-12-03-002](2026-12-03-002-boss-reply-online-resume-scroll-resume-action.md)。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
