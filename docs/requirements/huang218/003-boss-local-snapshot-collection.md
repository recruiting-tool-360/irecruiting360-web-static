# 003 BOSS 本地快照采集

最后更新：2026-12-03

状态：进行中（BOSS 自动采集仍由临时开关关闭；Electron 设置页可手动触发；职位分页内联购买权益、权益点击安全、权益抽屉关闭、页面遮罩恢复和弱网分段超时已实现，真实账号完整采集已验证，内联分页和抽屉真机复测、弱网恢复及后端联调待验证）

## 背景

V2.1 技术方案要求桌面端采集账号、公司、完整职位列表、账号权益和单独购买职位权益。前端先具备独立可验证的数据采集能力，并避免继续依赖主动请求 BOSS 业务接口的旧职位抓取路径。当前仍通过代码开关关闭 BOSS 登录后的自动采集，同时在 Electron 设置页恢复手动触发入口，便于用户按需刷新本地快照。已有本地快照和渠道状态同步不受影响。采集仍复用现有 BOSS 页签打开能力，在 BOSS 主签执行 RPA，不操作 i快招页面。

联调发现 BOSS 登录态变化后，前端会在账号和公司身份尚未采集时立即发送 `channel-state`。后端要求 `LOGGED_IN` 携带 `externalUserId/externalCompanyId`，因此请求返回 `CHANNEL_IDENTITY_REQUIRED`，并被前端保留为登录态待重试，形成每 30 秒一次的空请求。登录成功不再等同于可上报渠道身份，必须等待当前登录周期完整快照。

2026-11-27 真机日志中 `paid/detail` 阶段超时后，BOSS 主签停在职位详情页。代码核对确认点击链路存在两处危险回退：找不到 `.more-operate` 时会退到职位操作容器，找不到“剩余权益”时会退到“更多”；此外找到权益入口后还有一次全文“剩余权益”二次点击。它们都可能让点击落到职位卡片或触发非预期导航，不能作为采集兜底保留。

2026-11-28 真机日志确认，点击“剩余权益”成功后 BOSS 主页面会创建一个全屏 `div.iframe-box-shade`。该遮罩不会随菜单关闭或 Esc 自动消失，导致后续账号权益入口被覆盖，CDP 正确返回 `ELEMENT_OCCLUDED`。此外，采集成功时顶层 URL 可能仍是 `/web/chat/job/list`，但 DOM 中已有残留遮罩，因此页面恢复不能只判断 URL。

2026-12-03 用户截图确认，账号权益和职位权益接口返回后右侧 H5 抽屉保持打开，真实关闭动作是点击抽屉左侧的 `.iframe-box-shade`。采集流程需要在每次权益归一化后执行该关闭动作，并以 iframe 与遮罩同时消失作为成功条件。

2026-12-03 用户指出旧流程在完整职位分页结束后又强制重新进入职位列表，额外等待一次 `/job/data/list`。流程现改为每页响应后先检查当前页是否存在开放购买职位，命中后只触发一次购买权益，再继续分页；正常路径不再二次进入职位列表。

严格点击复测出现 `ELEMENT_CHANGED_BEFORE_RELEASE` 后，路由仍停留在职位列表，说明安全取消已经生效，但单次 UI 不稳定会让整个购买权益阶段失败。该异常现允许在当前页重新定位同一职位并再次点击“剩余权益”；已经进入接口等待的请求仍不得重复触发。

## 目标

- 在 Electron 客户端中采集 BOSS 当前账号、公司、品牌、完整职位列表、账号权益和购买职位权益。
- 桌面端首次检测到 BOSS 已登录且渠道启用时自动采集，本登录周期仅自动触发一次。
- AI 寻聘客户端会话可用后，BOSS 退出登录即时上报退出态；BOSS 登录成功只在当前登录周期完整快照可用后上报，不发送空身份登录态。
- 所有 BOSS 业务接口均先建立 `siteNetwork.waitForResponse` 监听，再由页面导航或点击触发。
- 将白名单字段归一化后写入 `BossData`，持久化到本地 `localStorage`，为后续后端接口接入提供稳定数据源。
- 本地 `BossData` 保留 BOSS 返回的全部职位用于核对；构造 `channel-state` 时仅上报 `OPEN` 职位，`NOT_OPEN/UNKNOWN` 不进入后端职位快照。
- 保留现有 `BossData.jobList` 兼容字段，避免破坏职位下拉和已有页面读取。
- 在 Electron 客户端设置页恢复 BOSS 手动采集入口，浏览器模式不展示。
- 自动采集完成后将账号、职位和权益输出到 i快招控制台，统一使用 `[BOSS采集]` 前缀，便于过滤完整采集链路。
- 控制台分别输出账号权益明细、职位与权益对照表和采集完成后的完整快照集合；`ACCOUNT_POOL` 职位明确显示使用账号共享查看/沟通权益，`PURCHASED` 职位显示职位级权益，并说明 `paid/detail` 是否触发。
- 权益目标职位统一按 `OPEN && (PURCHASED || ACCOUNT_POOL)` 筛选；`ACCOUNT_POOL` 直接关联账号级查看/沟通权益，存在 `PURCHASED` 时只选一个职位执行一次“更多 → 剩余权益”，由该响应返回全部购买职位权益。
- 职位分页和购买职位权益在同一轮页面扫描中完成：每页接口响应后先检查开放 `PURCHASED` 职位，首次命中即触发一次 `/paid/detail`，未命中才继续下一页。
- 自动采集复用登录监视已创建的 BOSS 常驻主签，不切换当前 active 页签；用户中心和职位管理均通过真实菜单点击进入，采集器只使用该 BOSS `tabId`。
- 采集期间显示“正在查看渠道权益”蒙层，只覆盖 BOSS 渠道；用户停留 i快招时蒙层不打扰主页，切到 BOSS 时阻止同步操作。
- 采集开始和结束后都保持用户当前 active 页签；i快招主页不导航、不滚动、不点击。
- 购买职位权益只允许点击卡片内真实 `.more-operate` 和精确匹配的“剩余权益”；点击坐标被其它 DOM 覆盖时必须失败关闭，不得回退点击职位卡片、容器或“更多”。
- “剩余权益”最多尝试两次。首次发生定位、可信点击或菜单等当前页可恢复异常后，直接在当前职位列表页重新定位职位和菜单；路由离开职位列表、接口等待超时、响应解析失败或采集取消不得重试点击。
- 购买职位权益响应归一化后先点击左侧遮罩关闭抽屉，再恢复职位列表并确认遮罩消失；关闭失败不发继续执行账号权益，也不通过放宽 `ELEMENT_OCCLUDED` 绕过可信点击保护。
- 职位权益和账号权益接口归一化后，在抽屉左侧安全区点击 `.iframe-box-shade` 关闭抽屉；找不到安全点或关闭后 iframe/遮罩仍可见时，当前权益阶段失败。
- 采集失败或部分成功时，BOSS 主签即使顶层 URL 仍显示职位列表，也要重新加载 `/web/chat/job/list`，清除可能的 iframe 详情页或残留弹层。
- 采集成功结束时同时检查顶层 URL 和 DOM 遮罩；URL 已回到职位列表但仍存在可见、可交互的全屏遮罩时，也必须通过菜单重新进入职位列表完成复位。
- 职位列表通过 BOSS iframe 内 `bzl-pagination` 的真实下一页按钮逐页采集；完整合并数等于 `totalSize` 后才能作为完整身份快照上报。

## 范围

- 扩展 Electron BOSS 接口 matcher；不新增快照专用视口 IPC，复用现有 BOSS 单例页签打开和激活能力。
- 新增 BOSS 账号、职位和权益纯函数归一化模块及 `node --test` 单元测试。
- 新增 BOSS 本地快照采集器，编排账号、完整职位列表、账号权益和购买职位权益采集。
- 扩展 `BossData` 状态和持久化白名单，由 AI 寻聘渠道同步流程在 BOSS 登录后触发采集。
- 恢复“AI 寻聘配置 → BOSS 权益采集”中的手动按钮、采集状态、最近成功时间和结果提示。

## 非目标

- 不新增或调整 V2.1 后端字段契约、`session/open`、心跳和失败重试方案；沿用现有客户端会话与渠道状态同步实现。
- 不实现招聘侧职位投影同步。
- 不主动 fetch BOSS 职位、账号或权益接口，不把 `universalRequest` 作为采集兜底。
- 不新增任务执行、搜索、回复或权益分配业务。
- 不改造 BOSS 页面 UI，不向用户展示完整本地快照管理页面。

## 数据边界

- 账号仅保存 `externalUserId/displayName/externalCompanyId/externalCompanyName/brandId/brandName/userTitle/capturedAt`。
- 职位保留现有下拉兼容字段，并增加 `externalJobId/normalizedJobStatus/rightsSource/rawRightsSource/rightsH5Url/rightsPagePath`；同时保留 BOSS 职位列表自然返回的 `experienceName/degreeName/jobTypeName/viewCount/contactCount/interestCount/remainDays`，用于核对 VIP 创建职位的业务指标。
- 本地快照不裁剪职位状态；`channel-state.snapshot.jobs` 只包含 `normalizedJobStatus=OPEN` 且具有 `externalJobId` 的职位，关闭和未知状态职位不得传给招聘侧。
- 账号权益按 `countType=1/2/4/7` 归一化，保留原文和解析后的已用量、总量、剩余量。
- 购买职位权益保存 `positionName/jobStatus/jobPriceTypeDescList/jobDayUsedPrivilegeList/jobDetailUrl`，并单独保留 `viewPrivilege` 和 `communicationPrivilege` 两个归一化入口；一次 `/paid/detail` 响应保存全部购买职位权益，不按职位重复触发。
- 不持久化完整 `/chat/config` 响应、`viewRightsUrl`、Cookie、Token、密码、盐、生日、头像原图或其他非白名单字段。
- 分阶段失败不得覆盖最近一次成功值；本地快照可标记为 `PARTIAL`，但不能作为后端严格自动执行依据。

## 采集编排

1. 复用登录监视已创建的 BOSS 常驻主签，校验 `tabId` 存在且当前 active 页签未被切换；先点击顶部 `.nav-item.nav-logout .ui-dropmenu-label`，再点击 `[ka="menu_dropdown_usecenter"]` 进入用户中心，不通过 URL 直达。
2. 先监听 `/wapi/zpboss/h5/chat/config`，等待目标路由、顶层文档 `readyState`、`body` 和关键页头 DOM 就绪后，再单独等待账号接口响应，提取并校验账号与公司信息。账号阶段失败立即停止本轮后续职位和权益阶段。
3. 先监听 `/wapi/zpjob/job/data/list`，再导航 `/web/chat/job/list`；页面就绪后才开始接口响应预算。首屏之后读取同源 iframe 内 `bzl-pagination` 的 open shadow root：按 `part="next"` 定位下一页，识别原生 `disabled`、`pagination__arrow--disabled` 和 `aria-disabled`；每次点击前重新监听职位接口，点击后等待自然响应，按 `externalJobId` 去重并校验页码递增。每页合并后，若 `hasMore=false` 或累计职位数已达到 `totalSize`，立即停止翻页；第一页已完整时不探测分页器。最终按 `totalSize` 校验完整职位数，一致时返回 `complete=true`。职位阶段失败或职位列表不完整时，不得使用本地旧职位快照继续权益点击。
4. 每页 `/wapi/zpjob/job/data/list` 响应并归一化后，先筛选当前页 `OPEN && PURCHASED` 职位。当前页没有购买职位时继续原有下一页逻辑；首次命中时只选择当前页第一个购买职位作为入口，先监听 `/wapi/zpblock/privilege/paid/detail`，再按职位文本定位职位卡片和右侧 `.more-operate` 操作触发器。职位列表位于 BOSS 同源 iframe 时，计算触发器坐标和点击元素都必须带上 iframe 偏移。先通过同进程 CDP 点击“更多”打开弹层，再精确定位“剩余权益”并只点击一次；click 未打开时才对 iframe 内的触发器做 hover 兜底。`.job-operate-wrapper`、`.operate-popover` 不得作为触发器，“更多”不得作为权益入口。操作入口同时匹配按钮、链接、`li` 和 `role=menuitem`，兼容 BOSS 当前 `ul.job-operate-container > li.job-operate-item` 弹层结构。该接口一次响应包含全部购买职位权益，命中后后续页不再重复选择其它购买职位。UI/DOM/点击类失败最多在当前页尝试两次；路由离开职位列表直接失败，不回到第一页。`API_TIMEOUT`、响应空体、归一化失败、取消和身份异常直接失败，不重复点击。
5. 购买权益响应归一化后，识别 `iframe[src*="/vip/paid_rights_use"]` 和当前抽屉遮罩，点击抽屉左侧安全遮罩关闭；要求 iframe 与遮罩在 3 秒内消失。关闭成功后继续当前分页，不重新进入职位列表。全部职位页完成后，再监听 `/wapi/zpblock/privilege/my/detail`，从职位列表或用户中心触发页头“账号权益”。账号权益响应归一化后，同样识别 `iframe[src*="/vip/privilege/boss"]` 并点击左侧安全遮罩关闭。
6. 所有导航、iframe 探测和点击只传 BOSS `tabId`，分页点击通过 BOSS 页签内 `bzl-pagination >>> ...` 深度选择器执行，不调用 i快招主页的页面执行能力。
7. 汇总分阶段状态、采集时间、完成状态和版本信息后写入 `BossData`。`SUCCESS` 时在主签偏离职位列表或 DOM 仍有可见遮罩时通过菜单恢复列表；`PARTIAL/FAILED/canceled` 时通过职位管理菜单强制重新进入职位列表，再关闭采集蒙层并保持用户当前 active 页签。

## 分步日志

- 每次快照采集的触发、页签准备、账号、完整职位、单独职位权益、账号权益、快照提交、页面恢复和超时收尾统一输出结构化日志。
- 格式为 `[BOSS采集] step=<step> phase=<START|SUCCESS|FAILED|SKIP|REUSE|CANCELED>`，结构化参数随后输出；控制台过滤 `[BOSS采集] step=` 即可按时间还原整条链路。
- 顶层阶段使用 `account/jobs/purchasedJobPrivileges/accountPrivileges`，子步骤使用点分命名，例如 `account.listen_config`、`jobs.wait_page_response`、`purchased.click_remaining_rights`、`purchased.close_rights_drawer`、`purchased.retry_same_page`、`accountPrivileges.wait_page_settle`、`accountPrivileges.wait_detail_response`、`collection.restore_job_list`。
- 每个子步骤记录开始和结束；失败日志包含稳定错误码、错误消息和已耗时，点击步骤额外记录职位名称、选择器或动作文本及当前尝试次数，接口步骤额外记录 API 路径、超时和允许路由。重试使用 `purchased.collect_attempt` 记录失败分类，并用 `purchased.retry_same_page` 记录当前页重新定位。
- 现有 `[BOSS采集] stage=... failed`、分页摘要、权益目标和完整快照日志继续保留，结构化日志只增强阶段定位，不替换既有诊断信息。

## 验收

- 单元测试覆盖账号白名单与身份一致性、职位状态和权益来源映射、`ba.uid` 校验、账号权益数量解析、购买职位查看/沟通权益解析与旧快照回退、职位分页去重、`.more-operate` 触发器定位、同源 iframe 坐标偏移、CDP hover 兜底和弹层 `li` 权益入口定位。
- 操作触发器不得回退到 `.job-operate-wrapper` 或 `.operate-popover`；“剩余权益”缺失时不得把“更多”当作权益入口，必须返回目标未找到错误。
- CDP 点击前必须调用 `elementFromPoint` 检查实际命中节点；目标被祖先或其它节点覆盖时返回 `ELEMENT_OCCLUDED`，不得发送点击事件。后台页签未参与合成导致 `elementFromPoint` 返回空时只记录诊断，不把“无法取得命中结果”等同于已知遮挡；点击仍只能使用脚本已经精确标记的选择器。
- 权益入口在同一轮只选择一个购买职位；首次 UI 异常最多重试一次，成功或失败都不能在后续页换另一个购买职位重复触发。
- “剩余权益”点击必须在按下前和释放前命中同一目标；点击前持续不稳定时返回 `ELEMENT_NOT_STABLE`，按住后目标消失或被遮挡时返回 `ELEMENT_CHANGED_BEFORE_RELEASE/ELEMENT_OCCLUDED`。菜单动画造成的正常位移应跟随目标新中心并再次校验，命中成功后才释放，不得向下层职位卡片发送正常释放。
- “剩余权益”首次发生定位、点击命中或菜单异常时允许当前页重试一次；第二次必须重新定位，不复用第一次的 DOM 标记。`PURCHASED_PRIVILEGES_ROUTE_CHANGED/API_TIMEOUT/API_BODY_EMPTY/API_HTTP_ERROR/MISSING_ZP_DATA/PURCHASED_PRIVILEGES_TARGET_INVALID/COLLECTION_ABORTED` 不进入重试。
- 购买权益点击后离开职位列表时立即失败并跳过账号权益阶段。
- 只有 `snapshotStatus=SUCCESS` 的完整快照允许进入 `channel-state` 全量上报，`PARTIAL/FAILED/IDLE` 均不得上传。
- 购买职位权益成功后必须关闭右侧抽屉并清除 BOSS 全屏遮罩，然后继续当前分页；`div.iframe-box-shade` 可见且可交互时不得继续翻页或点击账号权益。
- 两类权益归一化后必须尝试点击抽屉左侧遮罩；点击坐标必须精确命中 `.iframe-box-shade`，成功条件是权益 iframe 和遮罩同时消失。
- 成功采集也不能仅凭顶层 URL 判断页面已复位；DOM 仍有遮罩时必须重载职位列表，最终遮罩计数为 0。
- 权益目标筛选只保留 `OPEN + PURCHASED` 与 `OPEN + ACCOUNT_POOL`；存在多个开放 `PURCHASED` 职位时也只用一个职位触发一次 `/paid/detail`，保存响应中的全部购买职位权益；`ACCOUNT_POOL` 不执行“剩余权益”点击。
- `channel-state` 职位筛选只保留 `OPEN`；本地快照中的 `NOT_OPEN/UNKNOWN` 职位仍可在控制台查看，但不得出现在后端请求的 `snapshot.jobs` 中。
- 自动职位抓取链路不再调用 `fetchBossJobList` 或 `universalRequest`。
- 开关关闭时，BOSS 登录态有效也不能触发快照采集，并输出 `[BOSS采集] skipped=auto_collection_disabled`。
- AI 寻聘客户端会话建立只负责后续渠道状态上报，不会因此重复触发新的采集。
- BOSS 已登录但尚未完成当前登录周期采集时，不调用 `channel-state`，也不会建立 30 秒重试；会话心跳仍按 10 秒上报。
- BOSS 退出登录且存在客户端会话时允许发送不携带快照的 `NOT_LOGGED_IN`，不要求账号或公司身份。
- 完整快照上报前必须同时具备账号、公司、完整职位列表和账号权益；账号或公司切换后不得复用旧登录周期的快照。
- Electron 设置页展示 BOSS 手动采集入口；BOSS 未登录、任务执行中或已有采集任务运行时按钮不可用。
- 手动触发使用 `ensureBossSnapshot(store, { force: true, reason: 'settings_manual_collection' })`，不新增主动请求 BOSS 接口的链路。
- 手动采集成功、部分成功、跳过和失败时给出不同提示；采集期间禁止保存渠道与工作时段配置。
- 采集成功时旧 `getBossJobList` 仍可读取标准化职位，账号和两类权益可从新增 getter 读取。
- 自动采集开关恢复为 `true` 后，采集完成时打印采集结果、阶段状态、账号、职位和两类权益，日志统一带 `[BOSS采集]` 前缀。
- 自动采集开关恢复为 `true` 后，采集触发时 BOSS 页签在后台打开或复用，active 页签不发生切换；采集期间的页面操作只落在 BOSS `tabId`。
- 采集期间显示“正在查看渠道权益”蒙层，且只覆盖 BOSS 渠道；采集结束后蒙层关闭。
- 当前自动采集关闭时，登录态和会话建立都不能触发 BOSS 页签 RPA；快照变化仍可自动同步已有数据。
- 职位分页按 `hasMore` 和累计数达到 `totalSize` 两个终止条件采集；第一页已等于总数时不得再探测或点击下一页。全部职位合并数等于 `totalSize` 时标记 `jobsComplete=true`。页码不推进、空页仍 `hasMore`、页数超过 50 或最终总数不一致时失败关闭或保留 `PARTIAL`，不得上报完整登录身份快照。
- `node --test src/util/*.test.js`、根目录 lint、Electron typecheck/lint 按实际结果记录；本轮按要求不执行 build。
- 真实 BOSS 页面和登录切换需单独做真机验证；本地单元测试和构建不能替代该结论。

## 实现方案

- 在 `TabManager` 补充三个 BOSS matcher，复用现有 BOSS 单例页签和 `recruit:openSiteWindow`。
- `bossSnapshotNormalizer.js` 负责纯函数解析、白名单提取、枚举映射和分页合并。
- `bossSnapshotCollector.js` 负责前置条件、监听顺序、页面操作、超时、分阶段状态和单飞去重。
- `MainLayout` 启动 BOSS 常驻登录态监视和 `startAiRecruitChannelSync`。
- `aiRecruitChannelSync.js` 保留自动采集调用实现，但当前 `AUTO_BOSS_COLLECTION_ENABLED = true`，首次登录检测调用 `ensureBossSnapshot`。
- `bossSnapshotCollector.js` 复用 BOSS 常驻主签，通过菜单点击进入用户中心、职位管理和消息页；任务内部不使用 `openChannelUrl`、`openOrActivate` 或 `tabs.loadUrl` 直达业务页，结束时输出 `[BOSS采集]` 详情日志。
- `SettingsModal` 在 Electron 客户端展示 BOSS 手动采集卡片，读取 `BossData.collecting/snapshotStatus/lastCollectedAt` 展示状态，并调用 `ensureBossSnapshot` 强制刷新。

## 实施结果

2026-11-23 已完成以下本地实现：

- Electron BOSS matcher 已覆盖账号、职位、账号权益和购买职位权益接口。
- 采集器复用现有 BOSS 单例页签打开能力，以 background 模式打开并校验 BOSS `tabId` 后执行导航、iframe 探测和点击；分页由 `bzl-pagination` 的 `part="next"` 按钮驱动，不再新增快照专用视口开始/结束 IPC，也不切换当前 active 页签。
- 采集期间通过现有 automation overlay 显示“正在查看渠道权益”，只覆盖 BOSS 渠道，并在完成、失败或超时后关闭。
- 购买职位权益入口最终确认位于 BOSS 同源 iframe。采集器先按职位文本定位右侧 `.more-operate`，通过 `clickOnTab` 在同一 BOSS `tabId` 的 iframe 内发送可信点击打开弹层；click 未命中时才用带 iframe 偏移的 CDP hover 兜底，随后轮询查找“剩余权益”。操作入口支持 `li` 和 `role=menuitem`，修复后台页签菜单不出现、iframe 坐标缺失和 `li.job-operate-item` 无法命中的问题。
- 购买职位权益归一化同时保留 `viewPrivilege` 和 `communicationPrivilege`；渠道状态 payload 在账号 `channelExt.boss.accountPrivileges.viewQuota` 和职位 `channelExt.boss.viewQuota` 中保留查看额度，账号沟通额度继续使用通用 communicationQuota 字段。职位权益 `positionName` 允许带“竞招职位-/集招职位-”展示前缀，关联职位时先去除前缀再匹配。
- `bossSnapshotNormalizer.js` 已实现账号白名单、职位状态/权益来源映射、`ba.uid` 校验、分页合并、账号权益和购买职位权益归一化。
- `bossSnapshotCollector.js` 已实现自动采集、单飞、阶段状态、总超时取消、完整性校验和敏感字段排除。
- `BossData` 已保存本地快照并持久化白名单字段；旧 `getBossJobList` 继续兼容职位下拉。
- 调试阶段曾关闭自动采集并增加设置页手动按钮；后续恢复登录后自动采集并移除手动触发 UI。目前自动采集和设置页手动入口均已启用。
- `MainLayout` 启动 BOSS 常驻登录态监视和 AI 寻聘渠道同步；登录恢复由同步流程自动触发快照采集。
- 自动采集开关开启时，重新打开客户端或 BOSS 登录状态首次回填会按新的登录周期强制采集一次。
- 2026-11-23 曾移除 BOSS 手动采集按钮、测试状态和 `settings_manual_collection` 调用；2026-11-25 已恢复为正式手动入口。
- BOSS 采集器启动、阶段失败、分页、完成、异常、跳过和完整快照详情日志，统一使用 `[BOSS采集]` 标记。

2026-11-25 恢复设置页手动入口：

- `SettingsModal.vue` 在 `desktopClient` 为真时展示“BOSS 权益采集”区块；按钮根据 BOSS 登录态、运行中任务、采集任务状态和设置加载状态控制可用性。
- 手动触发复用现有 `ensureBossSnapshot` 单飞采集和 `settings_manual_collection` 原因标记，不新增 BOSS 主动请求链路，也不修改 Electron IPC。
- 采集过程中显示“采集中”并禁用重复触发和配置保存；完成后按 `SUCCESS/PARTIAL/skipped/FAILED` 分别提示，并继续由现有渠道同步监听处理可上报的新鲜完整快照。
- 此阶段仅恢复了手动采集；2026-12-14 已重新启用桌面端首次登录检测自动采集。

2026-11-25 修复未采集时的渠道状态请求：

- `aiRecruitChannelSync.js` 不再在 BOSS 登录成功事件中调用 `reportLoginOnly`；登录成功只等待本地快照变化，退出登录才立即上报 `NOT_LOGGED_IN`。
- 新增 `aiRecruitChannelSyncPolicy.js`，集中判断“退出可上报”和“当前登录周期完整快照可上报”两个门禁。
- `reportChannelState` 在发送前对 `LOGGED_IN` 再校验 `fullSnapshot=true` 以及账号、公司、完整职位和账号权益；其他调用点也无法发出空身份登录态。
- 重试状态由通用 `pendingLoginState` 收敛为 `pendingLogoutReport`，只重试实际发送失败的退出态或完整快照；缺失身份不属于网络失败，不进入 30 秒重试。
- `session/heartbeat` 保持会话建立后立即上报、之后每 10 秒一次的现有逻辑，不等待 BOSS 快照。

2026-11-25 恢复完整职位分页 RPA：

- 真实 DOM 已确认职位分页器位于 BOSS 同源 iframe，下一页为 `bzl-pagination.shadowRoot` 内 `button[part="next"]`；禁用态包含 `pagination__arrow--disabled`、原生 `disabled` 或 `aria-disabled="true"`。
- `cdpInputDispatcher.ts` 增加通用 `>>>` 深度选择器，支持在同源 iframe 内穿透 open shadow root；点击仍只作用于 BOSS `tabId`。
- `bossSnapshotCollector.js` 删除滚动容器猜测和 `scrollTop` 兜底，新增分页探针、按钮唯一标记、真实 CDP 点击和每页接口响应等待。
- 最多采集 50 页；`hasMore=false` 或累计职位数达到 `totalSize` 后停止翻页，最终合并职位数必须等于 `totalSize`。真实样本“共63个职位/每页20个”预期采集 4 页并返回 `complete=true`；只有一页且总数等于首页条数时不触发分页操作。
- `triggerJobListNextPage(tabId, mergedJobs, signal)` 的错误参数调用已修正为 `triggerJobListNextPage(tabId, signal)`，避免把职位数组当作取消信号。
- 完整职位集合现在继续用于购买职位权益入口筛选；没有购买职位时日志区分 `no_purchased_jobs` 和 `collected_pages_have_no_purchased_jobs`。
- 分页单测覆盖 iframe + shadow DOM、`page=1/totalSize=63/pageSize=20` 和 `pagination__arrow--disabled`。

2026-11-25 第一阶段曾暂时只采集第一页（已由分页 RPA 恢复）：

- 当时曾将 `JOB_LIST_PAGE_LIMIT` 设为 `1`，循环在首屏响应后结束，不再调用第二页滚轮和懒加载触发。
- 首页存在更多职位时输出 `[BOSS采集] jobs pagination paused pageLimit=1 ...`，职位阶段按成功处理并写入第一页数据，但返回 `complete=false`。
- 快照保留 `jobsComplete=false` 和 `PARTIAL` 状态；第一页数据可用于控制台和本地检查，渠道状态完整快照门禁不会把该数据上报为完整职位列表。
- 控制台“职位列表摘要”补充 `totalSize`，可以直接区分“已采集第一页条数”和 BOSS 返回的总职位数。
- 控制台账号权益改为可展开表格，展示 `countType`、权益名称、已用、总量、剩余和原始展示；职位表增加职位名称、城市、薪资、标准化/原始权益来源，并将账号共享权益标记为 `账号共享 已用/总量，剩余N`。表格属性名保持 `jobName/rightsSource/viewPrivilege` 等本地快照字段，界面标题和权益值可以使用中文。
- `[BOSS采集] 完整快照集合` 直接输出归一化后的账号、职位数组、账号权益、购买职位权益、`jobsComplete/totalSize`、阶段状态和版本字段；BOSS 采集日志不额外替换业务字段值，便于复制和核对完整采集结果。
- `aiRecruitChannelStatePayload.js` 在构造后端 payload 时过滤非开放职位；该裁剪不修改 `BossData` 或完整快照日志。
- 职位列表归一化补充 `experienceName/degreeName/jobTypeName/viewCount/contactCount/interestCount/remainDays`，控制台展示岗位条件以及“看过我/沟通过/感兴趣”数据。
- 购买职位权益摘要增加开放职位的 `accountPoolOpenJobCount`、`purchasedOpenJobCount` 和原因：没有 `PURCHASED` 职位时按完整/分页范围分别显示 `no_purchased_jobs` 或 `collected_pages_have_no_purchased_jobs`，避免把 `itemCount=0` 误判为账号没有查看或沟通权益。
- 该阶段保留的旧滚动翻页实现已在分页 RPA 中移除，避免继续依赖滚动容器猜测。

2026-11-25 修正权益目标职位选择：

- 新增统一权益目标筛选 `OPEN && (PURCHASED || ACCOUNT_POOL)`，不再把 `ACCOUNT_POOL` 排除在有效权益职位之外。
- `ACCOUNT_POOL` 职位继续使用账号级查看/沟通权益，不执行任何“剩余权益”操作。
- 只要完整职位集合中存在开放 `PURCHASED` 职位，就选第一个作为入口打开一次“更多 → 剩余权益”并采集 `/wapi/zpblock/privilege/paid/detail`；该响应一次返回全部购买职位权益，不逐职位重复操作。
- 日志新增 `rights targets total=... accountPool=... purchased=...`，可以直接确认两类目标职位数量和实际购买权益动作范围。

2026-11-27 修正 iframe 分页器滚动：

- BOSS 职位 iframe 的分页器存在但位于视口下方时，采集器先尝试向 BOSS tab 的 iframe 可见区域发送原生滚轮。
- 如果滚轮没有让分页器变为可见，则在同一个 BOSS tab 内通过同源 iframe + open shadow root 定位 `part="next"`，执行浏览器原生 `scrollIntoView` 回退；不使用 `scrollTop`，不操作 i快招页面。
- 每次滚动后重新探测，只有分页器 `visible=true` 且未禁用时才执行原有可信 CDP 点击。
- 日志新增 `jobs pagination scroll wheel`、`jobs pagination scrollIntoView` 和 `jobs pagination scroll result`，真实 VIP 账号仍需重新手动采集确认第 1/2 页合并 40 条职位。

2026-11-27 修复在线竞招职位权益上报：

- 真实快照中 `accountPrivileges.onlineCompetitiveJobs` 已正确包含 `countType=7` 的在线竞招职位权益，样例为 `used=3/total=3/remaining=0`。
- `aiRecruitChannelStatePayload.js` 读取 `onlineCompetitiveJobs`，并兼容 `byCountType["7"]` 回退；在 `snapshot.account.channelExt.boss.accountPrivileges.onlineCompetitiveJobQuota` 中上报 `usedCount/totalCount/remainingCount`。
- 招聘后端从同一路径读取 `onlineCompetitiveJobQuota`，招聘 AI 寻聘页面使用 `usedCount/totalCount` 展示在线竞招职位数量。此前客户端采集正确，但渠道状态未携带该字段，导致页面显示 `0/0`。
- `aiRecruitChannelState.test.js` 增加 `3/3/0` 账号权益夹具及 payload 断言，防止后续修改再次漏传。

2026-11-27 收紧购买职位权益点击并恢复 BOSS 列表：

- 用户提供的日志显示 `accountPrivileges` 成功，`purchasedJobPrivileges` 等待 `/wapi/zpblock/privilege/paid/detail` 超时；失败后 BOSS tab 内容进入职位详情。
- `buildFindBossJobOperationTriggerScript` 只接受 `.more-operate`，删除 `.job-operate-wrapper` 和 `.operate-popover` 回退，避免卡片容器被当作点击目标。
- `buildFindJobActionNearTitleScript` 只匹配精确“剩余权益”，删除“更多”回退；`collectPurchasedJobPrivileges` 校验动作文本并删除全文二次点击。
- `cdpInputDispatcher.ts` 在发送 CDP 鼠标事件前用 `elementFromPoint` 校验目标、后代、祖先、shadow host 和遮挡节点；该首版曾让 `ancestor/other/none` 都返回 `ELEMENT_OCCLUDED`，2026-11-28 已把 `none` 调整为诊断放行。日志输出命中标签、class 和文本摘要。
- 采集 `finally` 调用列表恢复：失败或部分成功强制重新加载 BOSS 职位列表，避免顶层 URL 未变但 iframe 已进入详情时无法复位。
- 新增 `.more-operate` 回退拒绝、“更多”误识别拒绝和 BOSS 列表 URL 判断单元测试。

2026-11-28 BOSS 全屏遮罩恢复（历史记录，购买权益入口后续调整为首屏分页内联）：

- 新增 `buildBossPageOverlayProbeScript()`，只把可见、非零尺寸、非隐藏且非 `pointer-events:none` 的 `div.iframe-box-shade` 视为阻塞遮罩。
- 购买职位权益成功后执行 `purchased.restore_job_list`，重新进入职位列表并等待职位接口响应；账号权益阶段先执行 `accountPrivileges.wait_page_settle`，遮罩超过接口超时仍未消失时返回 `BOSS_PAGE_OCCLUDED`。
- `restoreBossJobListPage()` 在采集收尾同时检查顶层 URL 和遮罩状态。即使成功状态且 URL 仍是 `/web/chat/job/list`，只要存在阻塞遮罩也会重载列表并等待清除。
- 保留原 `ELEMENT_OCCLUDED` 可信点击保护，不放宽遮挡命中判断。遮罩问题通过先恢复页面解决，而不是把被遮挡的点击当作可执行。
- 真实账号完整采集结果：账号、完整职位、购买职位权益和账号权益均成功，最终 `status=SUCCESS`、`errors=[]`；BOSS 回到 `/web/chat/job/list`，`shadeCount=0`，仅保留职位列表 iframe。

2026-11-28 继续收紧权益采集点击目标与路由守卫：

- 用户反馈上一轮修复后仍偶发跳转到发布职位页。现场 BOSS DOM 已确认账号权益入口为页头 `#header` 内的 `[ka="header_nav_rights"]`，发布职位是同一业务页面中的独立 `publish-btn`，两者没有语义关联，问题仍在点击目标、iframe 坐标或路由时序。
- 账号权益点击优先使用稳定属性 `[ka="header_nav_rights"]`，且只允许在 `#header` 范围内查找；精确文本只作为同一页头内的属性选择器失效回退，不再从整页任意 DOM 选择“账号权益”。
- 账号权益入口从职位列表页头触发，允许点击后正常进入 `/web/chat/user-center`；点击前只接受职位列表或用户中心，等待 `/my/detail` 期间也允许这两个路由，离开到发布职位等其它页面时立即以 `ACCOUNT_PRIVILEGES_ROUTE_CHANGED` 失败关闭。
- 购买职位权益等待 `/paid/detail` 期间同样持续校验 `/web/chat/job/list`；流程结束仍由采集器统一恢复职位列表。
- “剩余权益”先搜索已标记的 `.more-operate` 弹层作用域；当前作用域没有可见入口时继续搜索同一职位卡片，允许弹层内容被 BOSS 重绘或 portal 到卡片内其他位置，但仍不允许扩展到整页或“更多”触发器。
- `cdpInputDispatcher.ts` 对 iframe 目标新增父页面命中链校验。点击坐标必须依次命中每一层 iframe 宿主，最后再命中目标；任一层被父页面浮层、按钮或其它节点覆盖时返回 `ELEMENT_OCCLUDED`，不发送点击。
- 新增账号权益稳定入口优先、错误导航链接拒绝、职位卡片作用域回退、BOSS 路由判断和 iframe 目标相关定向测试。

2026-11-28 修复权益采集回归：

- 用户复测日志显示账号权益阶段在点击前报 `ACCOUNT_PRIVILEGES_PAGE_NOT_READY`，实际 URL 是 `/web/chat/job/list`；单职位权益阶段定位到 `产品经理` 的 `.more-operate` 后报 `ELEMENT_OCCLUDED hitTest=none`，没有看到“剩余权益”。
- 根因一是上一轮错误要求账号权益点击前必须已经处于用户中心，而采集职位后实际位于职位列表；合法入口链接 `/web/chat/user-center` 又被“拒绝任何跨路径导航”的规则拦截。
- 根因二是 iframe 命中链把父页面正常命中的 iframe 宿主当成错误目标，同时把后台页签 `elementFromPoint` 无法返回节点的 `none` 当成确定遮挡，导致可以直接定位的 `.more-operate` 没有发出点击。
- 账号权益阶段现在从职位列表或用户中心均可开始，入口只允许 `#header [ka="header_nav_rights"]`，并显式允许跳转到用户中心；等待接口期间只接受职位列表或用户中心，发布职位等其它路由立即失败。
- CDP iframe 命中链按“顶层页面命中宿主 iframe，再进入内层命中最终目标”的顺序校验；只有确认命中祖先或其它节点时才返回 `ELEMENT_OCCLUDED`。后台页签无法命中时继续使用已精确标记的选择器，并输出 frame depth 诊断。
- 新增合法用户中心导航、职位列表/用户中心路由白名单和发布职位路由拒绝断言；修复生成脚本中的正则转义问题。

2026-11-28 修复“剩余权益”点击穿透：

- 真机截图和日志确认，产品经理菜单中的“剩余权益”在点击期间消失或重排后，`mouseReleased` 落到了下方机械工程师职位卡片，最终进入 `/web/chat/job/edit?...` 职位编辑页。
- 该次采集中账号和完整职位阶段成功，购买职位权益与账号权益失败，本地状态为 `PARTIAL`。旧逻辑仍可能把账号、最新职位和上一轮权益组成的混合快照当作全量快照上报。
- CDP 点击新增可选 `strictHitTest`。敏感点击在 `mousePressed` 前等待目标几何稳定并明确命中；`mouseReleased` 前再次确认目标仍存在、仍命中。按住期间目标仅发生位移时，鼠标跟随到新的中心并再次校验，确认仍是同一标记节点后才释放；目标消失、被遮挡或持续移动时返回 `ELEMENT_CHANGED_BEFORE_RELEASE`。
- “剩余权益”是当前唯一启用严格命中的采集动作，并移除了定位后固定等待 220ms 的窗口；普通点击仍保持原有 `hitTest=none` 诊断放行行为。
- 菜单和职位操作节点可见性增加 `isConnected/display/visibility/opacity/pointer-events/checkVisibility` 判断，不可交互节点不能成为点击目标。
- 购买权益点击后立即校验 BOSS 路由，离开 `/web/chat/job/list` 时以 `PURCHASED_PRIVILEGES_ROUTE_CHANGED` 失败；账号权益阶段不再继续执行，避免产生第二个连带错误。
- `channel-state` 全量快照门禁新增 `snapshotStatus=SUCCESS`，自动采集返回 `PARTIAL/FAILED` 时不把本地混合快照上报到招聘侧。

2026-11-28 严格点击复测修正：

- 首批真机反馈返回 `ELEMENT_CHANGED_BEFORE_RELEASE`，目标从 `(1207.484375,388)` 移到 `(1173.7061157226562,413.81507873535156)`；路由仍停留在职位列表，说明取消释放成功，未再发生点击穿透。
- 该位移属于同一个“剩余权益”节点的正常菜单动画，不应按异常失败处理。
- 严格点击改为：鼠标移入后等待最多 4 次稳定采样；按住后若目标移动，将按下状态的鼠标移动到新中心，等待后再次 `elementFromPoint` 精确命中；最多跟随 4 次，确认稳定后才正常释放。
- 只有目标消失、命中节点变化、持续移动或在稳定的新坐标仍无法命中时才安全取消。

2026-11-30 弱网分段超时与失败关闭：

- 用户弱网日志中账号接口、职位接口各等待 15 秒超时，职位列表恢复耗时 16 秒；快照最终为 `FAILED`，但控制台仍展示上一轮账号、7 个职位和权益数据，账号权益失败后还继续产生职位、购买权益等连锁阶段。
- 超时预算改为三段：页面路由和 DOM 就绪最多 45 秒；页面就绪后自然接口响应最多 30 秒；整轮采集最多 180 秒。页面加载不再混入接口响应预算。
- BOSS 主签打开后直接进入用户中心，账号成功后再导航职位列表，避免首次打开时的导航竞争。
- 页面就绪同时校验 tab URL、顶层文档 URL、`document.readyState`、`body` 和 `#header`；失败返回 `BOSS_PAGE_READY_TIMEOUT`，接口等待超时统一返回 `API_TIMEOUT`。
- 账号阶段失败后，职位、购买职位权益和账号权益阶段全部标记 `SKIPPED`；职位阶段失败或职位列表不完整时，权益阶段同样跳过。
- 权益目标只允许来自本轮完整职位快照，不再回退 `store.getters.getBossJobList`。失败日志明确提示下方展示值可能来自上一轮成功快照，不能作为本轮结果。
- `collection.complete` 的 phase 与本轮结果一致：成功为 `SUCCESS`，`PARTIAL/FAILED` 均为 `FAILED`，不再用成功 phase 包裹失败状态。

2026-11-28 “剩余权益”首次失败后重试（历史记录，当前改为当前页重试）：

- `collectPurchasedJobPrivileges()` 收敛为最多两次尝试，单次尝试拆到 `collectPurchasedJobPrivilegesAttempt()`；每次尝试都重新执行职位定位、`.more-operate` 点击、菜单定位和“剩余权益”严格点击。
- 首次发生 `ELEMENT_NOT_STABLE/ELEMENT_CHANGED_BEFORE_RELEASE/ELEMENT_HIT_TEST_UNAVAILABLE/ELEMENT_OCCLUDED`、操作入口或菜单目标缺失、点击桥失败、hover 失败或点击后离开职位列表时，等待 350ms 后通过 `ensureBossJobListPage()` 重新导航并等待职位接口，再完整执行第二次尝试。
- 第二次不复用第一次的卡片、触发器或权益入口标记，避免 BOSS 重绘后的旧 selector 继续命中错误节点。
- `API_TIMEOUT` 从重试集合移除；接口已经进入等待说明点击可能已成功，不能为了采集结果再次触发 `/paid/detail`。响应空体、HTTP 错误、归一化错误、目标文本非法和取消同样不重试。
- 日志新增 `purchased.collect_attempt`、`purchased.retry_reenter_job_list` 和恢复成功日志，可直接区分首轮错误码、是否可重试以及第二轮是否恢复。

验证证据：

- `node --test src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.test.js src/util/aiRecruitChannelState.test.js`：13/13 通过。
- `node --test src/util/aiRecruitChannelState.test.js src/util/bossSnapshotNormalizer.test.js`：16/16 通过。
- `npx eslint src/util/aiRecruitChannelStatePayload.js src/util/aiRecruitChannelState.test.js`：通过。
- `node --test src/util/*.test.js`：131/131 通过。
- `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- `npx eslint src/util/aiRecruitChannelSync.js src/util/aiRecruitChannelSyncPolicy.js src/util/aiRecruitChannelSyncPolicy.test.js src/util/aiRecruitChannelSyncRetry.js src/util/aiRecruitChannelSyncRetry.test.js`：通过。
- `npx eslint src/components/clients/SettingsModal.vue`：此前手动采集调整时通过，本次未修改该文件。
- Electron `npm run typecheck`：通过。
- Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- `npm run lint`：通过。
- Web `npm run build`：通过，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告，构建结果为 Build succeeded。
- `git diff --check`：通过。
- 2026-11-27 定向 `node --test src/util/bossJobActionTarget.test.js`：14/14 通过。
- 2026-11-27 `node --test src/util/*.test.js`：141/141 通过。
- 2026-11-27 `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 2026-11-27 根目录 `npm run lint`：通过。
- 2026-11-27 Electron `npm run typecheck`：通过。
- 2026-11-27 Web `npm run build`：Build succeeded，存在仓库既有 CSS/chunk 警告；Electron `npm run build`：main/preload/renderer 构建通过。
- 2026-11-28 `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 2026-11-28 定向 `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- 2026-11-28 `node --test src/util/*.test.js`：145/145 通过。
- 2026-11-28 根目录 `npm run lint`：通过。
- 2026-11-28 Electron `npm run typecheck`：通过。
- 2026-11-28 Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- 2026-11-28 Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- 2026-11-28 Electron `npm run build`：main、preload 和 renderer 构建通过。
- 2026-11-28 Electron 全量 `npm run lint`：未通过；失败集中在既有 `electron/build/afterPack.js`、`electron/scripts/*` 和无关 `autoUpdater.ts`、`probeServer.ts` 等 34 个既有错误，本次修改的 `cdpInputDispatcher.ts` 定向 ESLint 通过。
- 2026-11-28 `git diff --check`：通过。
- 2026-11-28 权益采集回归修复后 `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 2026-11-28 权益采集回归修复后定向 `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- 2026-11-28 权益采集回归修复后 `node --test src/util/*.test.js`：145/145 通过。
- 2026-11-28 权益采集回归修复后根目录 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- 2026-11-28 权益采集回归修复后 Electron `npm run typecheck`：通过。
- 2026-11-28 权益采集回归修复后 Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- 2026-11-28 权益采集回归修复后 Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- 2026-11-28 权益采集回归修复后 Electron `npm run build`：main、preload 和 renderer 构建通过。
- 2026-11-28 BOSS 遮罩恢复后 `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 2026-11-28 BOSS 遮罩恢复后定向 `node --test src/util/bossJobActionTarget.test.js`：20/20 通过。
- 2026-11-28 BOSS 遮罩恢复后 `node --test src/util/*.test.js`：148/148 通过。
- 2026-11-28 BOSS 遮罩恢复后 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- 2026-11-28 BOSS 遮罩恢复后 Web `npm run build`：Build succeeded，输出 `dist/spa`；存在仓库既有 CSS/chunk 警告。
- 2026-11-28 BOSS 遮罩恢复后 `git diff --check`：通过。
- 2026-11-28 权益点击穿透修复后定向 `node --test src/util/bossJobActionTarget.test.js src/util/aiRecruitChannelSyncPolicy.test.js`：25/25 通过。
- 2026-11-28 权益点击穿透修复后 `node --test src/util/*.test.js`：161/161 通过。
- 2026-11-28 权益点击穿透修复后目标文件 ESLint：通过。
- 2026-11-28 权益点击穿透修复后 Electron `npm run typecheck`：通过。
- 2026-11-28 严格点击动画跟随修正后 Electron `npm run typecheck`：通过。
- 2026-11-28 严格点击动画跟随修正后目标 ESLint：通过。
- 2026-11-28 权益点击穿透修复后 `git diff --check`：通过。
- 2026-11-28 “剩余权益”重试修复后 `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 2026-11-28 “剩余权益”重试修复后定向 `node --test src/util/bossJobActionTarget.test.js`：23/23 通过。
- 2026-11-28 “剩余权益”重试修复后 `node --test src/util/*.test.js`：163/163 通过。
- 2026-11-28 “剩余权益”重试修复后目标文件 ESLint：通过。
- 2026-11-28 “剩余权益”重试修复后 Electron `npm run typecheck`：通过。
- 2026-11-28 “剩余权益”重试修复后 `git diff --check`：通过。
- 2026-11-30 弱网分段超时定向 `node --test src/util/bossSnapshotCollectionTimeout.test.js src/util/bossJobActionTarget.test.js src/util/bossSnapshotNormalizer.test.js`：37/37 通过。
- 2026-11-30 弱网分段超时全量 `node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js`：218/218 通过。
- 2026-11-30 弱网分段超时目标 ESLint、根目录 `npm run lint`、`node --check src/util/automation/bossSnapshotCollector.js` 和 `git diff --check`：通过。
- 2026-11-30 按约定未执行 Web/Electron build，真实弱网客户端尚未复测。

以上验证不代表真实 BOSS 页面、登录切换、分页按钮可见性、权益入口或后端 `channel-state` 请求时序已经完成真机联调。本次同时修改 Electron 主进程，必须完整重启客户端后才能加载新的 iframe 命中链校验和 `hitTest=none` 放行逻辑。

## 2026-12-03 菜单点击导航更新

- 采集入口改为复用登录监视创建的 BOSS 常驻主签，不再通过 `openChannelUrl` 直达用户中心。
- 用户中心通过顶部个人菜单点击进入，职位管理通过 `a[ka="menu-manager-job"]` 进入；任务内部不再使用 `tabs.loadUrl`。
- 账号接口和职位接口仍先建立 `siteNetwork.waitForResponse` 监听，再触发对应菜单点击。
- 菜单导航同时校验页签 URL、document URL、loading、readyState 和关键 DOM；需要重新触发接口时先点击中间业务页再返回。
- 实现和验收边界见 [055-boss-menu-click-navigation.md](055-boss-menu-click-navigation.md)。

## 2026-12-03 权益抽屉关闭更新

- 新增 `src/util/automation/bossRightsDrawer.js`，识别账号权益与职位权益 iframe，并在左侧遮罩安全区发送 CDP 鼠标三连。
- 点击点必须位于抽屉左侧至少 12px，并由 `elementFromPoint` 精确命中 `.iframe-box-shade`；没有安全点时不盲点。
- 点击后 3 秒内同时确认权益 iframe 和遮罩消失；关闭失败使对应权益阶段失败。
- `purchased.normalize` 后执行 `purchased.close_rights_drawer`，`accountPrivileges.normalize` 后执行 `accountPrivileges.close_rights_drawer`。
- 新增 5 个定向测试，全量 276 个 Node 测试、目标 ESLint、根 lint、语法检查和 Web SPA build 通过；真实 BOSS 抽屉关闭待复测。
- 实现和验收边界见 [056-boss-rights-drawer-dismiss.md](056-boss-rights-drawer-dismiss.md)。

## 2026-12-03 分页内联购买权益更新

- 第一页保持“先监听职位接口，再点击职位管理菜单”；每页职位响应后先检查当前页开放购买职位。
- 当前页存在 `OPEN + PURCHASED` 职位时，选第一个职位触发一次“更多 → 剩余权益”，随后继续当前分页。
- 当前页没有购买职位时直接进入原有分页判断；跨页最多命中一次，不再逐个购买职位重复触发。
- 正常路径删除了购买权益前的 `ensureBossJobListPage` 二次进入和 `/job/data/list` 等待，不再把分页重置到第一页。
- 抽屉关闭后直接继续分页；全部页结束后从当前职位列表触发账号权益。
- UI/DOM/点击类失败最多在当前页重试两次；离开职位列表或接口异常直接失败，避免跨页状态失真和重复请求。
- 新增跨页单次命中测试，定向 28 个、全量 277 个 Node 测试通过；根 lint 0 error，目标 ESLint、语法检查、Web build 和差异检查通过。真实 BOSS 分页与权益链路待复测。
- 实现和验收边界见 [057-boss-pagination-inline-purchased-privileges.md](057-boss-pagination-inline-purchased-privileges.md)。

## 遗留

- 独立 BOSS 页面已验证职位列表位于 iframe 内，且点击“更多”能够打开包含“剩余权益”的下拉框；仍需在 Electron 客户端内验证完整采集链路和 `paid/detail` 响应。
- 需在 Electron 客户端手动触发采集，确认真实账号按 4 页返回 63 条职位、最终 `jobsComplete=true`，且分页按钮在 BOSS iframe 可视区域内。
- 购买职位权益入口已改为当前分页命中，仍需确认真实账号跨页时只触发一次 `/paid/detail`，抽屉关闭后能继续翻到下一页，并且账号权益阶段正常执行。
- 仍未取得“跳到发布职位页”发生时的客户端阶段日志、实际 tab URL 和 CDP `hitTest` 字段；当前通过稳定属性、作用域、持续路由守卫和父级 iframe 命中链共同降低误点，不能据此宣称真实站点已彻底消除偶发导航。
- 本轮已验证 DOM 夹具、遮挡保护和静态类型，但真实 BOSS 页面是否还会因站点自身路由或风控跳详情，仍需重启 Electron 后用真实账号复测。
- 严格命中依赖 BOSS 后台页签能够返回明确的 `elementFromPoint` 命中。若真实环境长期返回 `none`，敏感点击会失败关闭并保留旧权益，需要重新评估后台页签合成策略，不能直接退回普通释放。
- “剩余权益”当前页两次重试已通过纯函数和静态检查，仍需真实 BOSS 客户端确认首轮 `ELEMENT_CHANGED_BEFORE_RELEASE` 后能够重新定位菜单并在第二次成功取得 `paid/detail`；如果第二次仍不稳定，应按最终稳定错误码失败关闭。
- 设置页手动采集在真实 Electron 客户端中的登录态、后台 BOSS 页签、蒙层和结果提示仍需真机复测。
- 用户本次弱网环境尚未在重启客户端后复测：需要确认页面加载与接口响应分别计时后能正常返回 `SUCCESS`，以及在仍失败时不再展示上一轮权益为目标快照。
- 恢复自动采集后需要真机验证主签在后台打开且 active 页签不变化、蒙层只在 BOSS 渠道显示、所有 RPA 操作只作用于 BOSS 页签，并在账号切换后清空旧快照。

## 2026-12-14 · 安全验证中断采集

BOSS 权益采集遇到安全验证时结束本轮采集，释放蒙层并保留验证页。完成验证后，从「设置功能 → BOSS 权益采集 → 手动采集 BOSS 权益」重试。

### 2026-12-15 首次自动采集
登录通知可能早于站点完成重定向。自动采集需在渠道启用且 BOSS 主签出现可见账号入口后启动。登录页、首页、安全验证页均应在展示采集蒙层前退出等待。记录页面就绪与蒙层耗时，手动入口继续沿用原流程。

冷启动可能短暂显示职位页再跳到扫码页。待主签加载结束后，同一文档和路径的账号菜单需持续可见 5 秒，加载或跳转会重新计时。自动采集期间登录周期结束时，取消采集并释放本次蒙层，保留登录页供扫码。

扫码页与业务页可能共用登录状态通知。登录标志仍为真且停在扫码页时每 2 秒重新检查；账号入口或同时可见的职位管理与消息菜单可作为页面就绪依据，仍需通过连续 5 秒稳定性检查。

### 账号中心被遮挡时延后确认账号

账号中心点击被遮挡时等待 500 毫秒重试一次。仍被遮挡则暂存本轮职位与权益采集结果，最后一次打开账号中心确认账号，核对职位权益所属用户后写入快照。末次失败时结束本轮并丢弃暂存结果。

### 快照上报去重

自动采集、快照变化和会话恢复共用上报去重。按客户端会话、会话代次和采集快照识别已确认请求；失败可重试，账号重新登录、新会话或新快照可重新上报。
