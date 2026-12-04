# 2026-11-28-013 AI 寻聘移除桌面端旧运行策略

## 基本信息

- 维护者：huang218
- 状态：已实现待联调
- 需求：[014-ai-recruit-remove-legacy-runtime-policy.md](../../requirements/huang218/014-ai-recruit-remove-legacy-runtime-policy.md)

## 依据

- 仓库 `AGENTS.md`、`docs/README.md`、`docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md` 和 `docs/roadmap/huang218/roadmap.md`。
- `docs/legacy-docs.md` 中 AI 寻聘 V2.1 路由，核对 V2.1 技术设计、接口设计和任务/SSE 专题。
- 当前代码：`src/components/clients/SettingsModal.vue`、`src/layouts/menu/LeftMenu.vue`、`src/api/runtimePolicyApi.js`、`src/util/scheduleEstimator.js`、`src/util/aiRecruitTaskExecutionGuard.js`。

## 实现

1. 删除设置弹窗的 `WORK_SLOTS`、`selectedSlots`、`includeHolidays`、校验状态和旧时段 UI。
2. 删除 `getRuntimePolicyConfig` / `putRuntimePolicyConfig` 调用，打开弹窗只加载渠道配置，保存只应用渠道启停。
3. 清理旧时段卡片、节假日只读项、校验错误和对应 SCSS，保留 BOSS 权益采集与回复任务手动触发。
4. `runtimePolicyApi.js`、后端接口和 `ai_runtime_policy_config` 表继续保留，供历史非 AI 任务与回滚兼容。
5. 删除 `scheduleEstimator.js` 中旧 `09:00-12:00 / 13:00-18:00 / 19:00-23:00` 本地时段、本地时长公式和 `predictSchedule`，只保留 `formatScheduleTime`；预计时间统一以后端 `/search/task/estimate` 和任务队列为准。
6. 更新 `LeftMenu.vue`、`RetryConfigCard.vue`、`AIProfileActionPanel.vue` 注释和文档，明确 AI 时间窗由任务类型与冻结 `filterMode` 决定。

## 验证

- `SettingsModal.vue`、`LeftMenu.vue`、`scheduleEstimator.js`、`RetryConfigCard.vue` 和 `AIProfileActionPanel.vue` 目标 ESLint 通过。
- `node --test src/util/*.test.js` 通过，172/172 测试成功，0 fail、0 cancelled、0 skipped。
- 根目录 `npm run lint` 通过，0 error；输出 1509 个既存 `no-console` warning。
- `npm run build` 通过，仅出现既存 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过。
- 本地 Web dev server 启动成功，实际地址为 `http://localhost:8081/`，验证结束后已关闭。
- BrowserSkill 当前扩展版本 1.8 与 CLI 1.9 不兼容，未完成交互截图；该限制不等同于页面构建失败。

## 未验证与回滚

- 未在真实 Electron 客户端验证设置弹窗、渠道启停保存、BOSS 手动采集和回复任务按钮交互。
- 未部署测试环境，未验证凌晨 `FILTER_ONLY`、08:00 打招呼和回复边界。
- 回滚前端构建即可恢复旧时段入口，不涉及数据库或后端接口变更。
