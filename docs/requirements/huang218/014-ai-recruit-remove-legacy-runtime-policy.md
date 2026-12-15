# AI 寻聘移除桌面端旧运行策略

最后更新：2026-11-28

状态：已实现待联调

## 背景

AI 寻聘 V2.1 已按职位筛选模式使用固定执行窗口：`FILTER_ONLY` 为 `00:00-24:00`，`FILTER_AND_GREET` 搜索和回复任务为 `08:00-24:00`。桌面端设置弹窗仍展示旧运行策略的 `09:00-12:00 / 13:00-18:00 / 19:00-23:00` 时段，并继续请求 `/ai/runtimePolicy/config`，容易让用户误以为该配置会改变 AI 寻聘任务执行时间。

## 目标

- 从 AI 寻聘设置弹窗移除旧工作时间段选择和保存入口。
- 设置弹窗加载和保存时不再请求 `/ai/runtimePolicy/config`。
- 保存按钮只保存渠道启停配置。
- 保留旧运行策略 API、数据表和前端 API 文件，供历史非 AI 任务及回滚兼容。

## 非目标

- 不删除 `ai_runtime_policy_config` 表或历史数据。
- 不删除 `/ai/runtimePolicy/config` 后端接口。
- 不改变 AI 搜索、打招呼和回复任务的固定时间窗。
- 不调整非 AI 搜索任务的运行策略。

## 范围

- `src/components/clients/SettingsModal.vue`
- `src/layouts/menu/LeftMenu.vue` 相关说明
- `src/util/scheduleEstimator.js` 旧本地工作时段和排队估算兜底
- `src/components/clients/RetryConfigCard.vue`、`src/components/clients/AIProfileActionPanel.vue` 时间预估说明

## 验收

- [x] 设置弹窗不再展示工作时间段、周末及节假日只读项和时段校验提示。
- [x] 打开设置弹窗不请求 `/ai/runtimePolicy/config`。
- [x] 保存设置不调用 `PUT /ai/runtimePolicy/config`，仍正常保存渠道启停配置。
- [x] 旧运行策略 API 文件保留，不影响历史任务兼容。
- [x] 定向 lint 和 Web build 通过，并记录未覆盖的真实客户端验证。

## 风险与回滚

- 回滚前端构建即可恢复旧时段入口，不涉及数据库或接口变更。
- AI 任务执行时间仍由后端固定规则和前端执行守卫共同约束，本次移除 UI 不改变现有任务状态。

## 实施结果

- 已删除 `SettingsModal.vue` 中的 `WORK_SLOTS`、`selectedSlots`、时段校验、旧配置加载/保存和对应样式。
- 已删除 `scheduleEstimator.js` 中 `DEFAULT_WORK_SLOTS`、本地时长计算和 `predictSchedule`，只保留后端时间格式化；预计时间统一来自 `/search/task/estimate` 和任务队列。
- 设置弹窗仍可加载渠道配置并保存渠道启停；BOSS 权益采集和回复任务手动触发不受影响。
- 目标 ESLint、172 个 Node 测试、根目录 `npm run lint`、`npm run build` 和 `git diff --check` 通过。
- 本地 Web dev server 可启动到 `http://localhost:8081/`；BrowserSkill 因扩展版本不兼容未取得页面截图。
- 未在真实 Electron 客户端完成交互和接口联调，不对部署结果作结论。
