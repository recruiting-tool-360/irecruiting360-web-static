# 2026-11-30-004 左侧职位列表刷新后保持用户选中项

## 用户问题

用户选择“产品经理”后，左侧“招聘中职位”列表刷新会重新选中第一项“前端开发”。

## 根因

- `LeftMenu.vue` 在职位列表更新后先按持久化 `chosenJobId` 恢复用户选择。
- 当 SSO 来源为 `recruit-workflow` 时，列表加载完成后又按 `headcountId` 定位候选人详情来源职位。
- 后一条路径没有检查当前会话或 `chosenJobId` 是否已经命中可见列表，因此会覆盖用户刚恢复的选择。

## 实现

- 新增 `src/util/chatSelection.js`，按“当前会话 > 用户上次选择 > 候选人来源兜底”解析选中项。
- 当前会话和 `chosenJobId` 都无效时，候选详情来源 `headcountId` 才参与定位。
- 职位 `positionId` 或聊天 `id` 统一转字符串后比较，兼容后端字符串与数字混用。
- `LeftMenu.vue` 的 `chosenJobId` 恢复和候选人来源定位统一使用该解析函数。

## 验证

```bash
node --test src/util/chatSelection.test.js
node --test --test-concurrency=1 src/util/*.test.js
npx eslint src/util/chatSelection.js src/util/chatSelection.test.js src/layouts/menu/LeftMenu.vue
npm run lint
git diff --check
npm run build
```

结果：选择测试 5 个通过，全量 Node 测试 214 个通过，目标 ESLint、根目录 lint、差异检查和 Web build 通过。`npm run dev` 在 `8081` 启动成功，首页返回 200。

## 未验证

- 尚未在测试环境完成“选中产品经理后刷新”和“首次候选人详情跳转”的真实账号交互复测。
- 本次未修改后端、数据库或任务协议。
