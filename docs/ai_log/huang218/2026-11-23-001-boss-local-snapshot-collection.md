# 2026-11-23 AI 编码日志：BOSS 本地快照采集

## 任务

完成 Electron 客户端内的 BOSS 账号、公司、完整职位、账号权益和购买职位权益采集。调试阶段曾临时关闭自动采集、只保留设置页手动触发；后续恢复并验证自动触发链路。根据最新要求，当前再次通过 `AUTO_BOSS_COLLECTION_ENABLED = false` 临时关闭自动采集，设置页手动入口保持关闭。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`：确认 Web/Electron 边界、文档同步要求和旧文档读取规则。
- `docs/ai-recruit-v2.1-technical-design-legacy-launch.md`、`docs/ai-recruit-v2.1-interface-design-legacy-launch.md`：确认账号、职位、账号权益和购买职位权益的采集顺序及状态映射。
- `docs/boss-privilege-api-fields.md`、`docs/boss-job-rights-classification.md`、`docs/boss标签管理.md`：确认权益字段、`viewRightsUrl` 分类和 BOSS 单例 tab 登录态约束。
- `electron/src/main/TabManager.ts`、`electron/src/main/bossLoginWatcher.ts`、`electron/src/preload/index.ts`：确认 BOSS 单例页签、登录态监视和最小 IPC 暴露方式。
- `src/util/automation/bossJobList.js`、`bossJobListAutoFetch.js`、`src/pages/IndexPage.vue`：确认旧链路会通过 `universalRequest` 主动请求 BOSS，必须从自动采集和职位发布预检查中移除。
- `src/store/modules/BossData.js`、`src/store/index.js`：确认旧职位下拉读取兼容字段和 `localStorage` 持久化边界。

## 改动

- `electron/src/main/TabManager.ts`：增加 BOSS 账号/权益接口 matcher；快照复用 BOSS 单例页签，不增加快照专用视口生命周期。
- `electron/src/main/bossLoginWatcher.ts`、`electron/src/main/index.ts`、`electron/src/preload/index.ts`、`index.d.ts`：登录监视只维护登录态，不自动启动快照；移除未使用的 BOSS 职位列表事件桥接。
- `src/util/automation/bossSnapshotNormalizer.js`：新增账号白名单、职位状态/权益来源映射、分页合并、账号权益和购买职位权益纯函数归一化。
- `src/util/bossSnapshotNormalizer.test.js`：新增 8 个 BOSS 快照单元测试。
- `src/util/automation/bossSnapshotCollector.js`：新增手动采集编排、`siteNetwork.waitForResponse` 监听顺序、页面导航/点击/滚动、单飞、分阶段状态和可取消总超时；复用 `openChannelUrl` 在后台打开或复用 BOSS 主签，后续只使用该 `tabId`。
- `src/store/modules/BossData.js`、`src/store/index.js`：扩展本地快照状态、getter 和持久化白名单；不持久化原始账号响应、`viewRightsUrl`、Cookie 或 Token。
- `src/layouts/MainLayout.vue`：移除登录成功自动采集和启动补采，只保留 BOSS 常驻登录态监视。
- `src/pages/IndexPage.vue`：职位发布预检查只读取本地快照，缺失时直接放行，不打开 BOSS 页签，也不直接请求 BOSS 职位接口。
- `src/components/clients/SettingsModal.vue`：增加仅 Electron 可见的 BOSS 手动采集按钮，任务执行中禁用；完成后在控制台分组输出采集结果、阶段状态、账号、职位、账号权益、购买职位权益和完整快照。
- `src/util/automation/bossSnapshotCollector.js`、`src/components/clients/SettingsModal.vue`：手动采集日志统一使用 `[BOSS采集]` 前缀，覆盖启动、跳过、分页、阶段失败、完成、异常和详情输出。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、实施账本、路线图、架构、ADR、数据模型、变更日志和 AI 索引：同步需求范围、实施状态、边界和验证证据。

## 验证

- `node --check`：采集器、归一化器和 `BossData` 语法检查通过。
- `node --test src/util/*.test.js`：20/20 通过，其中本次 BOSS 归一化 8/8 通过。
- 根目录 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 不计为失败。
- Web SPA `npm run build`：本轮启动后按用户要求中断，结果不计为通过；生成改写已恢复。
- Electron `npm run typecheck`：通过。
- Electron 本次触及文件定向 ESLint：通过。
- Electron `npm run build`：本轮手动采集调整后、用户要求后续停止构建前成功完成。
- Electron 全量 `npm run lint`：失败，原因是仓库既有构建脚本、更新器、hidden runner 等文件共 34 个 lint error；本次触及文件单独 lint 通过。
- `rg` 检查：`bossSnapshotCollector.js`、`MainLayout.vue` 和 `IndexPage.vue` 不再调用 `fetchBossJobList` 或 `universalRequest`。
- `git diff --check`：通过。

### 追加：手动采集入口

- `npx eslint src/components/clients/SettingsModal.vue`：通过。
- 按钮复用 `ensureBossSnapshot(store, { force: true, reason: 'settings_manual_collection' })`，不新增 BOSS 主动请求链路，也不接后端上报接口。
- 真实点击后的采集结果仍依赖 BOSS 登录态、页面入口和 BOSS 主签页面的真机验证。

### 追加：关闭自动采集并固定 BOSS 页签执行

- 移除 `MainLayout` 的登录成功快照监听和启动补采，`IndexPage` 职位发布预检查不再打开 BOSS 页签或触发采集。
- 手动采集复用现有 `openChannelUrl('boss', url, { bossMode: 'main', background: true })` / `recruit:openSiteWindow` 在后台打开或复用 BOSS 单例主签，不新增快照专用视口 IPC。
- `openChannelUrl`、preload 和 `recruit:openSiteWindow` 增加 `background` 参数透传；采集器不再调用 `tabs.activate`，只通过 `tabs:list` 确认 BOSS `tabId` 存在，当前 active 页签保持不变。
- 账号、职位、权益的导航、探测、hover、点击和滚动全部只传该 BOSS `tabId`，不操作 i快招主页。
- 采集期间通过现有 automation overlay 显示“正在查看渠道权益”，只覆盖 BOSS 渠道；用户停留 i快招时不显示，切到 BOSS 时阻止同步操作，流程结束、失败或超时后关闭。
- 购买职位权益改为先定位职位标题、滚动到可视区，并发送真实鼠标移动 hover 卡片，等待 350ms 后按职位文本重新定位卡片和“更多/剩余权益”。这修复了 hover 后 DOM 重渲染删除旧标记导致的 `job-title-not-found-after-hover` warning。
- 移除 `boss:beginSnapshotCollection` / `boss:endSnapshotCollection`、preload bridge、`TabManager` 快照视口状态和 `tabs:activate` 的采集专用参数。
- 移除未使用的 `boss:jobListUpdated` preload 事件，BOSS 常驻登录态监视只读取 URL 并更新登录状态。
- 同步架构、ADR-004、需求、路线图、实施账本和变更日志。

验证：

- Electron `npm run typecheck`：通过。
- Electron 触及文件定向 ESLint：通过。
- 根目录触及文件 ESLint：通过。
- `node --test src/util/*.test.js`：20/20 通过。
- `node --check src/util/automation/bossSnapshotCollector.js`、`src/util/openChannelLoginUrl.js`：通过。
- `rg` 检查：`ensureBossSnapshot` 在业务代码中只有设置页手动调用；旧快照视口 IPC、`tabs:activate` 采集参数和 `boss:jobListUpdated` 均无引用。
- 用户明确要求后续不再执行构建；本轮未运行 Web 或 Electron build。
- 未完成真实 BOSS 页面验证，不能据此宣称 hover 菜单和权益接口已在目标账号下采集成成功。

### 追加：购买职位权益弹层 `li` 定位

- 依据用户提供的 BOSS 职位管理 DOM：hover 后“剩余权益”位于 `ul.job-operate-container > li.job-operate-item`，外层为 `bzl-popover` 和开放 shadow root；原查找集合只包含 `button/a/[role=button]/span/div`，无法命中 `li`。
- `bossSnapshotCollector.js` 的操作入口查找增加 `li` 和 `[role=menuitem]`，并优先匹配“剩余权益”；hover 后仍按职位文本重新定位，避免依赖 Vue scoped hash 或旧 DOM 标记。
- 新增 `src/util/bossJobActionTarget.test.js`，使用与用户 DOM 等价的职位标题、卡片和 `li.job-operate-item` 弹层结构执行生成脚本，验证可返回可点击 selector。
- `node --test src/util/*.test.js`：25/25 通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- `node --check src/util/automation/bossSnapshotCollector.js`、`node --check src/util/bossJobActionTarget.test.js`：通过。
- 用户明确要求后续不执行 build，本轮未运行 Web 或 Electron build；真实 BOSS 页面点击和 `paid/detail` 响应仍需客户端完整重启后验证。

### 追加：后台 BOSS tab 的 `.more-operate` hover

- 用户复测确认标题 hover 不会稳定打开 BOSS 下拉框，日志仍为 `job-action-not-found`。依据 BOSS 职位管理 DOM，实际可触发弹层的元素为职位卡片右侧 `.job-operate-wrapper > .more-operate`。
- `bossSnapshotCollector.js` 新增职位操作触发器定位脚本：按职位文本找到卡片，再优先定位 `.more-operate`，返回触发器 selector 和中心坐标。
- hover 不再使用标题坐标。新增 `hoverBossTabPoint`，优先调用已有 preload `automation.sendCdp`，向后台 BOSS `tabId` 发送两次 `Input.dispatchMouseEvent.mouseMoved`，先接近再进入触发器中心；CDP 不可用时回退到 `automation.mouseWheel` 的 `sendInputEvent` 路径。
- 下拉框打开后以 4 秒窗口轮询查找“剩余权益”，命中后直接点击已标记的 `li`，不再在点击前重新 hover 整个职位卡片，避免弹层关闭或 DOM 重渲染。
- 新增 `[BOSS采集] hover action trigger ...` 和 `action trigger hovered via=cdp|native-input` 日志，便于真机区分触发器定位、hover 通道和弹层查找阶段。
- `src/util/bossJobActionTarget.test.js` 增加 `.more-operate` 定位和 CDP 鼠标移动回归用例。
- `node --test src/util/*.test.js`：27/27 通过。
- `npm run lint`：通过。
- `node --check src/util/automation/bossSnapshotCollector.js`、`git diff --check`：通过。
- 本轮只改 Web SPA，未改 Electron 主进程或 preload，未执行 Web/Electron build。真实 BOSS 页面仍需重新加载 SPA 后手动采集验证。

### 追加：iframe 内点击打开“更多”菜单

- 用户在独立指纹浏览器复测后确认 BOSS 当前职位列表位于同源 iframe，顶层页面直接查询 `.job-item-container` 返回空；脚本在 iframe 内定位后可以打开“更多”下拉，并看到“剩余权益”。
- 原实现虽然能扫描 iframe DOM，但 hover 坐标只使用 iframe 内元素的 `getBoundingClientRect()`，没有叠加 iframe 在顶层视口中的偏移；同时当前 BOSS 的“更多”入口需要点击才能稳定打开，单独发送 hover 不可靠。
- `bossSnapshotCollector.js` 的触发器定位增加循环叠加 `frameElement.getBoundingClientRect()`，返回顶层视口坐标后再发送 hover。
- 购买职位权益主路径改为 `clickOnTab`：在固定 BOSS `tabId` 的 iframe 内对已标记 `.more-operate` 发送可信点击，等待弹层出现后定位 `li/[role=menuitem]` 的“剩余权益”。click 未打开时才使用修正后的 iframe 坐标做 CDP hover 兜底。
- 最终失败时新增 `[BOSS采集] action menu diagnostic`，输出标题计数、点击命中元素、`pointerInsideTrigger`、popover `open`、iframe 内“剩余权益”节点数量和矩形，便于客户端控制台直接定位。
- `src/util/bossJobActionTarget.test.js` 增加同源 iframe 坐标偏移用例，并保持 `.more-operate`、`li.job-operate-item` 和 CDP hover 回归覆盖。
- `node --test src/util/*.test.js`：28/28 通过。
- `npm run lint`：通过。
- 用户明确要求后续不执行 build，本轮未运行 Web 或 Electron build；Electron 客户端内完整采集仍需重新加载 SPA 后真机验证。

### 追加：购买职位同时保留查看和沟通权益

- 用户核对实际快照后指出，职位权益虽然原始 `jobDayUsedPrivilegeList` 同时包含查看和沟通，但归一化对象只提供了 `communicationPrivilege` 便捷字段，下游容易只拿到沟通数据。
- `normalizeBossPurchasedJobPrivilegesResponse` 新增 `viewPrivilege`，按“今日消耗查看权益”或 `icon_view` 匹配，与 `communicationPrivilege` 并列保留。
- `aiRecruitChannelStatePayload` 的账号查看额度写入 `snapshot.account.channelExt.boss.accountPrivileges.viewQuota`，职位查看额度写入 `jobs[].channelExt.boss.viewQuota`；账号沟通额度继续使用通用 `communicationQuotaTotal/Used/Remaining`，职位沟通额度继续使用 `jobPrivilegeCount/UsedCount/channelRemainingCount`。
- 渠道状态构造对旧本地快照增加 `jobDayUsedPrivilegeList` 回退匹配，不要求用户先重新采集才能生成查看额度。
- 真实快照中权益 `positionName` 为“竞招职位-产品经理”，职位列表为“产品经理”；渠道状态关联增加展示前缀归一化，避免职位级查看和沟通权益同时变成空值。
- 设置页手动采集控制台表格增加“查看权益”列，统一 `[BOSS采集]` 日志前缀不变。
- `node --test src/util/*.test.js`：37/37 通过。
- `npm run lint`：通过；按用户要求未执行 build。

### 追加：恢复自动采集并关闭手动入口

- 用户明确说明，关闭自动采集、只保留手动触发仅是调试阶段策略，用于降低 BOSS 检测风险和验证采集流程；调试通过后的最终产品行为是开启自动采集和自动同步，并关闭手动采集入口。
- `src/layouts/MainLayout.vue` 在 Electron 客户端启动 `startAiRecruitChannelSync(store)`；BOSS 登录态首次变为有效时，由 `src/util/aiRecruitChannelSync.js` 调用 `ensureBossSnapshot(store, { force: true, reason: "boss_login_auto" })`，不依赖客户端会话先行建立。
- 自动同步保留登录态上报、采集后全量 `channel-state` 上报和快照变化同步；设置页不再存在 `settings_manual_collection` 触发路径。
- `src/components/clients/SettingsModal.vue` 移除 BOSS 手动采集卡片、按钮、测试状态、控制台输出函数和相关样式，设置页不再暴露调试采集入口。
- `src/util/automation/bossSnapshotCollector.js` 保留 `ensureBossSnapshot` 自动调用入口，并将账号、职位、账号权益、购买职位权益、阶段状态和完整本地快照详情输出到 `[BOSS采集]` 控制台分组，避免移除手动按钮后丢失采集结果日志。
- `src/layouts/MainLayout.vue` 和采集器注释同步为登录态自动采集语义，默认调用原因改为 `unspecified`，自动链路继续显式传 `boss_login_auto`。
- 文档同步更新需求、ADR-004、架构、路线图、实施账本、变更日志和 AI 摘要索引。

验证：

- `rg` 检查：业务代码中不再存在 `bossSnapshotTestVisible`、`handleBossSnapshotTest` 或 `settings_manual_collection`；`ensureBossSnapshot` 仅由 `aiRecruitChannelSync` 自动链路调用。
- 根目录 `npm run lint`：通过。
- `node --test src/util/bossSnapshotNormalizer.test.js src/util/aiRecruitChannelState.test.js`：12/12 通过。
- 用户明确要求后续不执行 build，本轮未运行 Web 或 Electron build。
- 本轮只改 Web SPA 和文档，不需要重启 Electron；刷新远端 SPA 后可加载更新。

### 追加：修复客户端重启后未自动采集

- 用户重新打开客户端后没有看到自动采集。排查确认 `startAiRecruitChannelSync` 在登录态回调入口先检查 `hasSession(store)`，如果 AI 寻聘客户端会话尚未恢复就直接返回，导致 BOSS 登录态虽然有效但采集不会执行。
- 同时确认自动触发原先使用 `force: false`，如果本地已有 10 分钟内完整快照，会被 `isFreshSnapshot` 判定为新鲜并跳过，用户也看不到 BOSS 页签 RPA 操作。
- `src/util/aiRecruitChannelSync.js` 已把 BOSS 快照采集与客户端会话解耦：每个新的 BOSS 登录周期首次触发时先执行 `ensureBossSnapshot(..., { force: true, reason: "boss_login_auto" })`，没有客户端会话也先采集。
- 同一登录周期只自动采集一次；`clientSessionId` 随后建立时只上报登录态和已有快照，不会再次启动采集。BOSS 登出后重置登录周期，下次重新登录时再强制采集。
- 自动触发新增 `[BOSS采集] auto trigger reason=boss_login_auto session=...` 日志，便于确认触发时客户端会话是否已经建立。

验证：

- `npm run lint`：通过。
- `node --test src/util/*.test.js`：42/42 通过。
- `node --check src/util/aiRecruitChannelSync.js`、`node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 用户要求后续不执行 build，本轮未运行 Web 或 Electron build。
- 本次功能修复只改 Web SPA 和文档，刷新远端 SPA 即可加载；无需因本轮改动重新构建 Electron 主进程。

### 追加：临时关闭自动采集

- 用户要求先临时关闭自动采集。设置页手动入口继续保持关闭，因此当前不会自动触发 BOSS RPA，也没有手动触发入口。
- `src/util/aiRecruitChannelSync.js` 新增临时开关 `AUTO_BOSS_COLLECTION_ENABLED = false`。登录周期首次满足采集条件时不调用 `ensureBossSnapshot`，只输出 `[BOSS采集] skipped=auto_collection_disabled`。
- 登录态上报、已有本地快照读取、快照变化同步和渠道状态上报继续保留；关闭的仅是 BOSS 账号、职位和权益的自动采集动作。
- 恢复自动采集时，把该常量改为 `true` 即恢复“每个 BOSS 登录周期首次强制采集一次”的原逻辑。

验证：

- `npm run lint`：通过。
- `node --test src/util/*.test.js`：45/45 通过。
- 按用户要求未执行 build。

## 遗留

- 未使用真实 BOSS 登录账号验证自动采集下的账号权益入口、职位滚动加载、“更多”“剩余权益”弹层、后台页签 RPA 和蒙层最终视觉效果。
- 未验证账号切换、登录失效、采集超时、客户端退出和推荐任务并行运行时的真机行为。
- 已有渠道状态同步仍需继续验证失败重试、断线重连和后端字段最终契约。
- 购买职位权益当前只处理首个开放 `PURCHASED` 职位和接口首屏，需后端契约确认后再扩展。
- 本次无需更新长期项目记忆；结论已记录在需求、ADR、架构和数据模型中。
