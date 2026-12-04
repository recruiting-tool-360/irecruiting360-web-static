# 005 AI 寻聘自动打招呼额度闸门

状态：已实现待联调

最后更新：2026-11-24

## 背景

自动搜索在筛选并打招呼模式下，会先收藏候选人再调用真实 BOSS 打招呼。仅依赖任务启动时的权益快照，无法覆盖执行中的职位 AI 沟通上限、BOSS 权益变化和用户手动沟通。需要在每次真实点击前由服务端做最终额度校验。

## 目标

- 每次真实 BOSS 打招呼前调用 `POST /ai-recruit/task/greeting-quota/check`。
- 服务端拒绝时不点击 BOSS，不伪造沟通成功。
- `ALREADY_COMMUNICATED` 只跳过当前候选人并继续。
- 职位额度耗尽、BOSS 权益不足或校验接口失败时停止当前职位打招呼循环。
- 本地额度快照只用于预判，服务端结果覆盖本地状态。

## 非目标

- 不改变“仅筛选”模式，不发起打招呼。
- 不改变回复并求简历任务协议。
- 不由前端直接计算最终 BOSS 权益。
- 不新增本地持久化额度数据。

## 实现

- `src/api/aiRecruit/SearchTaskApi.js` 新增 `checkAiRecruitGreetingQuota`。
- `src/pages/IndexPage.vue` 复用搜索结果动作 payload 发起额度校验，并在成功后更新本地使用数和剩余数。
- `src/util/aiRecruitSearchGreetingRunner.js` 在 `greetCandidate` 之前调用服务端校验：
  - `allowed=true`：执行 BOSS 打招呼。
  - `ALREADY_COMMUNICATED`：跳过当前候选人。
  - 额度或权益拒绝：停止当前打招呼循环并返回稳定停止原因。
  - 请求失败：停止循环，避免在未知额度下继续真实点击。
- `accountRemainingCount`、`allocatedLimit`、`aiUsedCount` 和 `effectiveRemainingCount` 均以任务执行上下文或最新服务端响应为准。

## 验收

- [x] 每次真实打招呼前都调用服务端额度校验。
- [x] 服务端拒绝时 BOSS 点击次数为 0。
- [x] 已沟通候选人跳过后继续处理后续候选人。
- [x] 职位额度或 BOSS 权益不足时停止当前循环。
- [x] 校验请求失败时停止当前循环。
- [x] 本地额度扣减只发生在 BOSS 打招呼成功且结果回传成功后。
- [x] 定向 Node 测试和 Web 构建通过。
- [ ] 真实 BOSS 页面、权益弹窗、i快招后端和招聘同步长跑联调。

## 验证结果

```bash
node --test \
  src/util/aiRecruitSearchGreetingRunner.test.js \
  src/util/aiRecruitCandidateAction.test.js
```

结果：15 个测试通过，0 失败。

```bash
npm run lint
npm run build
```

结果：lint 退出码 0，无新增错误；Web SPA 构建成功。仓库仍存在既有 CSS、nesting 和包体积告警。

## 遗留风险

- 服务端额度校验与 BOSS 实际点击之间仍存在极短时间窗；最终以 BOSS 点击结果和权益弹窗识别兜底。
- 真实 BOSS 权益采集刷新频率、账号切换和跨服务延迟尚未做端到端验证。
