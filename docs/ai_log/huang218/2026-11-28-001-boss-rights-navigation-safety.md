# 2026-11-28 AI 编码日志：BOSS 权益采集误导航继续收口

## 任务

用户反馈上一轮修复后，BOSS 权益采集仍偶发跳转到发布职位页。本轮继续排查账号权益、购买职位权益和 CDP iframe 点击链路，目标是让错误目标或路由变化在发送点击前或发生后立即失败，不再通过全文搜索或页面坐标猜测继续执行。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`：确认 Web 与 Electron 边界、非微小改动文档要求，以及 BOSS 自动化旧文档入口。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、`docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`：确认账号权益、购买职位权益、BOSS 单例主签、失败复位和快照失败关闭边界。
- 用户此前提供的 BOSS 页面 DOM：账号权益入口为 `#header` 下 `[ka="header_nav_rights"]`，发布职位为职位列表内的 `publish-btn`；两者是独立元素。
- `src/util/automation/bossSnapshotCollector.js`、`src/util/bossJobActionTarget.test.js`、`electron/src/main/cdpInputDispatcher.ts`：核对当前文本定位、菜单作用域、路由检查、iframe 坐标和点击命中逻辑。

## 根因判断

1. 账号权益此前仍走全文精确文本定位。虽然当前 DOM 只有一个同名页头入口，但页面重绘、同文案节点或导航菜单出现时，没有稳定属性约束，也没有限定页头作用域。
2. 点击后只在固定 220ms 后检查一次路由。若 BOSS 延迟跳转，检查可能错过；等待接口期间也没有持续守卫，错误页面会一直保留到接口超时和采集 `finally` 复位。
3. 购买权益在已标记 `.more-operate` 中找不到“剩余权益”时，不会继续尝试同一职位卡片。弹层被 BOSS 重绘或 portal 到卡片其他位置时，可能反复失败或触发后续 hover 路径。
4. CDP 的 iframe 命中校验只在 iframe 自己的 document 内调用 `elementFromPoint`。如果父页面浮层、按钮或其它节点覆盖 iframe 的最终全局坐标，局部检查仍会通过，实际点击可能落到父页面元素。

本轮没有取得“跳发布职位页”发生时的阶段日志、实际 tab URL 和 CDP `hitTest` 字段，因此以上是代码路径层面的收敛，不把任一假设表述为已由现场日志完全证实。

## 改动

- `src/util/automation/bossSnapshotCollector.js`
  - 新增 `BOSS_ACCOUNT_PRIVILEGES_SELECTOR = '[ka="header_nav_rights"]'`。
  - `buildFindTextTargetScript` 支持 `preferredSelectors` 和 `scopeSelectors`；账号权益只查 `#header`，优先稳定属性，精确文本回退也不能离开页头。
  - `collectBossAccountPrivileges` 在点击前校验用户中心路由；点击后保留快速校验，并在等待 `/wapi/zpblock/privilege/my/detail` 时每 180ms 检查路由，离开时返回 `ACCOUNT_PRIVILEGES_ROUTE_CHANGED`。
  - 购买权益等待 `/wapi/zpblock/privilege/paid/detail` 时持续校验职位列表路由，离开时返回 `PURCHASED_PRIVILEGES_ROUTE_CHANGED`。
  - `buildFindJobActionNearTitleScript` 逐个尝试作用域；先查已标记 `.more-operate`，无可见“剩余权益”时再查同一职位卡片，不扩展为整页搜索。
- `electron/src/main/cdpInputDispatcher.ts`
  - 构建 iframe 到顶层窗口的坐标链，从顶层逐层调用 `elementFromPoint`。
  - 每一层必须命中对应的 iframe 宿主，最终层再校验目标、后代、祖先或 shadow host；任一父层被其它节点覆盖时返回 `ELEMENT_OCCLUDED`。
  - 可见性改为检查目标中心在顶层窗口视口内，避免 iframe 局部可见但全局坐标越界。
- `src/util/bossJobActionTarget.test.js`
  - 新增账号权益稳定入口优先、发布职位导航链接拒绝、职位卡片作用域回退和 BOSS 路由精确匹配测试。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- `node --test src/util/*.test.js`：145/145 通过。
- 根目录 `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- Electron `npm run build`：main、preload 和 renderer 构建通过。
- Electron 全量 `npm run lint`：未通过；失败集中在既有 `electron/build/afterPack.js`、`electron/scripts/*`、`autoUpdater.ts`、`probeServer.ts` 等 34 个无关错误，本次修改文件没有新增 lint 错误。
- `git diff --check`：通过。

## 遗留

- 本次修改了 Electron 主进程 `cdpInputDispatcher.ts`，必须完整重启客户端后才能加载新的父层命中校验；仅刷新 Web SPA 不足。
- 需要真实 BOSS 账号复测：账号权益点击后始终停留 `/web/chat/user-center`，购买权益只触发一次 `/paid/detail`，不进入发布职位页或职位详情。
- 若仍复现，需要保留采集阶段、`[BOSS采集]` 错误码、实际 tab URL、iframe src 和 `found ... hitTest=...` 日志，用于确认是 BOSS 自身延迟路由、页面重绘还是点击坐标在查询后被布局变化替换。
- 本地单测和 typecheck 不能替代 Electron 真机点击验证，也不能证明 BOSS 改版长期稳定。
