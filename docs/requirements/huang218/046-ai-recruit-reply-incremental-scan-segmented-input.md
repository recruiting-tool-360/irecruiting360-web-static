# AI 寻聘回复任务逐人增量扫描与固定文案分段输入

最后更新：2026-12-02

状态：历史方案；已由 [047](047-ai-recruit-reply-full-scan-hybrid-input.md) 替代

> 本文记录逐人增量扫描和分段 `Input.insertText` 的历史方案。当前实现已恢复单职位最多 100 人完整扫描、全量只读分类和全局回访优先，并改为 ASCII 键盘事件与中文逐字插入混合的 Humanize 模式，详见 047。

## 背景

回复任务此前先扫描当前职位全部未读候选人，再调用只读分类、全局排序，最后逐人落库处理。虽然已经取消 10 人执行窗口，但一次性扫描 100 人仍会长时间占用虚拟列表，且与“处理一位、落库一位”的目标不完全一致。

固定文案此前在点击 BOSS 编辑器后通过一次 `Input.insertText` 写入整段文本。编辑器选择器和可信输入链保持不变，但一次性整段写入具有明显的程序化特征，需要降低这类输入节奏特征。

## 目标

- 每轮只从 BOSS 当前未读列表中取一位尚未尝试的候选人。
- 单人完成只读分类后，只有可执行候选人才调用一次 `scan-result` 落库。
- `scan-result` 成功后立即处理该候选人，完成附件、动作、截图评分和导入后，再发现下一位。
- 单次任务、单个职位最多尝试 100 位未读候选人，保持 041 的总上限。
- 使用 `data-id` 排除本轮已尝试候选人；缺少 `data-id` 时失败关闭，禁止重复扫描空转。
- 固定文案按 1-3 个字符分段输入，并在输入后校验编辑器文本与目标文案规范化后完全一致。

## 非目标

- 不保留“先看完全部未读再按待回访优先”的全局排序。
- 不新增候选人游标、批次号、恢复表、后端接口或数据库迁移。
- 不改变附件优先、求简历优先、权益弹窗停止、任务租约和 `finish` 协议。
- 不承诺通过调整输入节奏规避 BOSS 风控；只能降低一次性整段输入特征。

## 执行流程

1. 打开 BOSS 消息页并切换到目标职位、未读筛选。
2. 以 `maxCandidates=1` 扫描当前第一个未在 `attemptedDataIds` 中的未读候选人。
3. 只对这一位候选人调用只读 `POST /ai-recruit/task/reply-candidates/classify`。
4. 分类为 `FOLLOW_UP_CLOSED` 时只计数并跳过，不调用 `scan-result`，随后尝试下一位。
5. 可执行候选人单独调用 `scan-result`，以后端返回的 `candidateSource/missingActions/actionState` 为准。
6. 立即执行附件检查、前置动作、附件截图、上传、评分和导入。
7. 当前候选人结束后继续扫描下一位；达到 100 位、无更多未读或发生终态错误时结束当前职位。

由于每位候选人在发现时即处理，本轮顺序严格遵循 BOSS 当前未读列表顺序，不再保证历史待回访候选人优先于新未读候选人。

## 随机间隔

| 操作                    | 区间        |
| ----------------------- | ----------- |
| 打开消息页              | 1000-2500ms |
| 展开职位下拉            | 1000-2500ms |
| 选择/搜索职位           | 1000-2000ms |
| 点击“未读”              | 1000-2000ms |
| 未读扫描                | 500-1100ms  |
| 候选人定位              | 500-1100ms  |
| 点击候选人              | 1000-2500ms |
| 进入下一位候选人        | 1000-3000ms |
| 打开/关闭附件           | 1000-2000ms |
| 输入/发送固定文案       | 1000-2000ms |
| 点击工具栏动作/确认气泡 | 1000-2000ms |

附件截图不再使用独立的回复截图随机区间，改为与搜索长截图一致的 750ms 渲染等待、1200ms 滚动稳定上限和 120ms 轮询间隔。

## 固定文案输入

- 继续使用固定选择器 `#boss-chat-editor-input[contenteditable="true"]`。
- 继续使用可信 `Input.insertText`，不使用剪贴板或合成 `input` 事件。
- 文本拆分粒度为 1-3 个 Unicode 字符。
- 首段前等待 140-320ms；段间等待 24-68ms；中文标点结尾额外等待 110-240ms；输入结束后等待 160-360ms。
- 发送前读取编辑器 `textContent`，移除零宽字符、将不换行空格转普通空格、折叠空白并裁剪后，必须与目标文案一致。
- 校验失败返回 `INPUT_VERIFY_FAILED`，不得继续点击发送。

## 验收

- [x] 主循环每次扫描最多 1 位候选人。
- [x] 每位可执行候选人单独分类、单独调用 `scan-result`、处理完成后再继续。
- [x] `FOLLOW_UP_CLOSED` 不写当前任务候选人表。
- [x] 100 人上限、租约校验、停止校验、权益停止和附件/动作流程保持不变。
- [x] 固定文案分段输入并增加输入后文本校验。
- [x] 附件截图复用搜索截图等待和滚动稳定参数。
- [ ] 真实 BOSS 账号验证逐人扫描、候选人处理后列表重排、100 人边界和分段输入后的发送按钮状态。
- [ ] 真实弱网验证附件 iframe 滚动推进和长图拼接。

## 数据影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。
- 前端仅新增 `replyRun.candidateLimit` 内存状态，用于运行面板展示单次 100 人上限。

## 影响模块

- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/automation/bossReplyScanner.js`
- `src/util/automation/bossReplyHumanize.js`
- `src/util/automation/bossResumeScreenshot.js`
- `src/util/aiRecruitReplyTask.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`
- `electron/src/main/cdpInputDispatcher.ts`
- `electron/src/preload/index.ts`
- `electron/src/preload/index.d.ts`
