# BOSS 菜单点击导航

最后更新：2026-12-03

状态：已实现待真实 Electron/BOSS 复测

## 背景

BOSS 权益采集和回复任务原先分别通过 `openChannelUrl`、`automation.openOrActivate` 或
`tabs.loadUrl` 直达 `/web/chat/user-center`、`/web/chat/job/list` 和 `/web/chat/index`。
这些 URL 跳转会绕过 BOSS 自身的菜单交互，且与真实用户从页面进入业务模块的路径不一致，
也不利于后续风控收敛。

真实 BOSS DOM 已确认稳定入口：

- 左侧职位管理：`a[ka="menu-manager-job"]`
- 左侧消息：`a[ka="menu-im"]`
- 顶部个人菜单：`.nav-item.nav-logout .ui-dropmenu-label`
- 用户中心：`[ka="menu_dropdown_usecenter"]`

## 目标

- 权益采集复用登录监视创建的 BOSS 主签，不再通过业务 URL 打开或导航。
- 职位管理、消息和用户中心全部通过真实菜单点击进入。
- 点击目标菜单前保持接口监听先建立、再点击、后等待响应的顺序。
- 导航完成必须同时校验页签实际 URL、页面 URL、文档 readyState 和目标页面关键 DOM。
- 当前已在目标页但需要重新触发接口时，先点击另一个业务菜单，再点击目标菜单返回。
- 菜单缺失、不可见或 URL 未在超时内命中时返回稳定错误码，不回退 URL 导航。
- 回复任务继续在背景 BOSS 主签执行，不激活页签。

## 非目标

- 不修改 BOSS 登录监视创建初始主签的机制。
- 不新增或修改 BOSS 业务接口。
- 不修改候选人扫描、回复动作、权益解析和评分导入逻辑。
- 不通过修改 DOM 样式或伪造菜单事件绕过 BOSS 页面。
- 不新增数据库表、字段、索引、唯一键或迁移。

## 实现

1. 新增 `bossMenuNavigation.js`，统一查找 `channel=boss` 且非候选人详情的常驻主签。
2. 主签不存在时只尝试启动现有 `bossWatcher` 创建常驻页签；仍不存在时以
   `BOSS_MAIN_TAB_NOT_FOUND` 失败，不直接加载目标业务 URL。
3. 职位管理和消息页分别点击左侧菜单入口，用户中心先点击顶部个人菜单，再点击
   `menu_dropdown_usecenter`。
4. 菜单点击前轮询入口可见性，避免 BOSS 主签尚在加载时过早失败；用户中心下拉存在动画或
   hover 差异时使用真实 hover 作为一次兜底点击。单次页面探测失败时清空上一轮探测结果，
   避免主签初始加载期间误用旧菜单状态。
5. 点击后轮询页签 URL、页面 URL、loading、readyState、body 和关键 DOM。
6. 需要新一轮接口时，按目标选择中间页：职位管理经消息页返回，消息和用户中心经职位管理
   返回，确保目标菜单产生真实路由切换。
7. 权益采集的账号接口和职位接口监听都在菜单点击前建立；采集收尾也通过职位管理菜单返回。
8. 回复任务先复用常驻主签并点击消息菜单，再进入原有 URL/DOM 双重就绪检查、职位切换和
   候选人扫描。

## 验收

- [x] 权益采集不再调用 `openChannelUrl` 直达用户中心。
- [x] 权益采集不再调用 `tabs.loadUrl` 进入职位列表。
- [x] 回复任务不再调用 `openOrActivate` 进入消息页。
- [x] 用户中心使用顶部个人菜单与 `menu_dropdown_usecenter`。
- [x] 职位管理使用 `menu-manager-job`，消息使用 `menu-im`。
- [x] 导航结果同时校验页签 URL、document URL、loading、readyState 和关键 DOM。
- [x] 已在目标页但需要刷新接口时，通过中间业务菜单返回目标页。
- [x] 菜单入口或路由未就绪时稳定失败，不回退 URL 导航。
- [x] 菜单导航定向 5 个、相关 BOSS 回归 32 个、`src/util/*.test.js` 全量 271 个 Node 测试通过。
- [x] 根目录 lint 0 error，目标 ESLint、语法检查和 `git diff --check` 通过。
- [x] Web SPA build 成功；保留仓库既有 CSS、browserslist 和大 chunk warning。
- [ ] 在真实 Electron/BOSS 中验证职位管理、消息、用户中心三种菜单导航及接口触发。

## 风险与回滚

- BOSS 菜单属性 `ka` 是当前稳定入口；若改版移除该属性，任务会失败关闭，需要重新采集 DOM。
- 用户中心依赖个人菜单展开；菜单动画或 hover 行为变化时优先走一次真实 hover 兜底，仍不成功
  则停止本轮，不直接改 URL。
- 通过中间页强制刷新会增加一次菜单切换和对应页面请求，但能避免点击当前路由后接口不重发。
- 回滚可恢复权益采集使用 `openChannelUrl`、回复任务使用 `openOrActivate`；不涉及数据契约或
  发布顺序。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
