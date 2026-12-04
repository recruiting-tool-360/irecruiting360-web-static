# BOSS 业务页菜单点击导航日志

日期：2026-12-03

维护者：huang218

需求：[055-boss-menu-click-navigation.md](../../requirements/huang218/055-boss-menu-click-navigation.md)

## 背景

用户要求 BOSS 权益采集和回复任务不再通过 URL 直达业务页：

- `/web/chat/user-center` 从顶部个人菜单进入。
- `/web/chat/job/list` 从左侧 `a[ka="menu-manager-job"]` 进入。
- `/web/chat/index` 从左侧 `a[ka="menu-im"]` 进入。

原实现分别使用 `openChannelUrl`、`tabs.loadUrl` 和 `automation.openOrActivate`。这些入口会
直接修改 BOSS 页签 URL，不经过 BOSS 自身路由菜单。

## 实现

新增 `src/util/automation/bossMenuNavigation.js`：

- 从 `window.api.tabs.list()` 优先选择 `role=boss-main` 的 BOSS 常驻主签，排除候选人详情签。
- 主签不存在时只启动现有 `bossWatcher`；仍不存在则以 `BOSS_MAIN_TAB_NOT_FOUND` 失败。
- 职位管理、消息和用户中心使用固定 `ka` 选择器。
- 用户中心先点击 `.nav-item.nav-logout .ui-dropmenu-label`，等待
  `[ka="menu_dropdown_usecenter"]` 可见后点击。
- 导航就绪同时检查页签 URL、document URL、loading、readyState、body 和关键 DOM。
- 主签初始加载期间，页面探测失败会清空上一轮探测结果，避免点击阶段误用过期菜单状态。
- `force=true` 时，已在目标页也先点击中间业务页再返回目标页，确保接口重新请求。
- 全程不调用 `tabs.loadUrl`、`openOrActivate` 或业务 URL 导航。

`src/util/automation/bossSnapshotCollector.js`：

- 删除 `openChannelUrl` 用户中心直达和 `navigateBossTab`。
- 采集开始只调用 `ensureBossMainTab()`。
- 账号阶段先监听 `/wapi/zpboss/h5/chat/config`，再通过个人菜单点击用户中心。
- 职位阶段和购买权益恢复先监听职位接口，再通过职位管理菜单进入。
- 采集失败、取消和成功收尾都通过职位管理菜单恢复列表。

`src/util/automation/bossReplyScanner.js`：

- 删除消息页 URL 常量和 `openOrActivate` 调用。
- 先复用 BOSS 常驻主签，再点击 `a[ka="menu-im"]` 进入 `/web/chat/index`。
- 保留原有页签 URL、document URL、loading 和聊天 DOM 四重就绪检查。
- BOSS 页签仍在后台真实渲染，不切换 active 页签。

## 验证

```bash
node --test src/util/bossMenuNavigation.test.js src/util/bossSnapshotCollectionTimeout.test.js src/util/bossJobActionTarget.test.js
```

结果：32 个测试通过，0 失败。

```bash
npx eslint src/util/automation/bossMenuNavigation.js src/util/bossMenuNavigation.test.js src/util/automation/bossSnapshotCollector.js src/util/automation/bossReplyScanner.js
node --check src/util/automation/bossMenuNavigation.js
node --check src/util/automation/bossSnapshotCollector.js
node --check src/util/automation/bossReplyScanner.js
git diff --check
```

结果：目标 ESLint、三个文件语法检查和差异检查通过。

```bash
node --test src/util/*.test.js
npm run lint
npm run build
```

结果：全量 271 个 Node 测试通过，0 失败；根目录 lint 0 error；Web SPA build 成功。
构建保留仓库既有 CSS、browserslist 和大 chunk warning。

## 未验证

- 尚未重启 Electron 并使用真实 BOSS 账号验证顶部个人菜单展开、用户中心接口刷新和职位列表接口刷新。
- 尚未验证回复任务点击消息菜单后，真实 BOSS 后台页签的 URL、聊天壳层和候选人列表加载耗时。
- 尚未验证 BOSS `ka` 菜单在当前账号所有页面变体中都存在。
- 本地测试不能替代真实 BOSS 页面与风控环境验证。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
