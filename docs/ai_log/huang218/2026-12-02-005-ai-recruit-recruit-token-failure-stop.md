# 2026-12-02 AI 编码日志：AI 寻聘招聘授权失效停机

## 任务

招聘侧不修改，仅修改 i快招客户端：当招聘 noauth `accessToken` 实际失效时，立即停止搜索/回复 RPA、终止后端客户端会话与任务租约、复用客户端关闭通知，并等待重新授权后建立新客户端会话。

## 依据

- 用户确认招聘侧不修改，客户端可以修改。
- 016 当时只实现招聘侧离线投影，并明确规定 Token 无效不停止任务；本需求取代该活动任务处理约定。
- 招聘鉴权异常在部分路径返回标准 `code=9084/9085/9090/9500`，部分路径因异常构造丢失错误码而返回 `code=0` 固定消息。
- 现有客户端关闭通知类型为 `AI_RECRUIT_CLIENT_TERMINATED`，标题和正文必须复用，不新增通知文案。

## 改动

- 新增 `src/util/aiRecruitAuthFailure.js`，统一归一化失效事件、校验 Token 代次并保证同代次只处理一次。
- `electron/src/main/ihrBridge.ts` 为每次 Token 变化递增 `tokenGeneration`，识别 HTTP `401/403`、鉴权业务码和已知 `code=0` 兼容消息，并通过 `ihrBridge:authExpired` 单次通知主页。
- preload 暴露 `onAuthExpired` 和 Token 代次，`AUTH_EXPIRED` 进入现有登录失效兼容分支。
- `MainLayout` 订阅授权失效事件；SSO、同用户深链和 SSO2 在授权恢复后强制建立新的 `clientSessionId/sessionEpoch`。
- `AiRecruitClient` 新增运行期 `recruitAuthFailure`，任务/day-plan SSE、执行守卫、搜索恢复和渠道同步在失效期间失败关闭。
- 停机时停止本地搜索和回复执行器，发送既有 `CLOSED` 心跳，将本地会话标为 `ERROR`，并保留招聘授权弹窗直到重新授权成功。
- 回复执行器的停止原因新增 `RECRUIT_AUTH_EXPIRED`，避免把授权失效误记成用户主动停止。
- 不修改招聘侧代码、通知模板、表结构或迁移。

## 验证

```text
node --test --test-concurrency=1 \
  src/util/aiRecruitAuthFailure.test.js \
  src/util/aiRecruitTaskExecutionGuard.test.js \
  src/util/aiRecruitReplyTask.test.js \
  src/util/aiRecruitSearchGreetingRunner.test.js \
  src/util/aiRecruitClientHeartbeat.test.js
```

- 51 个定向用例通过。
- 全量 `node --test --test-concurrency=1 src/util/*.test.js`：254 个用例通过，0 fail。
- 目标 ESLint、根目录全量 ESLint 和 `git diff --check` 通过。
- `node --check` 覆盖客户端会话、回复执行器和回复协议文件，通过。
- Electron 完整 `npm run typecheck`、`npm run build` 和 Web `npm run build` 通过。
- Electron 全量 `npm run lint` 仍报告仓库既有的 34 个无关错误，集中在构建脚本、自动更新、探针等文件；本次涉及文件的目标 ESLint 通过。

## 未验证

- 尚未在 Electron 测试环境执行真实招聘 Token 过期、任务中断、招聘提醒、助理开关关闭和重新授权后的新会话恢复。
- 尚未验证招聘通知中心实际投递时延；客户端只复用现有后端通知链路。
- Electron 全量 lint 的既有错误未在本次任务中修复或格式化，避免扩大改动范围。
