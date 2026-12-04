# 左侧职位列表刷新后保持用户选中项

最后更新：2026-11-30

状态：已实现待联调

## 背景

用户选中“产品经理”职位后触发职位列表刷新，列表会重新选中第一项“前端开发”。该列表同时存在两条恢复路径：

- `chosenJobId` 从本地持久化恢复用户上次选择。
- `isFromCandidateList=true` 时，按招聘 SSO 上下文中的 `headcountId` 定位候选人详情来源职位。

两条路径在刷新时先后执行。候选人来源职位可能是第一项，后执行的定位会覆盖刚恢复的用户选择。

## 目标

- 列表刷新后保留当前有效会话；应用重启且当前会话为空时恢复 `chosenJobId`。
- 只有当前会话和 `chosenJobId` 都无法命中可见列表时，才允许使用候选人详情来源 `headcountId` 兜底。
- 职位 ID 字符串和数字类型不一致时仍能正确匹配同一职位。
- 首次从候选人详情进入且没有历史选择时，继续自动定位来源职位。

## 非目标

- 不改变左侧职位“在招 + 职位画像开启 + AI 寻聘开启”的可见性规则。
- 不修改后端接口、数据库、SSO 参数或 `chosenJobId` 持久化结构。
- 不改变任务执行时主动切换当前会话的业务行为。

## 实现

- 新增 `chatSelection.js`，统一按“当前会话 > `chosenJobId` > 候选人来源职位”解析选中项。
- `LeftMenu.vue` 的候选人详情定位改为仅在无当前会话和无有效历史选择时执行，不再覆盖已有选中项。
- `chosenJobId` 恢复和候选人来源定位共用字符串归一化后的 ID 匹配逻辑。

## 验收

- [x] 当前有效会话不会被候选人来源 `headcountId` 覆盖。
- [x] 当前会话为空时优先恢复有效 `chosenJobId`。
- [x] 当前会话和 `chosenJobId` 均无效时才使用候选人来源职位。
- [x] 字符串和数字职位 ID 能稳定匹配。
- [x] 新增 5 个选择优先级 Node 测试。
- [ ] 测试环境复测选中“产品经理”后刷新仍保持该职位。
- [ ] 测试环境复测首次从候选人详情进入且无历史选择时仍定位来源职位。

## 验证

- `node --test src/util/chatSelection.test.js`：5 个通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：214 个通过。
- `npx eslint src/util/chatSelection.js src/util/chatSelection.test.js src/layouts/menu/LeftMenu.vue`：通过。
- `npm run lint`：通过。
- `git diff --check`：通过。
- `npm run dev` 启动成功，`http://localhost:8081/` 返回 200。
- `npm run build`：通过，产物生成到 `dist/spa`。

## 风险与回滚

- 若当前会话属于正在执行的任务，刷新列表继续保留任务会话；用户手动选择职位后仍由原有 `selectChat` 更新当前会话和 `chosenJobId`。
- 回滚本次改动会恢复候选人来源 `headcountId` 无条件覆盖的旧行为，不影响接口和数据。
