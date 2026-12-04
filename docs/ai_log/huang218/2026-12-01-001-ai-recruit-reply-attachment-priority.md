# AI 寻聘回复任务附件优先执行日志

日期：2026-12-01

维护者：huang218

需求：[026-ai-recruit-reply-attachment-priority.md](../../requirements/huang218/026-ai-recruit-reply-attachment-priority.md)

## 依据

- 当前代码：`src/util/automation/aiRecruitReplyTaskRunner.js`、`src/util/automation/bossReplyScanner.js`、`src/util/automation/bossResumeScreenshot.js`、`src/util/aiRecruitReplyTask.js`、`src/util/aiRecruitReplyAttachment.js`。
- V2.1 技术方案、接口设计和表设计确认回复任务以附件评分、招聘导入和 `reply_task_candidate` 为结果边界。
- 用户确认最终规则：附件可截图时跳过全部前置动作；动作已经完成或按钮不存在时回传 `SKIPPED`；继续使用 iframe 截图，不下载原始文件，不恢复重启前未完成候选人。

## 改动

- 回复执行器改为先探测附件，再决定执行动作还是直接进入附件截图。
- 附件可用时，`missingActions` 逐项回传 `SKIPPED`，错误码为 `ATTACHMENT_AVAILABLE`，不执行 BOSS 点击。
- 附件不可用时保留固定文案、求简历、换电话和换微信的原动作流程；按钮不存在或动作不可用时返回 `SKIPPED`。
- 新增附件预览打开、iframe 就绪等待、滚动截图、图像重叠检测、长图拼接和预览关闭能力。
- 截图完成后立即关闭附件预览，再上传招聘文件中心、上报附件、轮询评分并按分数线导入。
- 删除原回复附件的原始文件读取和下载路径，附件引用改为截图内容哈希。
- Electron CDP 输入框选择器调整为 `#boss-chat-editor-input[contenteditable='true']`，避免旧输入框选择器失效。

## 验证

```bash
node --check src/util/automation/aiRecruitReplyTaskRunner.js
node --check src/util/automation/bossReplyScanner.js
node --check src/util/automation/bossResumeScreenshot.js
node --check src/util/aiRecruitReplyTask.js
```

结果：全部通过。

```bash
node --test src/util/aiRecruitReplyTask.test.js src/util/aiRecruitReplyAttachment.test.js
```

结果：16 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js
```

结果：230 个测试通过，0 失败、0 取消、0 跳过。

```bash
npm run lint
```

结果：通过，0 error。

```bash
npx eslint src/util/automation/aiRecruitReplyTaskRunner.js \
  src/util/automation/bossReplyScanner.js \
  src/util/automation/bossResumeScreenshot.js \
  src/util/aiRecruitReplyTask.js \
  src/util/aiRecruitReplyTask.test.js
```

结果：0 error。

```bash
npm run typecheck --prefix electron
git diff --check -- <本次修改文件>
```

结果：Electron Node/Web typecheck 通过，差异检查通过。

## 未验证

- 尚未在真实 BOSS 回复页验证未读扫描、附件按钮、附件 iframe、长图滚动和关闭按钮。
- 尚未验证跨页 PDF、不同文件类型、弱网加载、截图超时和已读状态变化。
- 按当前约定未执行 Web/Electron build，也未部署测试环境。
