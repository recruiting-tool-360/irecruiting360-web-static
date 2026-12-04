# 2026-11-24 AI 寻聘自动打招呼额度闸门

## 背景

筛选并打招呼模式原先主要依赖执行上下文中的额度快照。真实执行期间，职位 AI 已沟通数、BOSS 账号权益和手动沟通都可能变化，本地快照不能作为最终判断依据。

## 实现

- `SearchTaskApi.js` 新增 `checkAiRecruitGreetingQuota`。
- `IndexPage.vue` 用当前任务、渠道任务、结果行、客户端会话和任务租约组装额度校验请求，并把服务端响应同步到本地运行态。
- `aiRecruitSearchGreetingRunner.js` 在每次真实 BOSS 点击前调用校验：
  - 服务端允许后才执行 `greetCandidate`。
  - `ALREADY_COMMUNICATED` 跳过当前候选人并继续。
  - `AI_COMMUNICATION_LIMIT_REACHED` 或 `BOSS_ENTITLEMENT_REQUIRED` 停止当前职位打招呼循环。
  - 额度接口失败也停止，避免未知状态下继续真实点击。
- 本地额度扣减只在 BOSS 打招呼成功且结果回传成功后执行，服务端最新值会覆盖本地使用数和剩余数。

## 验证

```bash
node --test \
  src/util/aiRecruitSearchGreetingRunner.test.js \
  src/util/aiRecruitCandidateAction.test.js
```

结果：15 个测试通过，0 失败。

`npm run lint` 退出码 0；`npm run build` 成功。构建仍有仓库既有 CSS、nesting 和包体积告警。

## 未验证

真实 BOSS 权益弹窗、服务端额度与 BOSS 实际点击之间的时间窗、权益登录后刷新、账号切换和完整任务长跑尚未联调。
