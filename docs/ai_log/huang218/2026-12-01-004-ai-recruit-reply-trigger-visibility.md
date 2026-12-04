# 2026-12-01-004 AI 寻聘回复任务手动触发可见性

最后更新：2026-12-01

## 背景

回复任务正式运行需要由后端自动物化和调度，但测试环境仍需要手动入口跳过随机等待，快速回归 BOSS 未读扫描、附件、评分、导入和轮次重排。原设置弹窗在所有构建都展示手动按钮，无法区分正式包和测试包。

## 改动

- 新增 `resolveAiRecruitManualReplyTriggerVisible`，按 `NODE_ENV`、`VUE_APP_ENV` 和显式覆盖值解析按钮可见性。
- 开发环境以及 `dev/test/qa/qa2/sit/staging` 部署默认显示手动入口；正式构建默认隐藏。
- `quasar.config.js` 注入 `VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE`，支持构建期显式覆盖。
- `SettingsModal.vue` 按开关渲染按钮，并在正式构建完成后显示“今日回复已结束”。
- `aiRecruitReplyTask.js` 新增日计划手动可触发判断：`COMPLETED` 和 `REPLY_WAITING` 可手动立即执行，`REPLY_RUNNING` 不可重复启动。
- 手动和自动仍调用同一后端回复任务接口、执行器和轮次结束逻辑。

## 验证

- `node --test src/util/aiRecruitFeatureFlags.test.js src/util/aiRecruitReplyTask.test.js`：20 个通过，0 失败。
- 根目录 lint 和差异检查结果见变更日志。

## 边界与后续

- 未执行 build，未部署测试环境。
- 需要联调自动物化后的 `REPLY_WAITING -> 手动立即执行 -> 整轮结束重排下一轮`。
- 正式构建只隐藏入口，不删除后端手动接口；后端会话、BOSS 登录、自动搜索完成和日计划状态校验仍是最终门禁。
