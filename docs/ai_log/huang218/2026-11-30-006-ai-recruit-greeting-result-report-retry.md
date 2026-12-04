# 2026-11-30-006 AI 寻聘打招呼结果回传重试

## 目标

确保 BOSS 实际打招呼成功后的结果更可靠地写入后端，从而正确增加今日 AI 已沟通数量，同时不因重试产生重复计数。

## 实现

- 新增 `src/util/aiRecruitActionResultReport.js`。
- 结果 payload 在进入重试前只生成一次，所有尝试复用相同 `idempotencyKey`。
- 默认最多尝试 3 次，前两次失败后分别等待 500ms 和 1000ms。
- `IndexPage.vue` 的成功、失败和收藏失败动作统一复用该回传工具。
- 失败日志增加 `attempts`，便于区分重试耗尽和服务端业务错误。

## 计数语义

- 预检查、额度校验和 BOSS 点击尝试本身不增加今日已沟通数量。
- BOSS 打招呼成功后，`candidate-action-result(SUCCESS)` 首次落库写 `communication_type=0/immediate_chat_at`。
- 今日 AI 已沟通数只统计已落库的自动沟通。
- 重复回传同一结果时后端返回 duplicate，不重复写计数。
- 全部回传尝试失败时，前端停止当前职位，避免在状态不确定时继续沟通。

## 验证

- `aiRecruitActionResultReport.test.js`：3 个通过。
- `aiRecruitSearchGreetingRunner.test.js`：10 个通过。
- 合计 13 个测试通过，0 失败。
- 目标 ESLint 通过。

## 未验证

- 未部署测试环境。
- 未在真实弱网、接口 5xx 和请求已成功但响应丢失场景执行端到端验证。
- 未执行 build。
