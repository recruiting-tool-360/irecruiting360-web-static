# AI 寻聘回复任务求简历优先

最后更新：2026-12-02

状态：已实现待真机联调

## 背景

回复任务当前在附件不可查看时，会按 `REPLY_MESSAGE -> REQUEST_RESUME` 的顺序无条件发送固定文案，再求简历。部分历史会话已经允许直接求简历，此时再发送固定文案会增加无效沟通和权益消耗。

## 目标

- 附件不可查看后，先只读探测“求简历”按钮是否真实可点击。
- 求简历可点击时，固定文案回传 `SKIPPED/REQUEST_RESUME_AVAILABLE`，直接执行求简历。
- 求简历不可点击或页面中不存在时，才先发送固定文案，再尝试求简历。
- 不把加载态或动态 `d-c` 属性当作稳定可操作判断。
- 保持附件可用时跳过所有前置动作的现有逻辑不变。

## 非目标

- 不改变附件截图、上传、评分和导入协议。
- 不改变换电话、换微信的后端开关和动作顺序。
- 不新增接口、表、字段、索引或迁移。

## 实现

1. `bossReplyScanner.js` 新增 `inspectBossReplyToolbarAction()`，只执行 DOM 探测，不点击按钮。
2. 通过 `.operate-exchange-left > .operate-icon-item` 和 `.operate-btn` 文本定位“求简历”，只读判断可见性及 disabled/aria-disabled。
3. `aiRecruitReplyTask.js` 新增不可查看附件的动作计划：求简历 `AVAILABLE` 时移除 `REPLY_MESSAGE` 并生成跳过记录。
4. 回复执行器在执行动作前探测 `REQUEST_RESUME`；探测失败非致命时回退原动作顺序，权益等致命错误仍终止当前职位。
5. 求简历 `UNAVAILABLE/MISSING` 时动作计划保持 `REPLY_MESSAGE -> REQUEST_RESUME`。

> 2026-12-02 后续调整：附件不可查看后先执行在线简历浏览，再进入本文的求简历优先判断。见 [048](048-ai-recruit-reply-online-resume-view.md)。

## 验收

- [x] 求简历可点击时不发送固定文案，直接执行求简历。
- [x] 求简历不可点击时仍先发送固定文案，再求简历。
- [x] 附件可用时继续跳过所有前置动作。
- [x] 单元测试覆盖两种动作计划。
- [x] `aiRecruitReplyTask` 定向 27 个、全量 258 个 Node 测试通过。
- [x] 目标 ESLint、语法检查、根 lint、Web SPA 构建和差异检查通过。
- [ ] 真实 BOSS 历史会话中验证求简历按钮可点击分支。
- [ ] 真实 BOSS 首次会话中验证求简历按钮禁用或不存在分支。

## 数据影响

不新增或修改表、字段、索引、唯一键和数据库迁移。

- 2026-12-14：回复任务支持原位重截和连续部分附件打分。[实现记录](../../ai_log/huang218/2026-12-14-005-reply-partial-attachment.md)
