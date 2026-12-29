# irecruiting360-web-static：架构说明

最后更新：2026-12-29

## 回复目标复核

[需求 103](../../requirements/huang218/103-reply-click-recheck.md) 在 Web 读取目标之后，由主进程在点击定位、按下和释放前继续检查文档、控件及选中会话。仓库内模拟页测试使用 `cd electron && node_modules/.bin/electron tests/reply-click.mjs`，仅在内存页面运行。

## 回复任务的页面定位

[回复任务原生选择器](../../requirements/huang218/102-reply-native-selectors.md) 由页面探测脚本生成。职位选项和候选人使用页面原有的 `value` 和 `data-id`，同类控件按当前业务范围和兄弟位置收窄，核对唯一命中后交给 `clickOnTab`。未读筛选和工具栏在操作等待后按文案重新定位。权益弹窗关闭前复核弹窗类型和文档，选择器在主文档与可读一级 iframe 间冲突时拒绝点击。主进程对含标识值的选择器隐藏点击日志和错误中的原值。

## 采集前和异常后的残留权益抽屉清理

Web 采集先启动验证监测，再探测 BOSS 页面。已有权益抽屉清理与正常关闭共用探测和点击流程，清理模式不等待尚未出现的抽屉。仅在确认安全时点击左侧遮罩。职位和账号权益失败后优先清理，再决定是否重试或恢复职位列表。

## 任务后台执行保护

Web 监听本地执行与当前有效租约，状态变化和运行中的心跳定时器向主页桥同步布尔值。主进程校验来源后独占管理电源保护、主页节流恢复和失联清理。搜索简历首屏首次取帧也在订阅后调用 invalidate。

## 招聘画像模板与默认十三薪

Web 画像卡片对齐招聘的履历分组。金额编辑器显示已有薪数，支持单值和区间。读取无薪数的旧金额时不补值，修改金额后缺省为 13 薪。

## 搜索简历后台取帧

Web 负责分片和滚动后复测。主进程订阅目标页帧，重试时订阅后请求重绘。主页通过 preload 提交特定 BOSS 页的滚动条拖动，主进程复用站点调试会话，按 WebContents 隔离输入和清理。

## 画像月薪统一为元

卡片和编辑框共用月薪解析，兼容万、千、K、元、单边及混合单位。保留薪数后缀，不改原始消息。等值比较使用元，历史未知格式保留原文。

## 画像评分格式和多轮确认

手动编辑保留分值原文，先校验正整数格式再生成数字载荷。格式错误时禁用保存并阻止从搜索提交。历史同维度同规则空分可保留，字母、空格等错误输入不能按空分放行。

## 加减分确认与历史空分值兼容

画像卡编辑显示三类分数合计，新增规则不默认赋分，空值、非正整数和超限均提示。历史空分显示未设置。搜索前检查正式画像或编辑内容，沿用原有确认弹窗。

## 多轮权重确认与主动展示画像

聊天页按独立展示标记或原搜索标记渲染 JobProfileCard，最近一张卡片承接编辑和版本校验，历史卡保留快照。

## 职位画像相同内容不升版

JobProfileCard 按维度、有效分值、展示内容和选项比较。ChatCard 在保存或搜索时识别与同一正式版本相同的草稿，跳过招聘发布。手动改回正式值时同步会话。

## 待确认方案版本校验与自动搜索

刷新和补分响应中的失效提示只更新当前卡片，历史卡保留当时的版本。手动搜索发现过期时可先查看，或确认后再次核验最新画像再搜索。

## 搜索前确认是否放弃权重修改

画像卡、筛选栏和结果卡统一在搜索前读取最新画像。继续调整时回到聊天并聚焦输入框。确认放弃后跳过草稿发布，复查画像主体、版本、状态和权重再启动搜索。

## 职位画像权重确认

卡片切换规则时保留其他维度的分值，新权重项留空。实时提示欠缺或超出的分值，未填、非正整数或合计不等于 90 分时禁止保存和发起搜索。

## 职位画像版本校验

当前画像卡打开时展示招聘最新正式画像，较早的卡片按历史消息展示。刷新、编辑和发起搜索前只读查询。保存与草稿发布使用原始版本，冲突后保留编辑或确认加载最新，停止本次操作。切换会话后丢弃旧请求结果。

## 职位画像规则与搜索保存

JobProfileCard 复用规则控件和标签编辑器。ChatCard 以实际编辑、消息的 profileChanged 标记和该消息发布状态决定是否保存。

## 招聘授权与自动采集

主布局并行启动会话和授权检查，BOSS 常驻登录监听独立运行。渠道同步等待两项启动检查完成，订阅会话、授权弹窗和心跳，读取桌面令牌状态。失效时撤销本周期信号，等待页面和自动采集共用该信号。

## 简历滚动诊断

搜索截图与回复在线简历复用现有测量结果，通过 runtimeEvent 和主进程两次校验后写入本地轮转日志。普通与完整导出共享同一组滚动事件。

## 职位列表响应诊断

采集器在归一化前把命中的职位列表 JSON 正文交给页面内存中的批次，归一化后补充每页数量。设置页仅在用户主动导出时通过原有 IPC 附加该批次。每轮开始、退出或切换会话清除上轮数据。仅采集日志，不改变权益判定和上报载荷。

## 职位快照同步

渠道同步模块只生成会话内状态序号。载荷构建器省略快照版本与职位快照 ID，Vuex 从后端响应保存版本。任务仍使用执行上下文下发的职位快照 ID。

## 项目定位

仓库由两个运行面组成：

- Web SPA：Quasar 2 + Vue 3，面向浏览器、i 人事 iframe 嵌入和 Electron WebContentsView 加载。
- Electron 客户端：React/TypeScript 壳层，负责桌面窗口、标签、招聘站点会话、自动化执行、深链、更新和安装包。

业务数据由后端接口和 SSE 提供，本仓库没有前端数据库或 ORM。Electron 站点会话由独立 partition 管理，渲染端通过 preload 调用主进程能力。

## 运行时结构

| 层级             | 关键入口                                       | 职责                                                                            |
| ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| Web 启动         | `src/App.vue`、`src/boot/`                     | 初始化 i18n、Axios、iframe messenger、SVG 缓存和 chunk reload。                 |
| Web 路由         | `src/router/routes.js`                         | 登录、SSO、客户端唤起、主页和 404 路由。                                        |
| Web 页面         | `src/pages/`、`src/layouts/`                   | 搜索、聊天、任务、结果、设置和登录流程。                                        |
| 状态与流程       | `src/store/modules/`                           | 用户、渠道、会话、搜索任务、结果查看和推荐数据。                                |
| 通信             | `src/api/`、`src/boot/iframe-messenger.js`     | HTTP、SSE、登录请求和 i 人事 postMessage。                                      |
| 渠道与桥接       | `src/pluginSrc/`                               | 插件适配、Electron bridge、渠道管理、任务队列和简历处理。                       |
| 自动化           | `src/util/automation/`、`src/playwright/`      | 新自动化协议与历史 Playwright 场景代码。                                        |
| BOSS 本地快照    | `src/util/automation/bossSnapshotCollector.js` | 采集账号、职位和权益并归一化到 `BossData`；自动触发关闭，Electron 设置页可手动触发。 |
| 列表批量预筛     | `src/util/aiRecruitPrefilter.js`               | 先订阅批次 SSE，再批量提交 BOSS 列表候选人，并按 `uniqSign` 合并 Harness 结果。 |
| 评分批次尾批决策 | `src/util/aiRecruitScoreBatchFlow.js`          | 区分继续扫描、立即开批和停止；列表耗尽或空扫描时允许不足额尾批。               |
| 启动前额度预检查 | `src/api/aiRecruit/SearchTaskApi.js`           | 打招呼任务领取租约后、打开 BOSS 前校验剩余额度；拒绝时不显示蒙层、不启动 RPA。 |
| 打招呼额度闸门   | `src/util/aiRecruitSearchGreetingRunner.js`    | 每次真实 BOSS 打招呼前请求服务端最终额度，拒绝或校验失败时不点击并停止当前职位循环。 |
| 打招呼结果回传   | `src/util/aiRecruitActionResultReport.js`       | 成功或失败动作使用同一 payload 最多回传 3 次，成功结果用于今日沟通计数落库。     |
| 搜索执行时间守卫 | `src/util/aiRecruitTaskExecutionGuard.js`、`src/util/aiRecruitTaskContext.js` | 仅筛选搜索允许全天，打招呼搜索和回复任务限制在 08:00-24:00；缺失筛选模式时失败关闭。 |
| 搜索任务恢复     | `src/util/aiRecruitTaskSse.js`、`AiRecruitClient.js`、`SearchTasks.js` | 匹配当前会话的 SSE 只触发 `/search/task/current`，任务内容仍由 `resumeFromCurrent -> processQueue -> runTask` 权威恢复。 |
| 搜索任务身份映射 | `src/util/chatSelection.js`、`SearchTasks.js` | 执行键 `chatId` 与左侧 UI 会话 `uiChatId` 分离；自动任务可把 `headcountId` 解析成真实会话 UUID，并兼容旧任务回查。 |
| 回复任务执行     | `src/util/automation/aiRecruitReplyTaskRunner.js`、`src/util/automation/bossReplyScanner.js`、`src/util/automation/bossReplyHumanize.js` | 消费回复任务 SSE，在单职位最多 100 人范围内整批只读分类并按回访优先全局排序，轮到当前候选人才单人落库并立即处理；先探测附件，有附件直接截图评分；附件不可用时先打开在线简历，在外层 `.resume-detail-wrap` 上按 4-8 秒目标停留并验证实际位移，正常结束后关闭，再探测求简历按钮，可直接操作则跳过固定文案，不可操作才先发固定文案并在独立刷新窗口内重试求简历；固定文案改为打开 BOSS 常用语面板，读取第一条实际文案，通过真实 hover 点击行内 `.phrase-send` 直接发送，不回退富文本编辑器；真实 BOSS 操作前显示只覆盖 BOSS 的蒙层并加入随机等待；权益弹窗停止当前职位，用户可停止本次轮次，致命停止时保持 BOSS 页面现状。 |
| 回复任务触发入口 | `src/components/clients/SettingsModal.vue`、`src/api/aiRecruit/ReplyTaskApi.js` | 正式包由后端自动生成；开发/测试包保留手动立即执行入口，用于跳过自动等待。 |
| 运行状态面板     | `src/components/clients/AiRecruitRuntimePanel.vue` | 客户端右下角展示日计划、客户端/BOSS 状态、搜索/回复进度、候选人动作、失败重试提示和运行中回复轮次的停止入口。 |
| Electron 主进程  | `electron/src/main/`                           | BrowserWindow、WebContentsView、TabManager、站点会话、深链、IPC、更新与执行器。 |
| Electron preload | `electron/src/preload/`                        | 对壳层和远端 SPA 暴露最小能力。                                                 |
| Electron 壳层    | `electron/src/renderer/`                       | 自绘标题栏和标签栏；业务内容由 WebContentsView 叠加显示。                       |

## 职位画像当前版本同步

招聘 `application/position` 是职位画像主体 ID、状态和当前生效版本的外部来源。列表 enricher 通过 `HarnessEvaluationPositionProfileContextPort` 补全字段，只对 `EFFECTIVE` 画像返回版本 ID/编码，并将长整型版本 ID 序列化为字符串。i快招 `LeftMenu` 按 `application/position > 已有 chat` 合并画像字段，并把 `harnessProfileVersion` 放入既有 `createChatPlus` 请求；列表响应缺失字段时不得清空本地已有值。`conversation_history` 只持久化画像主体 ID、版本编码和状态，不新增版本 ID 列。AI 搜索评分仍以任务冻结的画像主体 ID 定位职位，但版本和正文必须实时查询招聘当前画像；查询失败、画像不存在或版本缺失时停止 Harness 评分，不回退本地评分。

AI 寻聘设置弹窗只负责渠道启停、BOSS 权益手动采集和回复任务测试入口，不再读写 `/ai/runtimePolicy/config`。回复任务正式运行由后端自动生成；开发、测试和 QA 构建默认显示手动触发按钮，正式构建默认隐藏，并可通过 `VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE` 显式覆盖。AI 搜索和回复的历史运行时段改由任务 `taskKind + filterMode` 固定：仅筛选搜索使用 `00:00-24:00`，打招呼搜索、回复任务以及缺失或非法配置使用 `08:00-24:00`。旧运行策略 API、数据表和 `runtimePolicyApi.js` 继续保留，仅服务历史非 AI 任务与回滚兼容；`scheduleEstimator.js` 已删除旧工作时段和本地 `predictSchedule` 兜底，只保留后端时间格式化，预计时间统一读取 `/search/task/estimate` 和任务队列。

搜索停止策略也由冻结的 `filterMode` 决定。`FILTER_ONLY` 不读取或消耗沟通额度，由后端批次完成事件按累计评分通过人数与期望简历数决定 `shouldContinue`；`FILTER_AND_GREET` 不按期望简历数停止，启动前先确认剩余沟通额度，批次人数取 `min(effectiveRemainingCount, 5)`，后续批次按本地已扣减余额继续收敛，直到职位沟通上限、BOSS 查看/沟通权益不足、候选池耗尽或用户停止。后端对筛选并打招呼批次返回 `shouldContinue=null`，前端只把明确的 `false` 当作停止信号。列表预筛与详情评分边界保持分离：预筛只判断硬性要求和一票否决，详情评分只按 `totalScore >= scoreLine` 写最终通过。

搜索任务执行键与左侧 UI 会话身份保持分离。后端 `/execute`、`/results`、`/finish` 继续使用任务 `chatId`，自动任务历史上可能把 `headcountId` 写入该字段；左侧 `chatList.item.id` 是会话 UUID，`item.positionId` 才对应招聘职位。`SearchTasks` 用 `uiChatId` 承载左侧选中、状态卡、评分锚点和完成卡定位，并通过 `chatSelection.js` 在列表加载后用 `positionId/headcountId` 反查真实 UUID。列表未加载时 UUID 执行键可直接使用，数字 `headcountId` 不得被误当成 UI UUID。新自动任务创建和完成卡写入优先解析真实会话 UUID，查不到时才回退原执行键。

BOSS 推荐详情打开与简历截图就绪采用分段等待。`openBossRecommendDetail` 先用 25 秒等待详情容器或新详情页签出现，容器出现后即使 `div#resume canvas#resume` 尚未加载也不再重复点击卡片，并单独用 35 秒等待 canvas。首次点击后若 BOSS 显示“正在加载中”遮罩，或 CDP 因加载层返回 `ELEMENT_OCCLUDED`，不会立即重复点击或结束候选人，而是继续消耗原详情打开预算；下一位候选人开始前会先等待残留加载层落定并关闭旧详情。页面层只对慢详情、canvas 缺失和元素不稳定类错误关闭详情后重开一次；BOSS 权益不足、用户停止和 `TAB_NOT_FOUND` 保持失败关闭。阶段日志使用 `detail.open.detected`、`detail.canvas.waiting`、`detail.canvas.ready`、`detail.open.timeout` 和 `detail.canvas.timeout`，用于区分详情打开慢与截图正文未就绪。截图阶段进一步区分滚动器布局就绪与截取区域可见：canvas bitmap 和 `resume-detail-wrap` 已渲染但被父容器裁切时，布局等待不因 `clippedRect=0` 超时，而是对 `div#resume`、详情滚动器和所属 iframe 执行原生 `scrollIntoView`，最多等待 5 秒重新确认可见后继续回顶和长图拼接。详情打开仍以已渲染 canvas 为准，`screenReadyCanvases` 只做诊断，视口恢复失败才由页面层关闭重开一次。

## 启动与通信链路

1. Web 开发服务器默认监听 `8080`，`quasar.config.js` 将 `/web-manage-api` 和兼容的 `/api` 代理到配置的 API 目标。
2. 浏览器模式通过 iframe postMessage、登录接口和插件/Electron 适配器通信。
3. Electron 主进程先加载壳层 renderer，再通过 TabManager 将主页 SPA 和招聘站点放入 WebContentsView 标签。
4. Electron 打包版本根据自身发布渠道选择 Web SPA 地址；本地开发可用 `DEV_TARGET_URL` 覆盖并加载本地 SPA。
5. `ikuaizhao://` 深链由主进程解析，完成启动参数传递、SSO 和业务 intent 分发。
6. 主进程通过 IPC 和 preload bridge 暴露招聘站点请求、cookie/header、标签、自动化、更新和恢复能力。
7. `MainLayout` 启动 `startAiRecruitChannelSync`。BOSS 退出登录时立即上报 `NOT_LOGGED_IN`；BOSS 登录成功但在当前登录周期尚未完成身份采集前不发送 `channel-state`，只有账号、公司、完整职位、账号权益和 `snapshotStatus=SUCCESS` 齐备后才上报全量快照，避免后端返回 `CHANNEL_IDENTITY_REQUIRED`、上传 `PARTIAL` 混合值或进入空请求重试。运行面板的 BOSS 登录态由常驻登录监视独立提供，不等待权益采集：`ChannelConfig.bossLoginStateKnown` 在收到监视事件前为 false，此时显示“登录态检测中”；SPA 刷新重新调用 watcher start 时，主进程会补发当前已知登录态。BOSS 渠道启用后，watcher 通过 `ensureBossSingletonTab()` 在主签不存在时以 background 模式创建可见主签，active 保持 i快招；已存在主签直接复用，旧隐藏主签原位转为可见且不重复导航。`AUTO_BOSS_COLLECTION_ENABLED` 当前为 `false`，因此 BOSS 登录不会触发快照采集，只输出 `[BOSS采集] skipped=auto_collection_disabled`。Electron 设置页提供 BOSS 手动采集入口，按钮根据 BOSS 登录态、任务执行状态和 `BossData.collecting` 控制可用性，点击后以 `force: true` 和 `settings_manual_collection` 原因调用同一采集器。恢复自动采集时把该常量改为 `true`；采集器只复用登录监视已创建的 BOSS 常驻主签，不切换当前 active 页签，并只使用该 `tabId` 编排接口监听、菜单点击、同源 iframe 探测和可信点击。用户中心通过顶部 `.nav-item.nav-logout .ui-dropmenu-label` 展开个人菜单后点击 `[ka="menu_dropdown_usecenter"]`，职位管理通过 `a[ka="menu-manager-job"]`，消息通过 `a[ka="menu-im"]`；任务内部不再用 `openChannelUrl`、`openOrActivate` 或 `tabs.loadUrl` 直达这三个业务页。菜单入口按页签 URL、document URL、loading、readyState 和关键 DOM 共同校验，当前已在目标页但接口需要重新触发时先点击另一业务菜单再返回。登录监视每 3 分钟只在主窗口可见、未最小化且已聚焦，BOSS 非 active、未锁定、无自动化蒙层且不在推荐页时刷新职位管理页，避免 background 可见状态把自愈永久跳过，也避免打断采集。职位分页由 iframe 内 `bzl-pagination` 的 open shadow root 中 `part="next"` 按钮驱动，`cdpInputDispatcher.ts` 通过 `>>>` 深度选择器定位；每次点击前先监听下一页接口，每页合并后按 `hasMore` 和累计数是否达到 `totalSize` 决定是否继续，第一页已完整时不会探测或点击分页器。购买职位权益与职位分页在同一轮页面扫描中完成：每页职位响应后先检查开放 `PURCHASED` 职位，首次命中时只选择当前页第一个职位，点击卡片内 `.more-operate` 和精确“剩余权益”，等待 `/paid/detail` 时持续校验 `/web/chat/job/list`；后续页不再重复触发。该接口一次返回全部购买职位权益。“剩余权益”使用 CDP 严格命中模式，点击前等待目标稳定，按住后目标仅发生动画位移时跟随新中心并再次精确命中；UI/DOM/点击异常最多在当前页重试两次且不复用旧标记，路由离开职位列表直接失败；`API_TIMEOUT`、响应解析和取消不重试，避免点击已生效后重复触发 `/paid/detail`。BOSS 点击“剩余权益”后会留下全屏 `div.iframe-box-shade`，因此接口归一化后立即点击右侧抽屉左侧安全遮罩关闭，并要求 iframe 与遮罩同时消失；成功后在当前页继续翻页，不再强制回到第一页或等待第二轮 `/job/data/list`。全部职位页完成后，账号权益只点击页头 `#header` 内的稳定入口 `[ka="header_nav_rights"]`，点击前再次校验遮罩，可以从职位列表正常进入用户中心；点击前与等待权益响应期间只接受 `/web/chat/job/list` 或 `/web/chat/user-center`。CDP 对 iframe 目标按顶层宿主逐层校验 `elementFromPoint`；确认命中祖先或其它节点时返回 `ELEMENT_OCCLUDED`，普通后台点击在无法取得命中结果时记录 `none` 诊断，敏感严格点击则失败关闭。采集结束同时检查顶层 URL 和 DOM 遮罩：失败或部分成功通过职位管理菜单复位列表，成功状态只要 URL 偏离或仍有阻塞遮罩也通过菜单重新进入列表。采集期间显示只覆盖 BOSS 的“正在查看渠道权益”蒙层，不操作 i快招主页，也不主动请求 BOSS 业务接口。
8. SSO 成功后 `ensureAiRecruitClientSession` 调用 `session/open`，以“招聘用户 + 招聘企业”隔离会话。适配器版本或 `channelExt` schema 不兼容时失败关闭；渠道状态返回 `SESSION_CONTEXT_CHANGED` 时清空旧本地会话、生成新 `openRequestId`、重新创建 `clientSessionId` 并单次重试。
9. 会话建立后先生成大于 `0` 的 `channelStateVersion`，连接态为 `CONNECTING`，心跳成功后才是 `ONLINE`；之后每 10 秒一次，单次失败标记 `UNSTABLE`，连续三次标记 `OFFLINE`，网络恢复或下一条成功心跳恢复 `ONLINE`。每次心跳保存请求级 session/task/epoch 快照；响应返回时必须与当前客户端会话和任务租约复核，旧 session 响应整体忽略，旧任务或旧 epoch 响应不得覆盖 `ACTIVE/LOST/NONE`，也不得停止新任务。忽略过期租约响应后立即补发一次当前心跳。心跳同时读取 `getAccessTokenStatus()`，只上报 `recruitAccessTokenValid` 布尔值；仅该布尔值无效时仍只把招聘侧 `CLIENT_SESSION_CHANGED.state` 投影为 `OFFLINE`，不主动停止本地任务。招聘 noauth 请求实际返回 HTTP `401/403`、鉴权业务码或已知 `code=0` 鉴权消息时，则进入请求级授权失效流程：按 `tokenGeneration` 去重，停止本地搜索/回复 RPA，发送既有 `CLOSED` 心跳终止后端会话和任务租约，并展示招聘授权登录框。授权失效期间禁止任务恢复、任务启动和渠道会话自动重建；重新授权后强制 `session/open` 生成新的 `clientSessionId/sessionEpoch`。心跳与会话存活独立于快照采集，不因等待 BOSS 身份而停止。快照只允许在当前 BOSS 登录周期内采集时间足够新时上报，避免旧账号缓存污染新账号；登录成功但快照未完成时只保留本地等待状态，不产生 `channel-state` 请求或 30 秒空重试。
10. `SseManager` 在会话就绪后用 `clientSessionId/sessionEpoch` 重建 SSE；回复任务只消费 `AI_TASK/TASK_CONTEXT` 且要求 `taskKind=REPLY`，随后交给 `aiRecruitReplyTaskRunner`。执行器校验 `clientSessionId/sessionEpoch/taskLeaseEpoch`，复用 BOSS 常驻主签并点击左侧 `a[ka="menu-im"]` 进入消息页，真实渲染但不激活页签，active 保持 i快招；消息页等待必须同时确认 `tabs.list()` 的实际 URL 和页面 URL 都是 `/web/chat/index`、页签未 loading 且聊天 DOM 已出现。扫描器只激活“未读”，筛选首次未出现时继续等待，激活后在约 10 秒内等待 `.user-container .user-list` 或 `.user-list` 异步重挂载，超时仍未就绪才以 `FAILED` 结束。只有页面完整就绪且列表容器已挂载时，空列表才表示确实没有未读。单次任务、单个 BOSS 职位一次最多扫描 100 名未读候选人，并对完整扫描集合只调用一次只读 `POST /ai-recruit/task/reply-candidates/classify`。`FOLLOW_UP_CLOSED` 只更新分类计数并跳过，不写当前任务候选人表；可执行候选人按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序。轮到某位候选人时，才以单元素 `candidates` 调用一次 `scan-result`，取得后端最新 `candidateSource/missingActions/actionState` 后立即完成该候选人的附件、动作、截图评分和导入，再进入下一位。虚拟列表仍滚动到动态底部并按完整 `data-id` 去重；扫描脚本检测列表根节点在滚动期间被替换时重新激活未读、等待列表就绪并重扫，最多 3 次。扫描请求携带稳定定位哈希和旧格式哈希，不上传原始 UID。职位下拉、候选会话、附件控件、在线简历弹窗、常用语面板/首条发送按钮、工具栏按钮/确认气泡和附件预览关闭均使用有上限的 DOM 条件轮询；BOSS 暴露选中卡片 `data-id` 时不会把旧会话当作新候选人，附件控件同时兼容可用态 `.resume-file-content .resume-btn-file` 和禁用态 `.resume-btn-content .resume-btn-file.disabled`，禁用态明确返回 `DISABLED` 后先打开 `.conversation-main .resume-btn-online`。在线简历 iframe 使用完整内容高度，滚轮坐标必须命中外层 `.resume-detail-wrap`，并以主文档或同源 iframe 的 `scrollTop` 实际变化确认；只读滚动位置。原生和 CDP 滚轮均未确认位移时继续剩余轮次，补足目标停留时间后尝试关窗。只有两种真实附件按钮都未渲染时才返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`。点击候选人后先监听 `/wapi/zpjob/chat/geek/info` 校验 UID 与当前职位，再检查附件按钮；监听能力不可用或身份不匹配停止当前回复职位，响应超时或无法解析只跳过当前候选人。

回复任务在登录、渠道和执行守卫通过后、打开 BOSS 消息页前请求 `automation.showOverlay({ coverChannels: ["boss"] })`，统一在 `finally` 中关闭。Electron 蒙层只有在当前 active channel 属于覆盖集合时才真正 attach，因此回复任务保持 BOSS 后台执行、用户停留在 i快招主页时看不到 BOSS 蒙层是设计行为；用户切到 BOSS 页签后蒙层可见并阻止手动操作。真实操作间隔由 `bossReplyHumanize.js` 统一提供，覆盖消息页、未读扫描、候选人 reveal/open/next、附件 open/close、回复 input/send 和工具栏 trigger/confirm；附件截图不再使用独立随机区间，而是复用搜索长截图的 750ms 渲染等待、1200ms 滚动稳定上限和 120ms 轮询间隔。等待前后均校验任务租约，用户停止或招聘授权失效后不得继续操作。固定文案通过 `.toolbar-icon.changyongyu` 展开 `.phrase-content`，读取第一条 `title` 后使用 `automation.clickOnTab({ hoverSelector: firstItem, selector: '.phrase-send' })` 执行真实 hover 和直接发送；不点击 `#boss-chat-editor-input`、不调用 `typeBossReplyMessage`，也不点击原 `.submit-content .submit`。发送后按第一条实际文本确认消息气泡；面板、第一条或文案缺失返回 `BOSS_REPLY_COMMON_PHRASE_NOT_READY` 并停止当前职位。DOM 就绪仍按固定短间隔条件轮询，不把操作随机等待叠加到每次轮询。
10.1 回复执行器在未读扫描、会话切换、附件检查/预览、固定回复和工具栏动作节点检查可见 BOSS 权益弹窗。当前皮肤按“权益不足”标题/正文加当前布局结构识别，旧皮肤按 `business-block-dialog/vip2-layout/payment-layout-v2/rights-table-vip` 加“每日沟通总量 + VIP账号/商品需付”识别；不使用动态 `boss-dynamic-dialog-*` ID。命中后只点击 `.boss-popup__close`，抛出 `BOSS_ENTITLEMENT_REQUIRED`，当前回复职位以 `FAILED` 结束并停止同一职位剩余候选人。该错误码不匹配后端 `isAccountLevelStop()`，日计划继续下一个 `WAITING` 职位。
11. 附件可用时不发送固定文案或执行工具动作，缺失动作统一以 `SKIPPED/ATTACHMENT_AVAILABLE` 回传；随后点击附件、等待 `.resume-common-dialog iframe.attachment-iframe` 就绪、滚动截取并拼接长图。附件 PDF viewer 优先锁定 `.bzl-office-pdf`，以滚动前后真实 `scrollTop` 差值和 iframe 视口高度计算拼接比例；textLayer 小 `span` 不参与滚动器选择，像素重叠只做诊断校验。每屏截图等待页面与连续帧稳定，滚动后同时判断顶部、底部、实际增量和 80 屏上限，未到底部不得静默返回截断长图；iframe 文档不可访问时才回退像素匹配。截图完成后立即关闭预览，再上传招聘文件中心和执行评分、导入。附件不可用时先探测 `REQUEST_RESUME` 对应“求简历”按钮：按钮 `AVAILABLE` 时固定文案回传 `SKIPPED/REQUEST_RESUME_AVAILABLE`，直接求简历；按钮 `UNAVAILABLE/MISSING` 时才按原顺序先发固定文案再求简历。固定文案执行完成后，紧邻的求简历动作最多等待 6 秒让工具栏重新渲染；普通求简历、换电话和换微信继续使用约 2 秒快速探测。`REPLY_MESSAGE` 真正开始执行时打开 BOSS 常用语，读取第一条实际文本并通过 hover 后的 `.phrase-send` 直接发送；第一条是账号常用语的权威配置，不再使用本地随机池或编辑器输入。固定文案使用永久业务幂等键，其他动作使用每轮尝试键，按钮不存在或已经完成时回传 `SKIPPED`。所有分支最后复用 `/search/taskChannel/{taskChannelId}/finish` 携带租约上下文结束当前职位执行单元。
12. `/execute` 返回的 `clientSessionId/sessionEpoch/taskLeaseEpoch/leaseExpiresAt` 必须立即合并回任务并同步 `AiRecruitClient`。后续 `/results`、`/finish` 和心跳使用同一租约；心跳返回 `taskLeaseState=ACTIVE` 时还必须通过 `SearchTasks/patchTask` 回写当前任务的新代次和到期时间，不能只更新客户端级快照。执行守卫只在客户端 `currentTaskId` 明确匹配目标任务时采用客户端租约，任务与客户端都有到期时间时取较新值，并统一支持 Date、毫秒数和 ISO 时间解析。`request.js` 返回的业务失败 envelope 必须先通过统一成功校验，不能把本地任务标成已结束而后端仍保持运行。客户端会话身份可以用于控制未领取租约的 `WAITING` 任务，但租约代次只在客户端当前任务匹配时回填，禁止借用其他任务的租约。`/create`、`/current`、`/execute` 还必须返回或回填冻结的 `configSnapshotJson/executionSnapshotJson` 与 AI 任务身份，`/current` 的空字段不能覆盖本地已有任务和渠道快照。
12.1 BOSS 推荐执行器由自动搜索和手动搜索共用，但上下文来源不同：`SYSTEM` 自动任务优先读取任务冻结配置，`USER_CLICK` 手动任务优先读取渠道执行快照并使用冻结配置兜底。只有 AI 寻聘任务缺失 BOSS 筛选时才归一为三项全部“不限”；普通非 AI 搜索继续使用历史默认筛选，禁止把 AI 默认值下沉到通用归一化函数。
13. BOSS 推荐页的判定、筛选和职位选择点击前统一检查可见 `div.vip-mask`。遮罩存在时只等待 DOM 消失，超时返回 `BOSS_PAGE_OCCLUDED`；首次 CDP 报 `vip-mask` 遮挡时允许等待并重试一次，不删除遮罩、不向遮罩下层发送穿透点击。
14. `MainLayout` 仅在 Electron 客户端挂载 `AiRecruitRuntimePanel`。面板读取 `AiRecruitClient` 的日计划、最近任务事件、`replyRun` 和脱敏候选人状态，不直接调用业务写接口；候选人动作与附件状态由 SSE 和回复执行器实时更新。`replyRun` 累计本轮分类统计、当前候选人序号、已尝试人数和 `candidateLimit=100`，`replyCandidates` 只包含已经由逐人 `scan-result` 成功落库的当前候选人及历史已执行候选人。
15. BOSS 推荐列表先按任务和批次去重，`runAiRecruitPrefilterBatch` 在 POST 前注册 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` 等待器，只接受同时匹配 `taskId + taskChannelId + prefilterBatchNo` 的事件。批次完成只使用 SSE，不提供状态查询或轮询兜底；SSE 丢失时等待 5 分钟总超时后停止当前爬取流程。结果按 `uniqSign` 回到本地候选人，`PASS/UNKNOWN` 进入详情评分，`REJECTED` 跳过；POST 失败后保留 30 秒观察窗口接收可能已受理批次的 SSE。预筛累计人数不足 `batchSize` 且仍可翻页时继续扫描；列表耗尽或下一轮返回空页时，已有 `PASS/UNKNOWN` 直接进入开批，空页不重复提交预筛，也不因 `hasMore` 形成无限循环。
15.1 `/results` 的条件解析按“渠道任务值 > 请求值 > 会话历史初始值”执行。AI 自动任务的渠道和请求都为空时允许请求发出，由后端读取当前用户 `conversation_history.initial_search_condition_id` 兼容旧结果表非空字段；普通非 AI 任务仍在前端要求 `searchConditionId`。结果保存失败、响应缺少候选人映射或推荐流程失败必须抛出结构化错误并向上传播，不能再以 `taskResumes=0` 继续并最终返回任务成功。
16. `FILTER_AND_GREET` 在 `/execute` 领取租约并合并执行快照后、`setPhase("OPENING")` 和显示 BOSS 蒙层前调用 `/ai-recruit/task/greeting-quota/precheck`。预检查只依赖任务、渠道和租约，不要求候选人结果行；额度为 0 或接口失败时直接结束当前职位，不打开推荐页、不执行 RPA。通过后把 `aiUsedCount/effectiveRemainingCount/allocatedLimit` 写入现有本地额度 Map，批次人数按实时剩余额度限制为最多 5。每位候选人收藏成功或已收藏时，在详情关闭前由 `createDetailGreetingBatch` 调用单人 `runAiRecruitSearchGreetingLoop`，每次真实 BOSS 点击前继续调用 `/ai-recruit/task/greeting-quota/check` 作为最终闸门；`ALREADY_COMMUNICATED` 跳过当前候选人，服务端沟通额度耗尽时停止发送，完成本批余下收藏再退出。页面权益弹窗、登录失效、校验异常等中断下一人操作。
16.1 真实 BOSS 打招呼成功后，客户端先扣减本地剩余额度，再调用 `candidate-action-result`。回传模块对同一不可变 payload 最多尝试 3 次，等待间隔为 500ms、1000ms；`idempotencyKey` 不变化，后端重复请求按已沟通成功返回，不会重复写入或重复计数。只有回传成功后才继续下一个候选人；全部重试失败时停止当前职位并记录尝试次数，避免出现“计数未落库但继续打招呼”。
16.2 `bossRecommendDetailGreet.js` 只处理本次打开的推荐详情，在主文档及可见推荐 iframe 中确认发送提示或继续沟通。已发送后清理提示失败仍回传成功并中断。候选人别名仅保存在当前执行期，不回列表重发。仅筛选无打招呼回调。
17. 后端默认开启回复任务自动物化。自动搜索完成后日计划进入 `REPLY_WAITING`，并按 30-120 分钟随机等待；正式构建不展示手动入口，开发/测试构建在客户端会话可执行、BOSS 已登录且自动搜索已完成时展示“手动触发回复任务”。`COMPLETED`、`REPLY_WAITING`，以及历史 `STOPPED + CLIENT_CLOSED/TASK_LEASE_LOST/SESSION_SUPERSEDED` 均可调用 `POST /ai-recruit/task/reply-task/trigger` 立即排队，`REPLY_RUNNING` 只返回当前任务而不会重复启动；其他 `STOPPED` 原因仍不可触发。客户端崩溃后新会话替换旧会话时，旧会话 `close_reason` 保持 `SESSION_SUPERSEDED`，但当前 `taskKind=REPLY` 的任务、渠道和日计划必须记录 `TASK_LEASE_LOST`，避免把可恢复租约中断误写成账号级会话终态；历史 `SESSION_SUPERSEDED` 只作兼容恢复原因。正常关闭客户端时只结束当前回复轮次并由后端重新随机 30-120 分钟，跨业务日进入 `COMPLETED`，不再把当天日计划永久置为 `STOPPED`。手动和自动共用任务创建、职位串行、租约、执行、动作回传和结束逻辑，`trigger_source` 仅用于审计；整轮结束后两种来源都会重新计算下一轮等待时间。`REPLY_RUNNING` 时运行状态卡片下方展示“停止本次回复”，二次确认后调用 `POST /ai-recruit/task/reply-task/stop`；前端先登记当前任务和租约的用户停止标记，再取消脚本，执行器以 `STOPPED/STOPPED_BY_USER` 收尾并继续解锁 BOSS 页签。等待状态不展示停止入口，自动回复开关和日计划不被关闭。
18. 搜索任务 SSE 只承担低延迟唤醒。`AI_TASK` 的 `TASK_CONTEXT / CHANNEL_CONTEXT / STEP_COMMAND` 必须同时满足 `taskKind=SEARCH`、当前 `clientSessionId/sessionEpoch` 一致、任务 ID 和租约代次有效；`AI_RECRUIT_DAY_PLAN` 的 `DAY_PLAN_SNAPSHOT / DAY_PLAN_CHANGED` 必须带 `currentSearchTaskId`，且 `ownerClientSessionId` 为空或等于当前会话。命中后统一调用 `SearchTasks/resumeFromCurrent`，不从 SSE 直接生成任务或执行步骤。本地 `runningTaskId` 或 runtime `queue` 非空时跳过；同一会话同一任务合并进行中的 Promise，并在 5 秒窗口内去重。不同会话或不同任务不会复用旧唤醒结果，事件丢失时继续由 10 秒 `CurrentTaskPoller` 和 `/current` 兜底。

### BOSS 权益抽屉关闭（2026-12-03）

账号权益和单个职位权益接口返回后，右侧 H5 抽屉不会自动关闭。`bossRightsDrawer.js` 同时识别
`iframe[src*="/vip/privilege/boss"]` 和 `iframe[src*="/vip/paid_rights_use"]`，并要求
可见 `.iframe-box-shade`。点击点被限制在遮罩内部、抽屉左侧至少 12px，且必须由
`document.elementFromPoint` 精确命中遮罩本身，随后通过现有受限 CDP 通道发送
`mouseMoved -> mousePressed -> mouseReleased`。点击后 3 秒内轮询，只有权益 iframe 与遮罩
同时消失才算关闭成功。采集器在 `purchased.normalize` 和 `accountPrivileges.normalize` 后分别
调用关闭步骤；关闭失败使对应权益阶段失败，不回退 Esc、URL 导航、删 DOM、DOM click 或黑盒坐标。

### 招聘侧运行状态读取边界（2026-11-23）

招聘侧 AI 寻聘聚合查询会读取 i快招同步的客户端投影，展示客户端会话和 `clientDisplayStatus`。该状态必须按当前 BOSS 账号匹配；当前账号没有匹配客户端时，招聘侧不借用其他账号状态。招聘页面中的本地 `127.0.0.1` 健康探测只用于满足浏览器用户手势下的协议唤起，不写入服务端运行状态，也不能替代会话、心跳或任务 SSE。

账号登录态、权益和客户端运行态分别以账号投影、客户端投影和后端会话事实为准。`AiRecruitClient.session/open`、10 秒心跳、`SESSION_CONTEXT_CHANGED` 重开和退出清理仍是客户端运行事实的唯一链路；页面卸载或健康探测成功不能推导任务正在执行。招聘侧客户端在线状态是“桌面端会话在线 + 招聘 noauth Token 可用”的合并投影：Token 状态接口存在且返回 `expired=true` 或读取失败时上报无效，i快招使用会话 `last_error_code=RECRUIT_ACCESS_TOKEN_EXPIRED` 让所有客户端投影事件输出 `OFFLINE`。若实际 noauth 请求被招聘拒绝，客户端不再等待租约自然超时：本地任务停止后发送 `CLOSED` 心跳，复用 `TASK_TERMINATED / AI_RECRUIT_CLIENT_TERMINATED` 既有通知，标题和正文与客户端关闭完全一致。旧 Token 代次的迟到失败不会影响重新授权后的新会话。

### WebContentsView 生命周期

`TabManager` 统一持有主页、BOSS 单例、BOSS 详情和普通招聘站页签。BOSS 站点关闭页面或
renderer 退出后，`WebContentsView.webContents` 可能变成 `undefined`；所有导航、布局、查询、
窗口打开回调和自动化入口必须经过 raw/usable getter，不能直接解引用。失效页签按 tab 对象
身份幂等移除，并清理 `activeId/homeTabId/bossTabId/bgRenderId`；旧 WebContents 的延迟
`destroyed` 事件不能清理已经重建的活页签。失效 native view 不再执行
`setBounds/setVisible/removeChildView`，由 Chromium 回收。自动化 runner 收到失效事件后中止旧
Playwright Page 并返回 `TAB_NOT_FOUND`；BOSS 登录监视在下一轮轮询按需重建单例。automation
overlay 遵循同一规则，失效 view 丢弃后下次展示重建。

页签和蒙层的 z-order 调整同样属于原生生命周期边界。自动化蒙层按
`IDLE/PREPARING/VISIBLE/CLOSING` 维护任务级生命周期：任务开始时等待本地内容加载完成并挂载一次，
任务结束时按 owner 摘除一次。页签激活、窗口 resize、BOSS 整页导航和 SPA 路由变化只更新蒙层
`bounds/visible`，不得调用 `addChildView` 或 `removeChildView`。用户提前切到 BOSS 时，导航继续在
稳定蒙层下方执行，RPA 只有在 `showOverlay` 返回 `ready=true` 后才能开始。

只有新页签第一次挂载这类真实拓扑变化才允许把已挂载蒙层重新置顶；`removeChildView + addChildView`
和导航事件中的重复置顶仍然禁止。普通 search、reply 和 BOSS 权益采集任务共用该生命周期，并由
“任务不并发”约束保证单一 owner。旧任务迟到的 hide 必须通过 owner 校验忽略，不能关闭新任务蒙层。

## 依赖方向

```text
pages/layouts/components
  -> store
  -> api
  -> util/pluginSrc

electron renderer
  -> preload typed bridge
  -> Electron main IPC
  -> WebContentsView / site sessions / OS capabilities
```

禁止方向：

- `src/api/`、`src/store/` 和纯工具模块不得导入页面或布局。
- Electron renderer 不得直接使用 Node.js 或 Electron main 模块。
- Web SPA 不得假定 Electron bridge 一定存在；客户端能力必须有浏览器或插件降级路径。
- 主进程能力不得无筛选地暴露给远端页面，IPC 参数和 URL 必须保持现有校验边界。

## 扩展点

- 新增招聘渠道：同时核对 `src/pages/search/channel/`、`src/pluginSrc/channels/`、`src/store/modules/ChannelConfig.js`、任务协议和对应 Electron bridge。
- 新增搜索/推荐任务：核对 `src/store/modules/SearchTasks.js`、`src/api/`、`src/pluginSrc/util/taskResumeBridge.js` 和 `docs/05-api-contract.md`。
- 新增站点自动化：优先沿用 `src/util/automation/toolCatalog.js`、runner 和 Electron preload 的受控协议；不要绕过取消、超时、登录态和风控处理。
- 修改 BOSS 快照：同时核对 `bossSnapshotCollector.js`、`bossSnapshotNormalizer.js`、`BossData.js`、`TabManager.ts` 的 BOSS 单例页签激活、matcher 和持久化白名单；分页还涉及 `cdpInputDispatcher.ts` 的 iframe + open shadow root 深度选择器。
- 修改回复任务：同时核对 `aiRecruitReplyTaskRunner.js`、`bossReplyScanner.js`、`ReplyTaskApi.js`、`AiRecruitClient.js`、SSE 分发和 Electron `automation:clickOnTab` 的 hover/点击协议；固定文案不允许回退 `automation:typeBossReplyMessage` 编辑器输入。
- 修改回复权益弹窗：同时核对 `bossEntitlementDialog.js`、`bossReplyScanner.js`、`aiRecruitReplyTaskRunner.js` 和后端 `afterReplyChannelFinished()/isAccountLevelStop()`；弹窗只能关闭，不得点击购买或支付，错误码不得改成账号级关键字。
- 修改回复任务触发或停止：同时核对 `SettingsModal.vue`、`AiRecruitRuntimePanel.vue`、`aiRecruitFeatureFlags.js`、`aiRecruitReplyTask.js`、`ReplyTaskApi.js`、`AiRecruitClient.js` 和日计划 `COMPLETED/REPLY_WAITING/REPLY_RUNNING` 状态；正式包默认隐藏手动触发测试入口，手动立即执行与运行中停止都不得绕过后端会话、epoch 和任务租约校验。
- 修改列表预筛：同时核对 `aiRecruitPrefilter.js`、`SearchTaskApi.js`、`IndexPage.vue`、SSE 分发和后端 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` 事件字段。
- 修改自动打招呼：同时核对 `aiRecruitSearchGreetingRunner.js`、`aiRecruitCandidateAction.js`、`SearchTaskApi.js`、`IndexPage.vue` 和后端 `greeting-quota/check` 字段。
- 修改运行状态面板：同时核对 `AiRecruitClient.js`、`aiRecruitRuntimeState.js`、日计划 SSE 字段、任务 SSE 活动和回复附件状态，不得把候选人聊天正文或原始 BOSS 标识带入展示。
- 修改客户端唤起：同时核对 `src/pages/login/ClientLauncher.vue`、`src/util/clientBridge.js`、`electron/src/main/util/deepLinkCodec.ts` 和 `docs/client-launcher-flow.md`。
- 修改 AI 寻聘客户端会话：同时核对 `src/util/aiRecruitClientSession.js`、`src/util/aiRecruitApiError.js`、`src/util/aiRecruitChannelSync.js`、`src/store/modules/AiRecruitClient.js` 和 SSO 页面。
- 修改渠道能力或兼容版本：同时核对 `src/util/aiRecruitChannelAdapter.js`、`bossSnapshotNormalizer.js`、`BossData.js` 和 `channel-state` 请求构造。
- 修改发版：核对 `electron/electron-builder*.yml`、发布脚本和环境变量文档，不在仓库记录证书或密码。

## 已知边界

- BOSS 职位分页器位于 iframe 当前视口外时，采集器先向职位 iframe 可见区域发送原生 `mouseWheel`；若滚动后仍不可见，再在同一 BOSS tab 内对 `part="next"` 执行 `scrollIntoView`，然后重新探测并执行可信点击。两条路径都不使用 DOM `scrollTop`，也不会操作 i快招主页。
- BOSS 权益菜单不允许位置回退：找不到 `.more-operate` 或精确“剩余权益”时必须失败关闭；`.job-operate-wrapper`、`.operate-popover` 和“更多”都不能作为权益点击目标。CDP 确认点击坐标被祖先或其它节点覆盖时返回 `ELEMENT_OCCLUDED`；普通点击在后台页签 `elementFromPoint` 返回空时只记录诊断，`剩余权益` 的严格点击则要求明确命中并在释放前再次校验，不能向已变化坐标发送正常 mouseUp。
- “剩余权益”首轮定位、菜单、严格命中或职位列表路由失败时最多重试一次。重试前必须重新导航并等待职位列表接口，第二次重新定位完整链路；`API_TIMEOUT` 表示点击可能已经触发，响应解析、目标非法和取消也不得进入重试。
- 账号权益入口不能依赖全文文本搜索。当前 BOSS 页面存在多个页面级操作入口，入口定位必须限定 `#header` 并优先使用 `[ka="header_nav_rights"]`；职位列表到用户中心是该入口的正常导航，必须保留。如果 BOSS 改版导致该属性缺失或跳到发布职位等未知路由，采集应失败关闭并保留旧快照，不得回退为任意“账号权益”文本或整页坐标点击。
- BOSS 权益接口返回后，账号权益和职位权益右侧抽屉都通过点击左侧 `.iframe-box-shade` 关闭。安全点必须位于遮罩内部、抽屉左侧至少 12px，并通过 `elementFromPoint` 精确命中遮罩；关闭后必须确认权益 iframe 与遮罩同时消失。找不到安全点或关闭超时返回稳定错误码，不能盲点、按 Esc、删 DOM 或穿透遮罩；成功收尾仍必须探测 DOM，不能只用顶层 URL 判断页面是否已恢复。
- BOSS 推荐页的 `div.vip-mask` 是页面业务遮罩，自动化不能通过 DOM 删除绕过。职位选择、筛选和推荐操作在遮罩可见时必须等待其自然消失；等待超时或首次 CDP 命中被该遮罩覆盖时，返回稳定错误并允许一次等待重试。
- BOSS 快照采集使用 `[BOSS采集] step=<step> phase=<START|SUCCESS|FAILED|SKIP|REUSE|CANCELED>` 记录分步日志。顶层阶段覆盖账号、完整职位、单独职位权益和账号权益；子步骤覆盖请求监听、页面导航、响应等待、归一化、分页点击、更多菜单、剩余权益点击、路由守卫、快照提交、页签恢复和蒙层关闭。失败日志必须保留稳定错误码与错误消息，且不得把 Cookie、Token 或完整敏感 URL 写入诊断参数。
- 回复任务使用 `[任务流程] [AI寻聘回复任务] step=<step> phase=<phase>` 记录分步日志，覆盖任务受理与忽略原因、BOSS 消息页和实际页签 URL、职位切换、未读筛选、虚拟列表扫描、扫描上报、候选人选择、固定文案与工具动作、附件截图/上传/评分/导入和最终 `finish`。空扫描必须同时记录候选卡片数、可见卡片数、列表容器和页面 URL；候选人标识、文件标识和 URL 查询串继续脱敏。

- AI 搜索执行守卫按当天冻结的 `filterMode` 判断时间窗：`SEARCH + FILTER_ONLY` 使用 `00:00-24:00`；`FILTER_AND_GREET`、`REPLY` 以及缺失或非法配置使用 `08:00-24:00`。`IndexPage.vue` 在没有显式上下文时从任务配置快照、渠道 `searchTaskConfig` 和手动执行快照构建上下文；前端不恢复后端已停止的凌晨打招呼任务。时间窗和执行守卫通过后，`FILTER_AND_GREET` 还要通过启动前沟通额度预检查才允许打开 BOSS。
- 根 `package.json` 的 `test` 当前是占位命令；现有纯函数测试位于 `src/util/*.test.js`，使用 `node --test` 执行。
- Web 主体是 JavaScript/Vue，Electron 主体是 TypeScript/React，不能把一侧的类型约束直接视为另一侧的保证。
- 现有 `docs/*.md` 中有历史方案和“待补”描述，必须与当前代码、配置和接口实现交叉核对。
- 招聘站点自动化受外部页面结构、登录态和风控影响；本地单测不能替代真实站点长跑验证。
- BOSS 本地快照只在 Electron 客户端产生；浏览器模式不触发采集，也不把本地快照视为后端权威数据。
- BOSS 快照采集按“页面就绪 45 秒 + 页面就绪后接口响应 30 秒 + 整轮 180 秒”分段计时。打开主签后直接进入用户中心，账号成功后才导航职位列表；账号失败立即跳过职位和权益，职位失败或列表不完整时跳过购买/账号权益。权益目标只使用本轮完整职位快照，禁止回退上一轮 `BossData.jobList`，失败日志保留旧快照时同时标记其不可作为本轮结果。
- BOSS 自动采集当前临时关闭；用户可在 Electron 设置页手动触发强制采集。采集复用 BOSS 主签在后台执行，active 页签保持不变，i快招页面不参与导航、点击或滚动。职位列表使用 iframe + shadow DOM 分页 RPA：按 `part="next"` 点击并监听每一页自然接口响应，最多 50 页；每页响应后先检查当前页开放购买职位，首次命中只采集一次购买权益并继续分页。`hasMore=false` 或累计数达到 `totalSize` 即停止，第一页已完整时不会触发分页，最终全部页合并数等于 `totalSize` 时返回 `jobsComplete=true`，否则保留 `PARTIAL`。
- BOSS 运行面板登录态与完整快照状态分离：常驻监视确认后立即显示登录/退出，不等权益采集；刷新后监视未回填前显示“检测中”。`AiRecruitClient.channelLoginState` 仍只代表后端渠道状态，不能作为本地页面登录事实。
- BOSS 回复页左侧未读会话尚未取得完整 DOM 样本；当前扫描选择器兼容稳定 class、`data-*` 和 unread badge，必须用真实账号完成未读扫描、职位切换、发送和三个工具栏动作验证。
- 回复附件只允许通过 BOSS 附件预览 iframe 截图，不下载原始附件。附件可用时前置动作全部 `SKIPPED`；附件 PDF viewer 的 `.bzl-office-pdf` 是首选滚动容器，真实滚动增量和 iframe 视口高度是拼接事实，滚动后必须等待连续稳定帧并明确判断底部。附件不可用时先打开在线简历，在外层 `.resume-detail-wrap` 计划滚动 3-6 轮，目标停留 4-8 秒。原生滚轮在调用处反转输入符号，CDP 保留页面方向。同一容器的 `scrollTop` 相对本轮起点沿请求方向变化至少 1 像素才算成功，正常结束后关闭，再探测求简历按钮。求简历可直接操作时跳过固定文案；不可操作时先发固定文案，并在紧邻的求简历动作中最多等待 6 秒工具栏刷新。固定文案只使用 BOSS 常用语第一条，先 hover 第一行再点击仍不可见的 `.phrase-send` 是不可接受的；必须等待行内发送按钮真实可见后点击，并在消息气泡确认第一条文本。在线简历只用于浏览，不解析正文、不参与评分；查看失败是非致命降级，普通失败会关闭弹窗，用户停止或其他致命终止则保持页面现状。截图完成必须立即关闭附件预览，评分轮询和导入期间不得继续占用 BOSS 弹窗；客户端重启后不恢复已经点击但未完成的候选人。
- 回复动作以服务端 `missingActions` 和 `actionState` 为准。后端默认只返回固定文案和求简历；桌面端不得为未返回的换电话、换微信补 `PENDING`。后端显式开启交换动作并返回四项时，运行面板继续动态展示四项，不需要前端版本开关。
- 回复任务遇到 BOSS 沟通/回聊权益弹窗时，只允许关闭弹窗并将当前职位结束为 `BOSS_ENTITLEMENT_REQUIRED`。该错误是职位级停止，当前职位的剩余候选人不继续，但同一日计划仍处理下一个 `WAITING` 职位；任何购买、支付或遮罩穿透都不得由自动化执行。
- BOSS 页面被站点关闭或 renderer 退出后，旧 tab 会以失效事件退出注册表，当前自动化返回 `TAB_NOT_FOUND`；再次执行必须重新获取 tabId。失效 native view 不主动 `removeChildView`，仍需在 macOS/Windows 安装包验证不会残留遮挡或影响点击命中。
- 客户端会话尚未与真实 i快招后端完成 `session/open`、心跳和 `SESSION_CONTEXT_CHANGED` 联调；双 BOSS 账号切换、断网和弱网恢复仍需要桌面安装包 E2E。
- 左侧“招聘中职位”必须同时满足在招、`jobProfileEnabled=true` 和 `aiRecruitEnabled=true`。`application/position` 提供在招白名单和开关字段，职位详情中的 `positionHarnessSwitch` 可覆盖同名字段；接口不可用时保留原列表，接口可用但双开关不完整时隐藏并清空无效当前职位。
- 职位画像和重试配置卡的 BOSS 职位下拉只使用 `BossData.jobList` 中具有 RPA `externalJobId/encryptJobId` 的开放职位。完整职位快照属于当前 BOSS 账号且不在采集中时，卡片可先读取 `manual-search-context?displayOnly=true` 回显招聘侧原关联；展示态允许当前客户端会话尚未进入 `READY/BUSY`，但固定不可执行。搜索执行仍使用严格上下文，要求筛选模式与时段、配置同步、`clientSessionReady=true`、`bindingStatus=ACTIVE` 且选中职位等于招聘侧已接受职位。历史只读卡和已执行重试卡跳过请求，相同 `headcountId + chatId` 的展示或严格请求分别合并。
- BOSS 账号或公司切换后，`manual-search-context` 返回最新原绑定和具体 `CHANNEL_ACCOUNT_MISMATCH/EXTERNAL_COMPANY_MISMATCH`，不再用错误中断上下文。前端只回显当前账号和公司一致的原关联，不把旧 `externalJobId` 放进可执行选择；下拉使用 `bindingLocks` 排除其他系统职位占用的当前账号渠道职位，当前职位自己的绑定不排除。改绑使用当前账号、BOSS 用户、公司身份和原 `bindingVersion`，选择后立即保存并重读上下文，成功为 `ACTIVE` 后才允许搜索；不在点击搜索时静默修改招聘关联。

## 2026-12-10 本地运行日志

SPA 经 preload 将结构化事件传给 Electron 主进程，主进程仅接受受信主页主框架并复核白名单后落盘。

本地运行日志的字段协议由 Web 与 Electron 共同引用 shared/runtimeLog.mjs。任务相关的异步操作在发起时保存上下文，主进程串行写入数据与丢失计数。

Electron powerMonitor 接收系统电源事件并记录到本地。仅向主页发送休眠与唤醒通知。SPA 使用休眠代次隔离旧的搜索和回复操作，新会话心跳确认前暂停派发。

## 2026-12-17 职位翻页遮挡处理

BOSS 权益采集翻页前间隔 150ms 确认页码和按钮位置、尺寸稳定。点击被遮挡后每 500ms 重新定位，最多等待 5 秒。jobs.next_page_occluded 记录页码、遮挡 class 和白名单提示词。

## 2026-12-17 优先采集开放职位

权益采集优先选择「开放中」，按 type=5 和当前页码匹配职位响应。已选中时复用本轮导航后的响应，未找到标签时沿用全部职位流程。

siteNetwork.waitForResponse 增加可选 query 参数，缓存和实时响应按路径及参数匹配。旧壳由采集器过滤其他响应。

## 2026-12-17 开放职位诊断

采集器使用 WeakMap 关联开放职位原始行，按分页合并后的最终对象取值。原始行仅留在当前页面内存，导出时随可选 jobBatch 交给可信主页的 runtimeLog:export。主进程校验来源、时间、批次和开放状态，追加 jobs.raw 至日志临时文件后原子替换。旧客户端仅保留解析原因码，不缓存原始行，不弹出合并提示。原始行不进入 Vuex、轮转日志或业务同步。

## 开放职位与账号权益的采集顺序

采集器只对匹配「开放中」筛选和页码的响应传入 openJobsOnly。分页归一化时确定状态和权益，下拉、诊断和上报共用标准状态。购买职位仍在分页内触发独立权益采集，账号额度独立采集。见 [066](../../requirements/huang218/066-boss-default-account-pool.md)。

## 2026-12-22 搜索任务交接

搜索按执行器的实际结果结束。旧执行与停止清理均退出后再调度新任务，停止会注销预筛和评分等待。重复执行返回 SKIPPED 时只重试，超时按失败处理。

## 2026-12-22 推荐简历首屏复用

Web 推荐长图复用通过非空和布局检查的首屏，滚动验证后沿用分片覆盖范围计算下一屏。截图结束仍恢复原视口。Electron 输入桥接、回复附件和上传协议不变。

## 2026-12-22 推荐简历采集统计与提示

推荐采集按任务执行在内存中统计上传成功、最终失败、各阶段失败。执行器同步任务卡，状态刷新保留统计。渠道完成复用 errorCode 和 errorMessage，不新增持久化字段。
