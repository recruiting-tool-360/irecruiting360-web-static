# 2026-11-27-006 BOSS 职位下拉与会话就绪解耦

## 用户问题

BOSS 渠道已经登录并完成权益采集，运行状态显示客户端已连接，但 i快招职位画像卡片仍显示“正在同步当前 BOSS 账号职位…”，职位下拉不可用。

## 根因

- `manual-search-context` 只接受 `READY/BUSY` 客户端会话，这是招聘侧执行上下文的安全门禁。
- BOSS 页面登录、权益采集完成、心跳在线和 `READY/BUSY` 是不同状态。
- `AIProfileActionPanel.vue` 已改为从 `BossData.jobList` 展示职位，但 `RetryConfigCard.vue` 仍要求 `manualContext` 存在后才展示下拉。
- 两个组件的等待状态都可能导致用户把“上下文尚未就绪”误认为“职位列表仍在同步”。
- 会话未就绪时没有保留用户提前选择的职位，上下文稍后到达会清空选择。

## 实现

- `canDisplayManualSearchBossJobs()` 统一判断下拉可见性：完整职位快照、非采集中、当前 BOSS 账号和公司存在、存在开放职位，并在招聘侧返回当前账号时校验账号一致。
- `AIProfileActionPanel.vue` 和 `RetryConfigCard.vue` 都改为基于本地 RPA 快照展示职位，不再要求 `manualContext` 已加载。
- 等待文案按 `SSO_AUTHENTICATED`、`CHANNEL_LOGIN_REQUIRED`、`CHANNEL_LOGGED_IN`、`SYNCING_CHANNEL_DATA` 和 `SYNC_FAILED` 区分。
- 增加 `pendingBossJobId`：会话未就绪时先保存用户选择；上下文到达后自动调用改绑接口，成功后以招聘侧重新读取的绑定状态为准。
- 后端 `manual-search-context` 的 `READY/BUSY` 门禁不变，搜索按钮仍只在上下文可执行时启用。

## 验证

```bash
node --test src/util/aiRecruitManualSearch.test.js
npx eslint src/util/aiRecruitManualSearch.js \
  src/util/aiRecruitManualSearch.test.js \
  src/components/clients/AIProfileActionPanel.vue \
  src/components/clients/RetryConfigCard.vue
git diff --check
```

结果：定向 9/9、全量工具测试 137/137 通过，ESLint 和差异检查通过。按用户约定未执行 build、未重启客户端；Web 开发服务和 Electron dev 仍在运行，修改走 SPA 热更新。

## 遗留

- 真实客户端需确认 BOSS 当前账号快照为 `jobsComplete=true`，并验证会话未就绪时选择职位后，进入 `READY/BUSY` 能自动保存关联。
- 若采集结果仍为 `PARTIAL`，下拉会继续等待完整职位快照，这是数据完整性保护，不是账号登录或权益失败。
