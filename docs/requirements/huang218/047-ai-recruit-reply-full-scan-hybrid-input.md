# AI 寻聘回复任务全量分类与混合 Humanize 输入

最后更新：2026-12-02

状态：已实现待真实 BOSS 联调

## 背景

046 将回复任务改为每次重新扫描一名未读候选人。该方案降低了单次内存集合大小，但每处理一人都需要重新从 BOSS 虚拟列表顶部查找，面对大量未读时会重复滚动和重扫，也无法在任务开始时执行全局回访优先排序。

固定文案原先使用 1-3 个字符分段的 `Input.insertText`。它能避开一次性整段插入，但所有字符仍走同一条非键盘插入路径。本轮需要在保持固定编辑器、可信输入和严格校验的前提下，改为 ASCII 键盘事件与中文逐字插入混合的 Humanize 模式。

## 目标

- 单次回复任务、单个 BOSS 职位最多扫描 100 名未读候选人。
- 任务开始先完整扫描当前职位最多 100 人，并一次性调用只读 `reply-candidates/classify`。
- 按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序。
- `FOLLOW_UP_CLOSED` 只计数和跳过，不调用 `scan-result`，不提前写入当前任务候选人表。
- 可执行候选人仍按全局排序逐人处理；只有轮到当前候选人时才以单元素 `candidates` 调用 `scan-result` 落库。
- 当前候选人完成附件检查、前置动作、截图、评分和导入后，才处理下一位候选人。
- 保留附件优先、求简历优先、权益弹窗停止、租约校验和用户停止语义。
- 将回复操作间隔调整为产品给定区间，附件截图继续复用搜索长截图节奏。
- 固定文案采用混合 Humanize：可打印 ASCII 使用 CDP 键盘事件，中文和其他非 ASCII 字符逐字使用 `Input.insertText`。
- 输入后校验编辑器规范化文本；首次不一致时清空并最多重输一次，第二次仍不一致则返回 `INPUT_VERIFY_FAILED`，禁止发送。

## 非目标

- 不把 100 名候选人提前写入 `reply_task_candidate`。
- 不恢复 10 人执行窗口、批次号、候选人游标或恢复表。
- 不新增或修改表、字段、索引、唯一键、后端接口和数据库迁移。
- 不实现真实中文拼音输入法，也不承诺规避 BOSS 风控或账号限制。
- 不改变 BOSS 后台页签策略；回复任务不自动激活 BOSS 页签。

## 执行流程

1. 打开 BOSS 消息页，切换目标职位和“未读”筛选。
2. 一次扫描当前职位最多 100 名未读候选人，使用完整 `data-id` 去重。
3. 对完整扫描结果仅调用一次 `POST /ai-recruit/task/reply-candidates/classify`，该阶段只读。
4. 合并分类结果并按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局排序。
5. `FOLLOW_UP_CLOSED` 只累计分类统计，不落库、不打开会话。
6. 遍历可执行候选人，每人开始前校验任务租约和用户停止状态。
7. 仅把当前候选人提交 `scan-result`，以后端返回的 `candidateSource/missingActions/actionState` 为最终执行依据。
8. 立即执行附件检查和动作计划；有附件直接截图评分，无附件时先浏览在线简历 4-8 秒并关闭，再探测求简历，决定是否发送固定文案。
9. 当前候选人完成后等待 `candidate.next` 随机区间，再处理下一位。
10. 扫描为空、可执行候选人耗尽或发生终态错误时结束当前回复职位。

## 固定文案输入

- 固定选择器仍为 `#boss-chat-editor-input[contenteditable="true"]`，选择器由 Electron 主进程固定，渲染端不能传入任意 selector。
- ASCII 字母、数字、空格和英文标点使用 `Input.dispatchKeyEvent` 的 `rawKeyDown -> char -> keyUp`。
- 中文和中文标点等非 ASCII 字符逐字符使用 `Input.insertText`。
- 字符间等待 28-86ms，中文标点后额外等待 110-240ms；输入开始前等待 140-320ms，结束后等待 160-360ms。
- 少量 ASCII 输入会进行一次错字和退格修正，单次输入最多修正 2 次，用于降低完全等间隔键序特征。
- 输入完成后规范化 `textContent`，移除零宽字符、转换不换行空格、折叠空白并裁剪，再与目标文案做全量比对。
- 首次校验失败时使用平台对应的全选快捷键和 Backspace 清空，最多重输一次；清空失败返回 `INPUT_CLEAR_FAILED`，最终校验失败返回 `INPUT_VERIFY_FAILED`，两种情况都不得点击发送。

## 操作间隔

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

附件截图继续使用搜索长截图的 750ms 渲染等待、1200ms 滚动稳定上限和 120ms 轮询间隔。DOM 就绪轮询继续使用固定短间隔，不把随机停顿叠加到每次轮询。

## 一致性

- 只读分类请求最多包含 100 名候选人，不写候选人表。
- `scan-result` 成功返回的当前候选人才进入运行面板候选列表。
- 扫描结束后才进入未读列表的新候选人留到下一轮，不混入当前内存集合。
- 分类后后端判定变为 `FOLLOW_UP_CLOSED` 时，以 `scan-result` 响应为准，不继续附件或动作。
- 用户停止、租约丢失、BOSS 权益不足或致命页面错误发生后，不得继续对后续候选人调用 `scan-result`。

## 验收

- [x] 完整扫描上限统一为 100 人。
- [x] 扫描结果一次调用只读分类接口，并按回访响应、新未读、回访关闭稳定排序。
- [x] 只在当前候选人开始处理时调用单元素 `scan-result`。
- [x] `FOLLOW_UP_CLOSED` 不进入当前任务候选人表。
- [x] 附件优先、求简历优先、截图评分、导入和停止语义保持不变。
- [x] 附件不可用时先浏览在线简历，浏览失败不阻断后续求简历和固定文案兜底。
- [x] 固定文案切换为 ASCII 键盘事件与中文逐字插入的混合模式。
- [x] 输入失败最多清空重试一次，失败时禁止发送。
- [x] Web 全量 259 个 Node 测试通过，根 lint 0 error，Web build 成功。
- [x] Electron 目标 ESLint 0 error，完整 typecheck/build 成功。
- [ ] 真实 BOSS 账号验证 100 人扫描、全局回访优先和虚拟列表定位。
- [ ] 真实 BOSS 编辑器验证大小写、数字、英文标点、中文逐字插入、清空重试和发送按钮状态。
- [ ] 真实弱网验证附件 iframe 多分片截图与操作间隔。

## 数据与接口影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。
- 不新增后端接口；继续使用现有 `reply-candidates/classify` 和 `reply-candidates/scan-result` 契约。
- `replyRun.currentCandidateTotal` 表示分类后的可执行候选人数，不是整批落库人数。

## 影响模块

- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/automation/bossReplyScanner.js`
- `src/util/automation/bossReplyHumanize.js`
- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `electron/src/main/cdpInputDispatcher.ts`
- `electron/src/preload/index.ts`
- `electron/src/preload/index.d.ts`
