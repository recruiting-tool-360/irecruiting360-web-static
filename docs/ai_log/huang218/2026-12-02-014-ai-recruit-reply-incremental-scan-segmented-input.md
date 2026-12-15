# AI 寻聘回复任务逐人增量扫描与分段输入

日期：2026-12-02

## 目标

- 回复任务不再一次性扫描全量未读，改为发现一位、分类一位、落库一位、处理一位。
- 按产品给定区间调整回复操作随机等待。
- 附件截图间隔与搜索长截图对齐。
- 固定文案改为分段输入并在发送前校验编辑器文本。

## 实现

### 逐人扫描

- `aiRecruitReplyTaskRunner` 删除全量扫描、全量分类和全局排序后的批量候选数组。
- 循环中每次调用 `scanBossUnreadConversations({ maxCandidates: 1, excludedDataIds })`。
- `bossReplyScanner` 在页面脚本中排除本轮已尝试的 `data-id`。
- 候选人缺少 `data-id` 时返回 `BOSS_REPLY_CANDIDATE_ID_MISSING`，避免同一候选人被无限重复扫描。
- 单人分类累计统计新增 `accumulateReplyCandidateClassificationSummary()`。
- `FOLLOW_UP_CLOSED` 只累计并跳过；可执行候选人才调用单人 `scan-result` 并立即处理。
- 运行面板新增 `candidateLimit`，扫描过程中展示“第 X 人（单次最多 100 人）”。

### 操作间隔

- `bossReplyHumanize.js` 更新为产品给定范围。
- 保留未读扫描 500-1100ms 和候选人定位 500-1100ms。
- 主循环在第二位候选人开始前等待 `candidate.next` 1000-3000ms。

### 附件截图

- 回复附件截图移除 `screenshot.reset/scroll/slice` 独立随机区间。
- 使用与搜索长截图相同的 750ms 截图渲染等待、1200ms 滚动稳定上限和 120ms 轮询间隔。
- iframe 状态读取新增内部 `scrollTop/scrollHeight/clientHeight`，滚动后确认位置推进再截图。

### 固定文案输入

- `dispatchBossReplyText()` 仍只操作固定 BOSS 编辑器和可信 `Input.insertText`。
- 按 1-3 个 Unicode 字符分段，首段前、段间、中文标点后和输入结束均加入随机停顿。
- 输入完成后重新查找编辑器并规范化 `textContent`；不一致返回 `INPUT_VERIFY_FAILED`，不会继续点击发送。
- 返回结果新增 `typedBySegments` 和 `chunkCount`。

## 语义取舍

逐人发现后已经立即处理当前候选人，因此无法再先获得完整未读集合并执行 `FOLLOW_UP_RESPONSE > NEW_UNREAD` 全局排序。本轮按 BOSS 当前未读顺序处理；`FOLLOW_UP_CLOSED` 仍由分类接口识别并跳过。100 人上限、后续轮次继续处理、附件和动作规则不变。

## 验证

- `node --check`：回复执行器、扫描器和附件截图通过。
- Electron `npm run typecheck:node` 通过。
- Electron 完整 `npm run build` 通过。
- Electron 目标 ESLint：`cdpInputDispatcher.ts`、`preload/index.ts`、`preload/index.d.ts` 通过。
- Web 目标 ESLint：回复任务、扫描器、截图、humanize、store 和运行面板通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：259 个用例通过，0 fail。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。

## 未验证

- 尚未在真实 BOSS 页面验证逐人重扫时虚拟列表回顶、已处理候选人消失和 100 人边界。
- 尚未验证分段输入后编辑器格式、光标位置和发送按钮状态。
- 尚未验证附件 iframe 多分片滚动与搜索任务截图表现完全一致。
- 不能保证调整输入节奏后 BOSS 风控行为一定变化。

## 数据与接口

不新增或修改表、字段、索引、唯一键、后端接口和迁移。
