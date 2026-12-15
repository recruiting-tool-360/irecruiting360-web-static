# BOSS 回复任务常用语第一条发送日志

日期：2026-12-03

维护者：huang218

需求：[053-boss-reply-common-phrase-send.md](../../requirements/huang218/053-boss-reply-common-phrase-send.md)

## 问题

回复任务原来通过 `#boss-chat-editor-input` 写入固定文案并点击原发送按钮。用户提供真实 BOSS DOM 后确认，页面已经提供“常用语”面板，第一条常用语可通过行内 hover 出现的“发送”按钮直接发送，不需要编辑器输入，也不应再触发原发送按钮。

真实 DOM 事实：

- 常用语入口为 `.conversation-operate .toolbar-box-left .operate-icon-item .toolbar-icon.changyongyu`。
- 面板为同一工具栏项内的 `.phrase-content`，第一条为 `.phrase-content ul > li:first-child`。
- 第一条完整文案在 `title` 属性中。
- 第一行 hover 后才显示 `.phrase-send`；点击它直接发送。

## 实现

- `src/util/aiRecruitReplyTask.js`
  - 新增 `BOSS_REPLY_COMMON_PHRASE_NOT_READY` 并纳入职位级致命错误。
  - 新增常用语 DOM 就绪检查：只要求面板、第一条和文案可见，不要求发送按钮预先可见。
- `src/util/automation/bossReplyScanner.js`
  - 打开常用语面板，读取第一条 `title` 作为本次实际消息。
  - `automation.clickOnTab` 先 hover 第一条，等待 180-360ms，再点击行内 `.phrase-send`。
  - 发送后按第一条实际文本校验 `.item-myself .text-content`，不点击原 `.submit-content .submit`。
  - 点击重试只发生在元素尚未被点击的错误上；鼠标释放后不会再次点击。
  - 已确认消息后的面板关闭是 best-effort 清理，DOM 读取或关闭失败不会把发送结果改成失败。
  - 常用语入口、面板、第一条或文案缺失时不回退编辑器，返回 `BOSS_REPLY_COMMON_PHRASE_NOT_READY` 并停止当前职位。
- `src/util/automation/aiRecruitReplyTaskRunner.js`
  - `REPLY_MESSAGE` 不再选择本地随机池，不再向 `sendBossFixedReply` 传固定文案。
  - 保留原动作类型、动作顺序和固定文案永久幂等键。
- `src/util/aiRecruitReplyTask.test.js`
  - 增加常用语状态、文本规范化、隐藏发送按钮就绪和致命错误测试。

## 验证

```bash
node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js src/util/automation/bossReplyHumanize.test.js
```

结果：38 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js
```

结果：284 个测试通过，0 失败。

```bash
npx eslint \
  src/util/automation/bossReplyScanner.js \
  src/util/automation/aiRecruitReplyTaskRunner.js \
  src/util/aiRecruitReplyTask.js \
  src/util/aiRecruitReplyTask.test.js
npm run lint
npm run build
git diff --check
```

结果：目标 ESLint 0 error；根 lint 0 error，保留仓库既有 1552 个 warning；Web SPA build 成功，保留既有 CSS、browserslist 和大 chunk warning；差异检查通过。

## 未验证

- 尚未重启 Electron 并使用真实 BOSS 会话验证常用语面板展开、第一行 hover、行内发送、消息气泡确认和后续求简历动作。
- 尚未验证不同 BOSS 账号常用语排序、首条缺失、面板动画和弱网 DOM 替换。
- 本地单测和构建不能替代真实 BOSS 页面长跑和风控验证。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。实际发送文本由 BOSS 账号常用语第一条决定，需要账号维护者确认首条内容。
