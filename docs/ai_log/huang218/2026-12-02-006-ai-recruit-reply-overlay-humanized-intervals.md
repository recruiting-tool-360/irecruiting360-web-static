# 2026-12-02 AI 编码日志：回复任务蒙层与随机操作间隔

## 任务

排查回复任务执行时没有蒙层、操作过快的问题，并在不激活 BOSS 页签的前提下为真实 BOSS 操作增加蒙层、随机等待和停止校验。

## 结论

- 原回复任务没有调用 `showOverlay/hideOverlay`，因此切到 BOSS 页签也不存在回复任务专用蒙层。
- 原操作链只有固定短 `sleep`，没有统一随机区间。
- 本次修复不是只在外层调度增加延时，而是在 `bossReplyScanner.js` 和 `bossResumeScreenshot.js` 的真实操作边界增加随机等待。

## 改动

- 新增 `src/util/automation/bossReplyHumanize.js` 和测试，统一维护回复操作随机区间。
- `aiRecruitReplyTaskRunner.js` 在真实 BOSS 操作前显示只覆盖 BOSS 的“AI 寻聘进行中”蒙层，并在统一 `finally` 中关闭。
- 开场等待、未读扫描、候选人 reveal/open/next、附件 open/close、回复 input/send、工具栏 trigger/confirm、截图 reset/scroll/slice 均接入随机等待。
- 等待前后校验回复任务租约；用户停止或招聘授权失效后，等待结束也不会继续操作。
- 扫描器真实操作只等待一次，DOM 就绪轮询仍使用固定短间隔，避免随机等待叠加。
- BOSS 继续 `background: true`，不自动激活页签。

## 诊断

- 蒙层：`[任务流程] [AI寻聘回复任务] step=overlay phase=SHOWN|HIDDEN|FAILED|HIDE_FAILED`
- 随机等待：`[任务流程] [AI寻聘回复任务] step=humanize phase=WAIT operation=<operation> waitMs=<ms>`
- Electron 主进程另有 `[automationOverlay] wanted=...` 日志，可确认蒙层已请求以及当前 active channel。

## 验证

```text
node --test --test-concurrency=1 <回复相关定向测试>
node --test --test-concurrency=1 src/util/*.test.js
npm run lint -- --no-fix
npm run build
cd electron && npm run typecheck
git diff --check
```

- 回复相关定向测试 32 个用例通过。
- 全量 Node 测试 254 个用例通过。
- 根 lint 0 error，保留 1550 个既有 warning。
- Web build 成功，保留既有 CSS、browserslist 和大 chunk warning。
- Electron typecheck 和差异检查通过。

## 未验证

- 尚未部署到 Electron 后切到 BOSS 页签确认蒙层实际可见。
- 尚未在真实回复任务中按 `humanize` 日志核对每类操作的实际等待区间和停止响应。
- 尚未统计附件截图候选与仅发送固定文案候选的单人耗时。
