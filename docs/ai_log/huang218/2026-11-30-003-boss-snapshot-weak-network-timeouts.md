# BOSS 权益采集弱网分段超时执行日志

日期：2026-11-30

维护者：huang218

需求：[003-boss-local-snapshot-collection.md](../../requirements/huang218/003-boss-local-snapshot-collection.md)

## 问题

用户弱网环境下再次手动采集 BOSS 权益。日志显示本轮触发时间为 14:16:43，但账号、职位、
账号权益和购买职位权益打印值来自约 10:45 的上一轮快照。本轮账号接口
`/wapi/zpboss/h5/chat/config` 和职位接口 `/wapi/zpjob/job/data/list` 各在 15 秒后超时，
职位列表恢复耗时 16.265 秒，最终 `snapshotStatus=FAILED`。

代码确认三个问题：

1. 原 `DEFAULT_API_TIMEOUT_MS=15000` 从导航前开始计时，整页加载和接口响应共用预算。
2. 打开 BOSS 主签先加载职位列表，账号阶段又立即导航用户中心，存在首次加载导航竞争。
3. 账号失败后仍继续职位阶段，并通过 `store.getters.getBossJobList` 回退上一轮职位继续选择权益目标。

## 实现

- 新增 `resolveBossSnapshotTimeouts`：页面就绪默认 45 秒、接口响应默认 30 秒、整轮默认 180 秒，并校验自定义值的合法范围。
- 新增 `buildBossPageReadyProbeScript` 和 `waitForBossPageReady`：同时检查预期 BOSS 路由、顶层文档 URL、`document.readyState`、`body` 和关键 DOM。
- 页面就绪后使用独立 `waitForBossResponseWithin` 计时；`siteNetwork.waitForResponse` 仍在导航前建立，并可按导航前 `sinceTs` 命中早到响应。
- BOSS 主签直接打开 `/web/chat/user-center`，账号成功后再进入职位列表。
- 新增 `getBossSnapshotStageSkipReason`：账号失败跳过职位；职位失败或不完整跳过购买职位权益和账号权益。
- 权益目标只读取本轮完整 `jobsStage.value.jobs`，删除旧 `BossData.jobList` 回退。
- 页面未就绪使用 `BOSS_PAGE_READY_TIMEOUT`，接口等待超时统一为 `API_TIMEOUT`。
- `collection.complete` 在 `PARTIAL/FAILED` 时使用 `phase=FAILED`；非成功结果明确提示控制台展示值可能来自上一轮成功快照。

## 验证

```bash
node --test \
  src/util/bossSnapshotCollectionTimeout.test.js \
  src/util/bossJobActionTarget.test.js \
  src/util/bossSnapshotNormalizer.test.js
```

结果：37 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 \
  src/util/*.test.js src/util/automation/*.test.js
```

结果：218 个测试通过，0 失败，0 cancelled，0 skipped。

```bash
npx eslint \
  src/util/automation/bossSnapshotCollector.js \
  src/util/bossSnapshotCollectionTimeout.test.js
npm run lint
node --check src/util/automation/bossSnapshotCollector.js
git diff --check -- \
  src/util/automation/bossSnapshotCollector.js \
  src/util/bossSnapshotCollectionTimeout.test.js
```

结果：目标 ESLint、根目录 lint、语法检查和差异检查通过。

## 未验证

- 尚未在用户本次弱网网络环境重启客户端复测真实账号、职位和两类权益的完整采集。
- 尚未验证弱网恢复后 `SUCCESS` 快照能够继续同步 `channel-state`。
- 本次未修改后端接口、数据库或任务协议，按约定未执行 Web/Electron build。
