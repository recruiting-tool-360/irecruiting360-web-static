# 2026-11-23-007 AI 寻聘运行状态与回复候选人 UI

## 范围

- 在 Electron 客户端提供 AI 寻聘运行状态入口和运行面板。
- 展示日计划、客户端连接、BOSS 登录、业务日、下次回复、停止原因、当前职位、任务阶段、扫描数和渠道状态。
- 展示回复候选人的脱敏标识、四个回复动作、附件评分、分数线和导入状态。
- 区分普通失败重试、人工确认和不重试的正常跳过场景。
- 不改造旧聚合搜索的 `TaskStatusCard` 或 `TaskResultsView`。

## 实现

- 新增 `src/util/aiRecruitRuntimeState.js`，统一派生日计划和客户端状态文案、候选人脱敏展示、动作状态、附件/导入状态及重试策略。
- 扩展 `AiRecruitClient.js`，增加 `replyRun/replyCandidates/replyCandidateOrder`、运行开始/阶段更新/结束 mutation 和候选人 upsert/patch mutation。
- `aiRecruitReplyTaskRunner.js` 在扫描、动作执行、附件识别、上传、评分和导入阶段持续写入本地运行态。
- 新增 `AiRecruitRuntimePanel.vue`，仅在 Electron 客户端显示右下角入口，按“运行状态/回复候选人”两个页签展示。
- `MainLayout.vue` 挂载独立运行面板，避免污染旧任务状态和结果组件。

## 状态规则

- 普通动作失败显示“下次扫描重试”，并提示不会重复执行已成功动作。
- `PENDING_CONFIRM` 显示“需人工确认”，不提供自动重试。
- 附件评分低于分数线时显示“分数未达标”，导入状态为“不导入”，不显示错误重试。
- 正常 `SKIPPED` 不视为失败，不触发自动重试。
- “已处理”优先读取 `replyRun.processedCount`，避免把未收到附件的候选人误算为未处理。
- 候选人 `key` 使用脱敏 `conversationId/candidateRef`，不展示聊天正文、原始 BOSS URL、Cookie 或 Token。

## 验证

```bash
node --test src/util/aiRecruitRuntimeState.test.js src/util/aiRecruitReplyTask.test.js src/util/aiRecruitReplyAttachment.test.js
```

结果：18 个测试通过，0 失败。

```bash
npm run lint
```

结果：通过。

```bash
npm run build
```

结果：`Build succeeded`；仅保留仓库既有 CSS、`no-console` 和大 chunk warning。

浏览器 mock 预览：

- 1710px 桌面宽度下运行状态、回复候选人列表和动作卡片正常展示。
- 390px 窄屏下四个汇总指标、动作网格、附件字段和失败提示未溢出。
- 运行状态入口在 Electron 标识下显示，浏览器模式不显示。

## 未验证与边界

- 招聘侧 `GET /ai-recruit/tasks/{taskId}/candidates` 尚未实现；当前面板以 SSE 和本地回复执行器作为实时数据源，不声称具备服务端分页查询能力。
- 未使用真实 BOSS 账号完成搜索、回复、附件和长任务 UI 联调。
- 附件 DOM、下载响应和真实导入回调仍需真机验证。
- 测试库仅执行 i快招第一批 SQL，代码未依赖第二批唯一键或 NOT NULL 变更。

## 证据

- `src/util/aiRecruitRuntimeState.js`
- `src/util/aiRecruitRuntimeState.test.js`
- `src/store/modules/AiRecruitClient.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`
- `src/layouts/MainLayout.vue`
