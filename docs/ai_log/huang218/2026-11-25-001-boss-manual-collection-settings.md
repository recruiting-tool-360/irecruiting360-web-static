# 2026-11-25-001 恢复设置页 BOSS 手动采集入口

## 背景与目标

当前 `AUTO_BOSS_COLLECTION_ENABLED = false`，桌面端启动和 BOSS 登录不会自动采集账号、职位和权益。用户需要在不恢复自动采集的前提下，通过设置页显式刷新一次 BOSS 本地快照。

本次目标只恢复手动触发入口，并继续复用现有 `ensureBossSnapshot` 单飞、阶段状态、超时取消、后台 BOSS 页签和渠道蒙层能力；不新增 BOSS 主动请求链路，不修改 Electron IPC。

## 依据

- 读取 `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`。
- 读取 BOSS 自动化、权限、标签管理和 V2.1 技术与接口专题中的 BOSS 采集边界。
- 核对 `src/util/automation/bossSnapshotCollector.js`、`src/util/aiRecruitChannelSync.js`、`src/store/modules/BossData.js` 和 `src/components/clients/SettingsModal.vue` 当前实现。
- 核对 `docs/requirements/huang218/003-boss-local-snapshot-collection.md` 与历史 AI 日志中曾使用的 `settings_manual_collection` 触发原因。

## 实现

- `src/components/clients/SettingsModal.vue` 新增仅 Electron 展示的“BOSS 权益采集”区块。
- 按钮读取当前 BOSS 登录态、运行中任务、`BossData.collecting` 和设置加载状态；BOSS 未登录、任务执行中或采集进行中时禁用。
- 点击后调用 `ensureBossSnapshot(store, { force: true, reason: 'settings_manual_collection' })`，复用现有采集器，不新增 BOSS `fetch` 或 `universalRequest`。
- 采集期间显示“采集中”，并阻止重复触发和配置保存；成功、部分成功、跳过和失败分别提示。
- 读取 `BossData.snapshotStatus` 和 `lastCollectedAt` 展示当前状态与最近成功采集时间。
- 自动采集开关保持 `false`，桌面端启动不会因此新增自动 RPA。

## 验证

- `npx eslint src/components/clients/SettingsModal.vue`：通过。
- `npm run lint`：通过。
- `node --test src/util/*.test.js`：114/114 通过。
- `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk warnings。
- `npm run dev -- --port 8081`：开发服务启动成功，根地址 HTTP 200，验证后已停止。
- `git diff --check`：通过。

本轮没有真实 Electron 登录账号，因此未验证 BOSS 后台页签、账号权益入口、蒙层视觉、接口响应和最终快照内容；构建与单测不能替代真机采集验证。

## 后续

- 在桌面客户端登录 BOSS 后打开左下角“设置功能”，确认手动入口可见且未登录时禁用。
- 执行一次手动采集，确认当前页签不切换、BOSS 渠道蒙层出现并在完成/失败/超时后关闭。
- 检查 `[BOSS采集]` 控制台分阶段日志、`BossData.lastCollectedAt` 和后续渠道状态同步。
