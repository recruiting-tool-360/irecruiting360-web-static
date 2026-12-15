# 2026-11-28 AI 编码日志：调整 BOSS 权益采集顺序

## 需求

完整职位列表采集完成后，先采集单独购买职位权益，再采集账号权益。

## 实现

- `runBossSnapshotCollection` 保持账号和完整职位阶段不变。
- 职位阶段完成后立即筛选开放权益目标，并优先执行 `purchasedJobPrivileges`。
- `paid/detail` 仍只通过第一个开放 `PURCHASED` 职位触发一次，一次保存全部购买职位权益。
- 单独职位权益阶段结束后，从 BOSS 职位列表页头执行账号权益采集，等待 `my/detail`。
- 没有开放 `PURCHASED` 职位时，单职位权益阶段仍标记为 `SKIPPED`，随后正常采集账号权益。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- `node --test src/util/*.test.js`：145/145 通过。
- 根目录 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- `git diff --check`：通过。

真实 BOSS 账号仍需手动采集确认阶段日志顺序和 `paid/detail`、`my/detail` 均正常返回。
