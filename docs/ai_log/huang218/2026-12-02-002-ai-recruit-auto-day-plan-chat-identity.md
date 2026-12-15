# 2026-12-02 AI 编码日志：AI 寻聘自动日计划任务 UI 会话身份对齐

## 任务

修复自动日计划搜索任务完成后，左侧职位状态不展示、自动任务不选中职位、本次完成卡不生成的问题，同时确认不影响手动搜索任务和既有任务执行协议。

## 依据

- 用户截图显示自动日计划任务已经跑完，但左侧没有对应执行状态或本次完成卡。
- 既有 `031-ai-recruit-auto-day-plan-result-condition-recovery.md` 已确认自动任务使用 `headcountId` 兼容会话历史，但当时只处理 `searchConditionId`，没有处理 UI 会话身份。
- 既有 `023-left-menu-selection-stability.md` 说明左侧列表的 `positionId` 和聊天 `id` 是不同身份，刷新恢复必须按字符串归一化匹配。
- 当前代码核对确认：自动任务原先把 `headcountId` 写入 `search_task.chat_id`，左侧 `chatList.item.id` 是会话 UUID，`item.positionId` 才对应 `headcountId`。

## 改动

### 前端

- `src/util/chatSelection.js` 新增任务到 UI 会话的解析、任务身份匹配和最新任务回查。
- `src/util/chatSelection.test.js` 新增自动任务映射、UUID 启动时序、数字 `headcountId` 隔离和最新任务匹配测试。
- `src/store/modules/SearchTasks.js` 为任务补齐 `uiChatId`，同时按执行键和 UI UUID 建索引；任务队列、恢复、失败重建、评分锚点、延迟 `finish` 和终态清理统一使用 UI 身份。
- `src/components/clients/TaskStatusCard.vue` 的 AI 状态检查优先使用 `uiChatId`。
- 左侧职位仍由 `chatSelection.js`、`LeftMenu.vue` 现有选择规则渲染；本次不改变职位可见性、卡片视觉或用户手动选择优先级。

### 后端

- `AiRecruitSearchTaskCreationServiceImpl` 注入 `UserHistoryMapper`，自动任务创建前解析真实会话 UUID；查不到时回退 `headcountId`。
- `SearchTaskExecutionServiceImpl` 在写完成卡和推送 `CHAT` 前解析真实会话 UUID，兼容旧任务按 `headcountId` 反查 `position_id`。
- 完成卡 HTML 的 `data-chat-id` 改为解析后的 UI 会话 UUID。
- 两个目标服务测试类补充自动任务创建和旧执行键完成卡解析覆盖。

## 验证

```text
node --test --test-concurrency=1 src/util/*.test.js
```

- 前端全量 245 个用例通过，0 fail、0 cancelled、0 skipped。
- 目标 ESLint、根目录 `npm run lint` 和 `npm run build` 通过；保留仓库既有 warning。
- `git diff --check` 通过。

```text
mvn -pl :ihire-solution-start -am \
  -Dtest=AiRecruitSearchTaskCreationServiceImplTest,SearchTaskExecutionServiceImplTest \
  -Dsurefire.failIfNoSpecifiedTests=false test
```

- 后端 27 个目标用例通过，0 failure、0 error、0 skipped；Maven reactor `BUILD SUCCESS`。
- 此前后端全量 `mvn -pl :ihire-solution-start -am test` 通过 604 个用例，3 skipped。

## 遗留

- 尚未部署前端和后端，也未重新生成真实自动日计划复测左侧排队中/执行中状态、自动选中和本次完成卡。
- 本次不修改数据库表、字段、索引或迁移；无需更新项目记忆。
