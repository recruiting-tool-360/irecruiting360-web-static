# 2026-12-02 AI 编码日志：回复任务禁用附件按钮识别

## 任务

用户反馈回复任务打开第一位候选人后，页面没有聊天和求简历操作，日志返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`。需要判断是无附件后没有继续动作，还是附件 DOM 探测失败。

## 依据

- 用户截图显示候选人“卫欢欢”右侧已加载会话，在线简历可用，“附件简历”按钮为禁用态。
- 日志显示 `candidate.select phase=READY` 后立即出现附件状态检查失败，候选人以 `ATTACHMENT_INSPECT_FAILED` 跳过。
- 既有 DOM 样本表明附件可用时位于 `.resume-file-content`，不可用时位于 `.resume-btn-content`。
- `026-ai-recruit-reply-attachment-priority.md` 和 `038-ai-recruit-reply-dom-race-hardening.md` 要求：可用附件直接截图评分；明确禁用才执行固定文案和缺失动作；加载态不能误判。

## 根因

`bossReplyScanner` 的附件脚本只查询 `.resume-file-content .resume-btn-file`。实际禁用按钮是 `.resume-btn-content .resume-btn-file.disabled`，因此脚本持续得到 `buttonCount=0`，状态停留 `LOADING`，40 次轮询后抛出 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`。执行器把该错误当作当前候选人不可执行并 `continue`，所以没有发送固定文案和求简历。

## 改动

- `aiRecruitReplyTask.js` 新增附件壳层和附件按钮公共选择器，同时覆盖可用态与禁用态。
- `bossReplyScanner` 使用公共选择器查询附件控件，并补充原生 `disabled` 属性判断。
- 禁用态现在返回可继续执行的 `DISABLED`，不会跳过动作分支；真正的加载态仍会等待并超时失败关闭。
- `aiRecruitReplyTask.test.js` 增加两套 DOM 选择器和禁用态动作分支回归测试。
- 新增需求 043，并同步 README、架构、路线图、变更日志、AI 日志和前端实施账本。

## 验证

```text
node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js
```

- 25 个定向用例通过。

```text
node --test --test-concurrency=1 src/util/*.test.js
```

- 256 个用例通过，0 fail。

```text
node --check src/util/aiRecruitReplyTask.js
node --check src/util/automation/bossReplyScanner.js
npx eslint src/util/aiRecruitReplyTask.js src/util/aiRecruitReplyTask.test.js src/util/automation/bossReplyScanner.js
npm run build
cd electron && npm run typecheck
```

- 语法检查、目标 ESLint、Web SPA 构建和 Electron typecheck 通过。
- Web build 保留仓库既有 CSS、browserslist 和大 chunk warning。

## 遗留

- 尚未部署到测试环境，在真实 BOSS 页面复测禁用附件候选人是否继续发送固定文案和求简历。
- 本次不修改接口、后端、数据库或任务协议。
