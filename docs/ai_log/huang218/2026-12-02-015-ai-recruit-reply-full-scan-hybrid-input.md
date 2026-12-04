# 2026-12-02 AI 编码日志：回复任务全量分类与混合 Humanize 输入

## 目标

恢复单职位 100 人完整扫描和全局回访优先，同时保持逐人 `scan-result` 落库；把固定文案从分段 `Input.insertText` 改为 ASCII 键盘事件与中文逐字插入混合的 Humanize 模式，并确认产品指定操作间隔。

## 代码变更

- `aiRecruitReplyTaskRunner.js` 先以 `maxCandidates=100` 扫描一次，再对完整集合调用一次只读分类接口。
- 分类结果按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序。
- `FOLLOW_UP_CLOSED` 只累计分类统计和跳过日志，不调用 `scan-result`。
- 可执行候选人逐人调用单元素 `scan-result`，取得后端快照后立即执行附件与动作链路，再等待 `candidate.next` 进入下一位。
- `replyRun.currentCandidateTotal` 改为分类后的可执行候选人数，避免把 100 人误解为已落库待处理人数。
- `cdpInputDispatcher.ts` 新增 ASCII 键位映射、混合输入、随机字符停顿、少量错字修正、规范化校验、清空重试和结构化统计字段。
- preload 同步 `hybridHumanize/retryCount/asciiKeyEventCount/unicodeInsertCount/correctionCount` 返回类型，不暴露任意 selector。
- `bossReplyHumanize.js` 保持产品给定区间；附件截图继续复用搜索长截图节奏。

## 稳定性边界

- 只读分类不是写库接口，100 人不会提前写入 `reply_task_candidate`。
- 运行面板只展示已经成功调用 `scan-result` 的候选人和当前历史已执行候选人。
- 输入校验不一致时不允许发送；清空和重试都限定在固定 BOSS 编辑器内。
- 混合 Humanize 不实现真实中文输入法，只改变 CDP 输入事件类型、逐字符节奏和少量修正行为。

## 验证

- `node --test --test-concurrency=1 src/util/*.test.js`：259 个用例通过，0 fail。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build`：成功，保留既有 CSS、browserslist 和大 chunk warning。
- Electron 目标 ESLint：0 error。
- Electron `npm run typecheck` 和 `npm run build`：成功。
- `git diff --check`：通过。

## 未验证

- 尚未在真实 BOSS 账号验证 100 人完整扫描后的虚拟列表定位和全局回访优先顺序。
- 尚未验证 ASCII 大写、数字、英文标点、中文逐字插入、`Cmd+A/Ctrl+A + Backspace` 清空重试和发送按钮状态。
- 尚不能确认发送后消息气泡、编辑器和 BOSS 页面状态在所有版本一致。
- 不承诺混合输入模式规避 BOSS 风控。
