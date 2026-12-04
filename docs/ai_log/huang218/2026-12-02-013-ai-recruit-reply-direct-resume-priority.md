# 回复任务求简历优先

日期：2026-12-02

## 问题

附件不可查看时，回复任务无条件先发送固定文案，再执行求简历。历史会话中“求简历”按钮已经可以点击时，这次固定文案属于无效沟通。

## 修改

- `src/util/automation/bossReplyScanner.js`
  - 新增 `inspectBossReplyToolbarAction()`，只读探测工具栏动作状态。
  - 复用工具栏结构、“求简历”文本以及 disabled/aria-disabled 判断，不依赖动态 `d-c`。
- `src/util/aiRecruitReplyTask.js`
  - 新增不可查看附件动作计划和固定文案跳过结果。
  - 求简历可用时动作顺序变为仅 `REQUEST_RESUME`。
  - 求简历不可用时保持 `REPLY_MESSAGE -> REQUEST_RESUME`。
- `src/util/automation/aiRecruitReplyTaskRunner.js`
  - 附件不可查看后先探测求简历状态。
  - 可点击时以 `SKIPPED/REQUEST_RESUME_AVAILABLE` 回传固定文案并直接求简历。
  - 不可点击、缺失或非致命探测失败时回退原文案兜底。

## 验证

- `src/util/aiRecruitReplyTask.test.js` 定向 27 个用例通过。
- `src/util/*.test.js` 全量 258 个用例通过，0 fail。
- 目标 ESLint 通过。
- 根目录 `npm run lint` 0 error，保留仓库既有 warning。
- `bossReplyScanner.js` 和 `aiRecruitReplyTaskRunner.js` 语法检查通过。
- Web SPA `npm run build` 成功，产物生成到 `dist/spa`；保留仓库既有 CSS 压缩、CSS 语法和大 chunk warning。
- `git diff --check` 通过。

## 未覆盖

- 尚未在真实 BOSS 历史会话中验证求简历按钮可点击分支。
- 尚未在真实 BOSS 首次会话中验证求简历按钮禁用或不存在分支。

## 数据影响

不修改接口、数据库表、字段、索引或迁移。
