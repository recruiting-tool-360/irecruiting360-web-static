# 2026-12-03 BOSS 分页内联购买权益

## 用户目标

避免在完整职位分页结束后重新进入职位列表并额外等待一次 `/wapi/zpjob/job/data/list`。
期望先监听职位接口再进入职位管理，每页先检查当前列表是否有开放购买职位；有则查看一次职位权益，
没有则继续下一页。购买职位权益只触发一次。

## 依据

- `AGENTS.md`
- `docs/README.md`
- `docs/legacy-docs.md`
- `docs/architecture/huang218/architecture.md`
- `docs/adr/huang218/adr.md`
- `docs/roadmap/huang218/roadmap.md`
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`
- `docs/requirements/huang218/007-boss-job-pagination-rpa.md`
- `docs/requirements/huang218/055-boss-menu-click-navigation.md`
- `docs/requirements/huang218/056-boss-rights-drawer-dismiss.md`
- `docs/boss-job-rights-classification.md`
- `docs/boss-privilege-api-fields.md`
- `docs/automation-protocol.md`

## 实现

1. `collectBossJobs` 增加购买职位页内回调，每页职位响应归一化后先调用
   `resolveBossPurchasedJobTriggerOnPage`。
2. 首次命中 `OPEN + PURCHASED` 职位时记录该职位，并调用当前页购买权益采集；后续页因已命中而跳过。
3. 第一页仍先监听 `/wapi/zpjob/job/data/list`，再通过 `a[ka="menu-manager-job"]` 进入职位管理。
4. 删除购买权益前的 `ensureBossJobListPage`，不再完整分页后强制回第一页或等待第二轮职位接口。
5. `/paid/detail` 响应归一化、抽屉关闭成功后继续当前分页。
6. 购买权益 UI/DOM/点击异常最多在当前页重试两次；路由离开职位列表和接口异常不重试。
7. 购买权益失败时 `collectBossJobs` 返回 `complete=false`，账号权益因职位列表不完整而跳过。
8. 全部职位页完成后直接从当前职位列表触发账号权益。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --check src/util/bossJobActionTarget.test.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js src/util/bossSnapshotCollectionTimeout.test.js`：28/28 通过。
- `node --test src/util/*.test.js`：277/277 通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- `npm run build`：通过，输出 `dist/spa`；存在仓库既有 CSS 压缩和 chunk size warning。
- `git diff --check`：通过。

## 未验证

- 尚未在真实 Electron/BOSS 中确认购买职位跨页命中时只触发一次 `/paid/detail`。
- 尚未确认右侧抽屉关闭后当前分页 DOM 保持稳定，并能继续点击下一页。
- 尚未确认真实账号最后能从当前职位列表正常触发账号权益并完成 `SUCCESS` 快照。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
