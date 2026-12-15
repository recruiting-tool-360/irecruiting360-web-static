# BOSS 职位分页 RPA

日期：2026-11-25

## 背景

BOSS 职位列表真实 DOM 已确认位于同源 iframe，底部分页器是 `bzl-pagination`，按钮内容在 open shadow root 中。用户要求第一页之后的职位也必须采集，并明确指出：

- 上一页为 `button[part="prev"]`。
- 下一页为 `button[part="next"]`。
- `pagination__arrow--disabled` 表示禁用。
- 真实账号共 63 个职位，每页 20 个，当前第 1 页。

此前采集器通过猜测滚动容器和滚轮触发第二页，15 秒内没有拿到第二次接口响应，导致职位阶段失败。第一页降级为 `PARTIAL` 后仍未恢复完整账号身份上报。

## 依据

- `AGENTS.md` 的 Web/Electron 边界、BOSS 风控、验证和文档同步要求。
- `docs/README.md`、`docs/legacy-docs.md`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md` 和 `docs/requirements/huang218/007-boss-job-pagination-rpa.md`。
- `docs/plans/huang218/001-ai-recruit-v2.1-frontend-delivery.md` 的 `IHF-07`。
- `docs/automation-protocol.md`、`docs/12-recommend-boss-cdp-automation.md` 的被动网络监听、CDP 真实输入和取消边界。
- 用户提供的 BOSS iframe 完整职位列表 DOM 样本。

## DOM 结论

样本中：

```html
<bzl-pagination page="1" size="default">
  <template shadowrootmode="open">
    <button part="prev" class="pagination__arrow pagination__arrow--disabled" disabled>...</button>
    <button part="next" class="pagination__arrow">...</button>
  </template>
</bzl-pagination>
```

分页总数文本位于 `.page-content .total-num`，样本内容为“共63个职位/每页20个”。因此不再需要滚动探测，直接读取分页按钮和总数即可驱动 RPA。

## 实施

- `electron/src/main/cdpInputDispatcher.ts` 的 `findElement` 增加通用 `>>>` 深度选择器，可穿透同源 iframe 内 `bzl-pagination` 的 open shadow root。
- `bossSnapshotCollector.js` 新增 `buildBossPaginationProbeScript`，递归扫描主 frame 和最多两层同源 iframe。
- 探针仅按 `part` token 查找 `next` 按钮，并识别原生 `disabled`、`pagination__arrow--disabled` 和 `aria-disabled="true"`。
- 探针解析 `page/totalSize/pageSize`、iframe 偏移和可见坐标，给命中按钮写入唯一标记并返回深度选择器。
- `triggerJobListNextPage` 每次点击前建立 `/wapi/zpjob/job/data/list` 响应监听，通过 BOSS `tabId` 的 `clickOnTab` 发送真实鼠标点击。
- 标记因页面重渲染失效时，回退到 `bzl-pagination >>> button[part~="next"]`。
- `collectBossJobs` 修正错误的 `triggerJobListNextPage(tabId, mergedJobs, signal)` 调用，恢复完整翻页循环。
- 页数上限从旧的 100 页调整为 50 页；达到上限仍有数据时保留 `PARTIAL`，不无限采集。
- 删除旧的滚动目标猜测、滚轮模拟和直接修改 DOM `scrollTop` 路径。
- 购买职位权益日志的“无购买职位”原因按完整状态区分为 `no_purchased_jobs` 或 `collected_pages_have_no_purchased_jobs`。

## 数据流

1. 首屏监听并采集 `/wapi/zpjob/job/data/list`。
2. 归一化当前页职位和 `page/totalSize/hasMore`。
3. 合并去重；仅当 `hasMore=true` 且累计职位数小于 `totalSize` 时才读取下一页按钮。
4. 点击后等待下一次自然接口响应。
5. 校验页码严格递增，继续合并。
6. `hasMore=false` 或累计职位数达到 `totalSize` 后停止翻页；最终校验职位数与 `totalSize`，一致返回 `complete=true`。
7. 完整职位集合继续用于购买职位权益入口筛选和控制台完整快照输出。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：8/8 通过，新增 iframe + open shadow root、`totalSize=63/pageSize=20` 和禁用 class 用例。
- `node --test src/util/*.test.js`：128/128 通过。
- `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- 代码和 DOM 夹具验证不能替代真实 Electron 客户端采集；需要手动触发后确认 4 页、63 条职位和最终 `jobsComplete=true`。
- 当前分页点击只覆盖主 frame 和直接同源 iframe；探针支持两层，但用户提供的职位列表只需一层。
- 自动采集仍关闭，不因本次改动恢复登录后自动执行。
- Electron 主进程 `cdpInputDispatcher.ts` 已变化，开发客户端必须重启才能加载新的 `>>>` 定位能力；无需重新 build。

## 补充：第一页已完整时提前结束

用户补充确认：如果第一页就是全部职位，不应再触发分页操作。采集器新增 `shouldContinueBossJobPagination(jobs, totalSize, apiHasMore)`：

- `apiHasMore=false`：立即停止。
- `apiHasMore=true` 且累计职位数已达到 `totalSize`：视为完整并停止，不探测或点击下一页。
- `apiHasMore=true` 且累计职位数仍小于 `totalSize`：继续翻页。
- `totalSize` 缺失：保留接口 `hasMore` 的原语义，避免误判完整。

分页日志同时输出最终 `hasMore` 和原始 `apiHasMore`，便于区分接口值与本地总数兜底结果。

补充验证：`node --test src/util/bossSnapshotNormalizer.test.js src/util/bossJobActionTarget.test.js` 共 18/18 通过；语法检查和定向 ESLint 通过。
