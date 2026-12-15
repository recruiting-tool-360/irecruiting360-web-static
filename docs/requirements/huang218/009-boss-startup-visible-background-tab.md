# 009 BOSS 启动自动可见后台主签

最后更新：2026-11-27

状态：已实现待真机联调

## 背景

桌面端此前在 BOSS 渠道启用后创建一个 `hidden: true` 的 BOSS 单例页签，用于常驻登录监视。该页签不进入 TabBar，用户无法感知页面加载状态；后续登录、推荐、回复或权益采集需要切换到同一个 BOSS `webContents`。用户担心隐藏页面加载完成度不稳定，并选择改为启动后直接展示 BOSS 主 tab 的方案 A。

## 目标

- 桌面端进入客户端主页后，BOSS 渠道启用且主签不存在时自动创建 BOSS 主 tab。
- 自动创建使用 `background` 模式：TabBar 可见、页面真实渲染，但 active 仍停留在 i快招。
- BOSS 主 tab 已存在时直接复用，不新建第二个 BOSS 主会话。
- 旧版本残留的 `hidden: true` BOSS 主签原位转为后台可见，不重新导航。
- 登录监视、手动采集、推荐和回复继续复用同一个 BOSS 单例 `webContents`。
- 保留 3 分钟登录监视刷新，但只在 BOSS 空闲时执行。

## 非目标

- 不恢复 `AUTO_BOSS_COLLECTION_ENABLED`；登录后仍不自动采集。
- 不新增独立隐藏 BOSS 页面，也不为采集创建第二个 BOSS 主 tab。
- 不切换用户当前 active 页签，不主动聚焦主窗口。
- 不修改 `channel-state`、快照数据或后端接口契约。

## 实施

- `bossLoginWatcher.start` 调用 `ensureBossSingletonTab()`；不存在时以 `background: true` 创建 BOSS 主签并加载职位管理页。
- 已存在且隐藏的单例通过 `setBossTabVisibility('background')` 原位转为可见；已存在且可见时直接返回。
- 删除已无实际消费者的“可见 BOSS tab 存在性”监听代码，避免继续表达隐藏监视页与可见业务页二选一的旧模型。
- `reloadBossMonitor()` 不再因 BOSS 是 background tab 就跳过；仅在 BOSS active、业务锁定、自动化蒙层运行或停留推荐页时暂停刷新。
- 聚焦守卫由“hidden load”改名并改为“background load”，覆盖后台 BOSS 定时刷新可能触发的窗口抢占焦点问题。

## 验收

- 客户端进入主页后，BOSS 已启用且主签不存在时，TabBar 自动出现 BOSS 主 tab。
- 自动创建后 active 仍为 i快招，用户视觉不切到 BOSS。
- 再次进入主页或 SPA 刷新时不重复创建 BOSS 主 tab。
- 旧隐藏单例会原位显示，不触发额外 `loadURL()`。
- 后台 BOSS 空闲时仍执行 3 分钟登录监视刷新；采集蒙层、任务锁定或用户正在 BOSS 页面时跳过。
- Electron typecheck、定向 lint 和差异检查通过；按用户要求不执行 build。

## 验证

- Electron `npm run typecheck`：通过。
- 根目录 `npm run lint`：通过。
- `node --test src/util/*.test.js`：129/129 通过。
- Electron 定向 ESLint：0 error；`index.ts` 保留 2 条既有 Prettier warning，不涉及本次逻辑。
- `git diff --check`：通过。
- 按用户要求未执行 build。

真实客户端仍需完整重启后确认自动创建、active 不切换、SPA 刷新不重复创建，以及手动采集继续复用同一 BOSS tab。

## 边界

- 自动可见后台页签可以改善启动期页面加载一致性，但不能证明 BOSS 不再触发人机校验；仍需真实账号、真实客户端和长时观察。
- Electron 主进程改动必须重启客户端加载，不能只刷新 SPA。
