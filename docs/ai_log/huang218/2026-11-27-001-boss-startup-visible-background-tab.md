# BOSS 启动自动可见后台主签

日期：2026-11-27

## 背景

用户确认采用方案 A：桌面端进入客户端主页后，BOSS 主 tab 不存在则自动创建；已存在则复用。自动创建时 TabBar 可见、页面真实渲染，但 active 仍停留在 i快招。该单例同时承担登录监视、手动采集、推荐和回复，不再创建独立隐藏 BOSS 页面。

此前 `ensureBossMonitorTab()` 固定创建 `hidden: true` 页签，用户无法判断 BOSS 页面是否完成加载。若只把该页签改为可见，现有 `reloadBossMonitor()` 又会因为 background 页签被视为“可见”而永久跳过 3 分钟登录刷新。

## 依据

- `AGENTS.md` 的 Web/Electron 边界、渠道登录态、风控、文档和验证要求。
- `docs/README.md`、`docs/legacy-docs.md`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、`008-boss-runtime-login-status.md`。
- `docs/boss标签管理.md` 的 BOSS 单例、登录监视和用户可见页签行为。
- 用户选择的方案 A 和当前 `TabManager.ts`、`bossLoginWatcher.ts` 实现。

## 实施

- `ensureBossMonitorTab()` 重命名为 `ensureBossSingletonTab()`，职责从“创建隐藏监视页”改为“确保可见 BOSS 主签存在”。
- 主签不存在时以 `hidden: false + background: true` 创建；active 保持当前页签。
- 主签已存在且隐藏时调用 `setBossTabVisibility('background')` 原位转可见，不重新 `loadURL()`。
- 主签已存在且可见时直接复用，不切换 active。
- 删除无消费者的“可见 BOSS tab presence”监听字段和方法，移除隐藏监视页与用户可见页二选一的旧分支。
- `reloadBossMonitor()` 改为只在 BOSS active、业务锁定、自动化蒙层运行或停留推荐页时跳过；background 空闲态仍允许刷新。
- 聚焦守卫由 hidden load 语义改为 background load，覆盖后台 BOSS 定时刷新时可能抢占客户端焦点的情况。
- 自动采集开关未修改，`AUTO_BOSS_COLLECTION_ENABLED` 仍为 `false`。

## 验证

- Electron `npm run typecheck`：通过。
- 根目录 `npm run lint`：通过。
- `node --test src/util/*.test.js`：129/129 通过。
- Electron 定向 ESLint：0 error；`index.ts` 保留 2 条既有 Prettier warning，不涉及本次逻辑。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 边界

- Electron 主进程改动必须完整重启客户端加载，不能只刷新 SPA。
- 本地检查不能证明 BOSS 不再触发人机校验；自动可见后台页签只改善启动期加载和可观察性。
- 仍需真实账号确认首次启动自动出现 BOSS tab、active 保持 i快招、SPA 刷新不重复创建以及手动采集复用同一 tab。
