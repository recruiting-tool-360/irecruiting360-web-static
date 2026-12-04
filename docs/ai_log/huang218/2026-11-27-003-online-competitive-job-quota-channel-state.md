# 在线竞招职位额度 `channel-state` 漏传修复

日期：2026-11-27

## 背景

用户反馈 BOSS 账号内有 3 个在线竞招职位，但招聘侧 AI 寻聘页面显示 `0/0`。用户提供的客户端采集结果中，账号权益已包含：

```json
{
  "onlineCompetitiveJobs": {
    "used": 3,
    "total": 3,
    "remaining": 0,
    "countType": 7
  }
}
```

## 根因

1. BOSS 快照归一化已正确把 `countType=7` 写入 `accountPrivileges.onlineCompetitiveJobs`。
2. `buildAiRecruitChannelStatePayload()` 只把查看权益映射到 `accountPrivileges.viewQuota`，没有写入招聘后端读取的 `accountPrivileges.onlineCompetitiveJobQuota`。
3. 招聘后端从 `channelExt.boss.accountPrivileges.onlineCompetitiveJobQuota` 读取 `usedCount/totalCount/remainingCount`，缺失时按 `0/0` 返回投影。
4. 因此问题在客户端渠道状态上报映射，不在 BOSS 采集、账号权益解析或招聘页面展示。

## 实施

- 在 `src/util/aiRecruitChannelStatePayload.js` 读取 `privileges.onlineCompetitiveJobs`，并兼容 `privileges.byCountType["7"]` 回退。
- 在 `snapshot.account.channelExt.boss.accountPrivileges` 新增 `onlineCompetitiveJobQuota`：

```json
{
  "usedCount": 3,
  "totalCount": 3,
  "remainingCount": 0
}
```

- 在 `src/util/aiRecruitChannelState.test.js` 增加在线竞招权益夹具和完整 payload 断言。
- 不修改招聘后端和招聘前端；两端现有字段契约已能消费该字段。

## 验证

- `node --test src/util/aiRecruitChannelState.test.js src/util/bossSnapshotNormalizer.test.js`：16/16 通过。
- `node --test src/util/*.test.js`：131/131 通过。
- `npm run lint`：通过。
- `npx eslint src/util/aiRecruitChannelStatePayload.js src/util/aiRecruitChannelState.test.js`：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- 本次为 Web SPA 工具层修改，不是 Electron 主进程改动，通常不需要重启客户端。
- 需要刷新或部署 Web SPA，再重新手动触发一次 BOSS 采集，使新字段写入招聘后端。
- 可在 `channel-state` 请求中确认 `onlineCompetitiveJobQuota` 为 `{ usedCount: 3, totalCount: 3, remainingCount: 0 }`；后端接收后招聘页面下一次轮询应显示 `3/3`。
- 尚未完成真实招聘页面刷新和接口落库复测，单元测试不能替代端到端验证。
