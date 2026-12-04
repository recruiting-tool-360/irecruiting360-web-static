# BOSS 回复任务使用常用语第一条发送

最后更新：2026-12-03

状态：已实现待真实 Electron/BOSS 复测

## 背景

回复任务原先通过 `#boss-chat-editor-input` 写入固定文案，再点击原始发送按钮。真实 BOSS 页面已提供“常用语”入口，展开后第一条常用语可通过行内 hover 展示的“发送”按钮直接发送，不需要写入富文本编辑器。

用户提供的真实 DOM 表明：

- 入口为 `.conversation-operate .toolbar-box-left .operate-icon-item .toolbar-icon.changyongyu`。
- 展开面板为同一工具栏项内的 `.phrase-content`。
- 第一条为 `.phrase-content ul > li:first-child`，完整文案在 `title` 属性中。
- 第一行 hover 后显示 `.phrase-send`，点击后直接发送，不触发 `.conversation-editor .submit-content .submit`。

## 目标

- 固定文案动作不再点击编辑器，也不调用 `automation.typeBossReplyMessage`。
- 打开“常用语”面板，读取第一条的实际文案作为本次期望消息。
- 通过同页签 CDP 将真实鼠标移动到第一条，等待 `.phrase-send` 出现后点击发送。
- 点击后按第一条实际文案确认新增的 HR 消息气泡。
- 常用语入口、面板、第一条或文案缺失时失败关闭，不回退到富文本输入。
- 面板或第一条不可用时返回稳定错误码 `BOSS_REPLY_COMMON_PHRASE_NOT_READY`，并停止当前回复职位，避免对后续候选人连续重复失败。

## 非目标

- 不修改附件优先、在线简历浏览、求简历优先、交换动作、评分和导入规则。
- 不修改 BOSS 常用语配置，不自动设置、排序或新增常用语。
- 不选择第二条或按旧随机池匹配常用语。
- 不读取、记录或回传候选人聊天正文。
- 不新增接口、数据库表、字段、索引或迁移。

## 实现

1. `sendBossFixedReply()` 先检测面板是否已展开；未展开时点击稳定 `.changyongyu` 入口。
2. 约 6 秒内轮询 `.phrase-content` 和第一条列表项，要求面板和第一条均真实可见，并从 `title` 读取文案。
3. 若同一文案已存在，返回幂等成功并关闭仍展开的面板。
4. 使用随机等待后调用 `automation.clickOnTab`，以第一条为 `hoverSelector`，目标为 `.phrase-send`；hover 后等待 180-360ms 再点击。
5. 点击目标直接发送，不再点击原 `.submit-content .submit`。
6. 约 5 秒内轮询 `.item-myself .text-content`，规范化文本必须与第一条完整文案一致。
7. 发送成功后若面板仍展开，再次点击“常用语”入口关闭面板；关闭清理失败不回滚已经确认成功的消息发送结果。
8. 既有随机池函数保留为历史兼容代码，但回复任务不再调用；账号内常用语第一条成为当前实际发送文本的唯一来源。

## 验收

- [x] 固定文案动作不再调用 `typeBossReplyMessage`。
- [x] 不再依赖 `#boss-chat-editor-input` 和原发送按钮。
- [x] 常用语入口、面板、第一条、文案和发送按钮均使用稳定 class。
- [x] 发送前使用真实 hover，目标按钮出现后再点击。
- [x] 点击后按第一条实际文案确认消息气泡。
- [x] 常用语缺失返回统一致命错误，不回退输入框。
- [x] 定向 38 个、全量 284 个 Node 测试通过，0 fail。
- [x] 目标 ESLint、根 lint、Web SPA build 和 `git diff --check` 通过。
- [ ] 真实 Electron/BOSS 验证常用语展开、hover 发送、气泡确认和后续求简历动作。

## 风险与回滚

- BOSS 常用语可能尚未配置，或第一条不是业务需要的索要附件简历文案；执行前需由账号维护者确认排序。
- 常用语点击后若只填入输入框而没有直接发送，当前实现会以 `BOSS_REPLY_COMMON_PHRASE_SEND_UNCONFIRMED` 失败，不会私自点击原发送按钮。
- 回滚可恢复旧编辑器混合输入和原发送按钮流程；该开关当前不新增配置项，回滚需要代码发布。
