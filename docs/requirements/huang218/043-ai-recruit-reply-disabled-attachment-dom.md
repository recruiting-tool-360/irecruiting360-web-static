# AI 寻聘回复任务禁用附件按钮识别

最后更新：2026-12-02

状态：已实现待真机复测

## 背景

回复任务处理 taskId `1784` 的第一位候选人时，页面已经打开候选人会话，截图中的“附件简历”按钮为真实渲染的禁用态，候选人在线简历可见且聊天工具栏正常。任务日志却返回：

```text
BOSS_REPLY_ATTACHMENT_STATE_NOT_READY
BOSS 候选人附件按钮状态未就绪
reason=ATTACHMENT_INSPECT_FAILED
```

候选人在附件检查失败后被直接标记为 `SKIPPED`，没有继续执行固定文案、求简历等缺失动作。

根因是 BOSS 对附件控件使用了两套 DOM：

- 附件可用：`.resume-file-content` 下渲染 `.resume-btn-file`。
- 附件不可用：`.resume-btn-content` 下渲染 `.resume-btn-file.disabled`。

原探测脚本只查询 `.resume-file-content .resume-btn-file`。禁用态下 `buttonCount=0`，状态判断持续返回 `LOADING`，最终超时并被当作页面未就绪跳过。

## 目标

- 同时识别 BOSS 附件可用态和禁用态的真实 DOM。
- 禁用态明确返回 `DISABLED`，继续执行后端返回的固定文案和缺失动作。
- 可用态继续返回 `AVAILABLE`，直接进入附件截图、评分和导入，不发送前置动作。
- 同时识别 `disabled` class、原生 `disabled` 属性和 `aria-disabled=true`。
- 不依赖动态 `d-c` 属性。

## 非目标

- 不修改后端接口、候选人状态、动作顺序或附件评分协议。
- 不改变附件优先规则、30 天待回访、权益弹窗停止或任务租约校验。
- 不新增表、字段、索引或数据库迁移。
- 不把真正的加载态当作禁用态继续发送动作。

## 实现

1. 公共附件选择器同时覆盖 `.resume-file-content` 与 `.resume-btn-content`。
2. 附件探测脚本查询两种壳层下的 `.resume-btn-file`，并过滤不可见节点。
3. 可用按钮仍设置稳定临时标记，供后续预览点击使用。
4. 禁用按钮检查 class、原生属性和 ARIA 状态，返回 `found=false/state=DISABLED`。
5. `shouldSkipReplyActionsForAttachment` 只在 `AVAILABLE` 时跳过动作；`DISABLED` 进入固定文案与求简历分支。
6. 只有两种壳层和按钮都未出现时才继续按加载态轮询并最终超时。

## 验收

- [x] `.resume-btn-content .resume-btn-file.disabled` 被识别为 `DISABLED`。
- [x] `.resume-file-content .resume-btn-file` 被识别为 `AVAILABLE`。
- [x] `DISABLED` 不会跳过固定文案和求简历。
- [x] 原生 `disabled` 属性与 `aria-disabled=true` 都按禁用处理。
- [x] 附件探测定向用例 25 个通过。
- [x] 全量 `src/util/*.test.js` 256 个用例通过。
- [x] 目标 ESLint、语法检查、Web build、Electron typecheck 和差异检查通过。
- [ ] 部署后在真实 BOSS 页面复测禁用附件候选人继续发送固定文案和求简历。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/bossReplyScanner.js`

## 回滚

回滚选择器常量和禁用属性判断即可恢复旧行为，不涉及接口、数据或数据库迁移。
