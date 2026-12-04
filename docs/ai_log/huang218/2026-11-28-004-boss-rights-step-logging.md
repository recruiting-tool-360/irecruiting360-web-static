# 2026-11-28 AI 编码日志：BOSS 权益采集分步日志

## 需求

BOSS 权益采集需要为每个关键步骤输出统一日志，便于测试环境定位账号、职位、单独职位权益或账号权益具体失败阶段。

## 实现

- 新增 `logBossCollectionStep` 和 `runBossCollectionStep`。
- 日志格式统一为 `[BOSS采集] step=<step> phase=<START|SUCCESS|FAILED|SKIP|REUSE|CANCELED>`。
- 顶层阶段由 `runStage` 输出开始、成功、失败和取消日志。
- 子步骤覆盖触发预检查、蒙层、BOSS 页签、账号、职位分页、权益目标、单独职位权益、账号权益、快照提交、页签恢复和蒙层关闭。
- 失败日志保留稳定错误码、错误消息和步骤耗时；现有诊断日志继续保留。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- `node --test src/util/*.test.js`：145/145 通过。
- 根目录 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- `git diff --check`：通过。

真实 BOSS 账号仍需手动采集一次，确认控制台可按 `[BOSS采集] step=` 连续还原阶段顺序。
