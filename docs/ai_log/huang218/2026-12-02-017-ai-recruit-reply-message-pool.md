# 2026-12-02 AI 编码日志：回复任务固定文案随机池

## 目标

为回复任务的默认固定文案增加 20 条随机表达，并在每次真正执行发送动作时重新选择；非默认服务端文案继续优先。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`。
- 回复任务 047、048 需求和当前实现。
- 用户提供的 20 条固定文案。
- `aiRecruitReplyTaskRunner.js`、`aiRecruitReplyTask.js`、`aiRecruitReplyTask.test.js` 当前代码。

## 代码变更

- `aiRecruitReplyTask.js`
  - 新增 `REPLY_MESSAGE_POOL`，共 20 条唯一文案。
  - 新增 `pickReplyMessage()`：空白配置和旧默认文案进入随机池，非默认自定义文案保持原样。
- `aiRecruitReplyTaskRunner.js`
  - 在 `executeCandidateAction()` 的 `REPLY_MESSAGE` 分支内调用 `pickReplyMessage()`。
  - 选择时机是当前候选人的发送动作真正开始时，不在任务或扫描阶段预选。
  - 选中文案继续交给现有 `sendBossFixedReply()`，输入、校验、发送和结果回传协议不变。
- `aiRecruitReplyTask.test.js`
  - 覆盖随机池数量、唯一性、空白和随机边界。
  - 覆盖旧默认文案触发随机池以及非默认自定义文案优先。

## 稳定性边界

- 不修改后端接口、默认配置值、表结构和动作幂等键。
- 随机池仅存在于前端代码；最终选中的聊天文本不持久化。
- 不改变附件优先、在线简历浏览、求简历优先、权益弹窗停止、租约校验和用户停止语义。
- 每个候选人只在真正需要发送固定文案时才抽样；可直接求简历或附件可用的候选人不会消耗随机池选择。
- 自定义文案保持原样，避免未来服务端配置能力被本地随机池覆盖。

## 验证

- 定向测试：`node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js src/util/automation/bossReplyHumanize.test.js`，34 个用例通过，0 fail。
- 全量 `node --test --test-concurrency=1 src/util/*.test.js`：262 个用例通过，0 fail。
- 回复相关目标 ESLint：0 error。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build`：成功。
- Electron `npm run typecheck`：通过。
- Electron `npm run build`：通过。
- `git diff --check`：通过。

## 未验证

- 尚未使用真实 BOSS 会话验证 20 条文案的随机分布、混合 Humanize 输入、发送按钮和消息气泡。
- 尚未执行多候选人长跑确认每次发送时都重新抽样。
- 单测和构建不能替代真实账号与页面联调，不承诺随机文案规避 BOSS 风控。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
