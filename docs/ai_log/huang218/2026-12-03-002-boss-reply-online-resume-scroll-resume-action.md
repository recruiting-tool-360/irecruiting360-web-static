# BOSS 回复任务在线简历滚动与求简历动作修复日志

日期：2026-12-03

维护者：huang218

需求：[052-boss-reply-online-resume-scroll-and-resume-action.md](../../requirements/huang218/052-boss-reply-online-resume-scroll-and-resume-action.md)

## 问题

用户录屏和运行面板显示，回复任务已经发送固定文案，但“求简历”状态仍是“已跳过”，错误为“求简历按钮不存在或已完成”。另外，在线简历弹窗打开后没有可见滚动，用户手动停止任务时希望页面保持当时状态。

真实 DOM 补充后的关键事实：

- 在线简历 iframe 使用完整内容高度，弹窗实际滚动容器是外层 `.resume-detail-wrap`。
- 工具栏按钮由 `.operate-exchange-left > .operate-icon-item > .operate-btn` 渲染。
- “求简历”确认按钮在 `.exchange-tooltip .boss-btn-primary`。

## 根因

1. 旧滚动逻辑把 `automation.mouseWheel()` 返回 `ok=true` 当作滚动成功，没有验证 `scrollTop` 是否变化。
2. 滚轮坐标优先按 iframe 内容区域计算；iframe 高度大于当前视口时，坐标可能落到视口外。
3. 在线简历元素使用遍历下标作为前后状态键，DOM 懒加载后容易错位。
4. 固定文案发送后工具栏会异步刷新，旧动作探测首次看到 `UNAVAILABLE` 就提前跳过。
5. 在线简历 `finally` 在致命停止时仍尝试关闭弹窗，与“停止后页面状态保持不动”的新要求冲突。

## 代码改动

- `src/util/automation/bossReplyScanner.js`
  - 在线简历滚轮命中矩形优先使用 `.resume-detail-wrap`。
  - 主文档和同源 iframe 的滚动目标改用稳定结构路径。
  - 原生滚轮、CDP 滚轮和 DOM 滚动后等待并验证 `scrollTop` 实际变化。
  - 在线简历结果累计整轮是否发生过真实滚动。
  - 工具栏动作支持按调用方传入可用性等待时间；普通动作约 2 秒，固定文案后的求简历 6 秒。
  - 致命停止且在线简历已打开时记录 `STOPPED_PRESERVED`，不关闭页面。
- `src/util/automation/aiRecruitReplyTaskRunner.js`
  - 动作循环识别 `REPLY_MESSAGE -> REQUEST_RESUME`，只对该组合传入 6 秒工具栏刷新等待。
- `src/util/aiRecruitReplyTask.js`
  - 新增固定文案后工具栏可用等待策略。
- `src/util/aiRecruitReplyTask.test.js`
  - 新增等待策略边界断言。
- `docs/requirements/huang218/048-ai-recruit-reply-online-resume-view.md`
  - 同步真实滚动验证和停止保持页面语义。

## 验证

```bash
node --test src/util/aiRecruitReplyTask.test.js src/util/automation/bossReplyHumanize.test.js
```

结果：37 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js
```

结果：283 个测试通过，0 失败。

```bash
npx eslint \
  src/util/automation/bossReplyScanner.js \
  src/util/automation/aiRecruitReplyTaskRunner.js \
  src/util/aiRecruitReplyTask.js \
  src/util/aiRecruitReplyTask.test.js
```

结果：0 error。

```bash
npm run lint
npm run build
git diff --check
```

结果：根 lint 0 error，保留仓库既有 warning；Web SPA build 成功，保留既有 CSS、browserslist 和大 chunk warning；差异检查通过。

## 未验证

- 尚未重启 Electron 并使用真实 BOSS 会话验证 `.resume-detail-wrap` 的可见滚动。
- 尚未确认固定文案发送后“求简历”是否在 6 秒窗口内恢复可点击并完成确认气泡。
- 尚未验证手动停止发生在在线简历打开、滚动和等待阶段时，页面均保持当时状态。
- 本地单测和构建不能替代真实 BOSS 页面长跑与风控验证。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
