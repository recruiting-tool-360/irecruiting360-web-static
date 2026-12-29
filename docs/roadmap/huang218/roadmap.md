# irecruiting360-web-static：路线图

最后更新：2026-12-29

## 回复附件动态加载

[附件页面节点变化](../../requirements/huang218/104-reply-attachment-page-count.md) 已在合成文档上验证 17 片连续拼接。待用真实 BOSS 多页 PDF 复测懒加载和不同缩放比例。

## 回复目标复核

[点击重排和会话切换](../../requirements/huang218/103-reply-click-recheck.md) 已通过隔离 Electron 页面验证，待 Web 和桌面端配套真机复测。

## 回复任务原生选择器

[回复页面和共用权益弹窗](../../requirements/huang218/102-reply-native-selectors.md) 已移除定位属性，已在本地 Electron 模拟页面验证控件重排、会话复用和同源 iframe。待真实客户端回归。

## 回复任务在线简历滚动方向

[方向转换与位移校验](../../requirements/huang218/101-reply-online-resume-direction.md) 已通过本地 Electron 模拟弹窗验证，待真实客户端复测。

## 候选人详情内发送招呼

[详情打招呼](../../requirements/huang218/100-detail-greeting.md) 已完成本地模拟，待 BOSS 真实账号和计数联调。

## BOSS 图片版下载广告

已支持[图片版首登广告](../../requirements/huang218/097-login-download-ad.md)，仅按专属 DOM 识别，本地模拟已验证嵌套业务弹窗、关闭节点复用、点击前遮挡和遮罩退出视口，待真实账号首登复测。

## 回复任务在线简历只使用滚轮

已[移除在线简历 DOM 滚动](../../requirements/huang218/099-reply-online-resume-wheel-only.md)，模拟验证无位移时正常关窗、用户停止时保留弹窗。真实客户端待验证。

## 清空搜索复用打招呼的互动导航

清空搜索与打招呼共用互动菜单入口，待实机验证两种布局。

## 权益采集关闭 BOSS 首登客户端下载广告

首登客户端下载推广已接入采集前检查和菜单受阻后的复查。基于截图识别，待真实账号验证页面结构和关闭控件。

## 采集前和异常后的残留权益抽屉清理

已实现采集前即时探测与失败清理，待在 BOSS 真机验证账号权益、职位剩余权益、付费弹窗及延迟关闭。

## BOSS 账号权益入口点击与抽屉校验

已完成精确点击和单次补点保护。待真实 BOSS 账号验证权益入口、延迟打开及抽屉关闭。

## 画像下拉编辑回显未关联文本

最高学历、院校等下拉框保留无知识库关联的原文，字典加载不改变画像，临时选项不作为 ID 回传。

## 画像草稿隐藏版本号

未发布画像仅显示“草稿”，正式画像继续显示版本号。保留保存及冲突校验所需的基础版本。

## 简历取帧耗时诊断

已补充分段日志。待 Windows 实机对照电源、心跳和逐帧耗时，复查主进程耗时短但主页等待长的案例。

## 任务后台执行保护

已完成本地任务保护、首屏主动重绘和心跳诊断。待 Windows 笔记本在省电模式下对比接电与电池供电、遮挡与最小化，核验取帧、心跳间隔和停止后的资源释放。

## 招聘画像模板与默认十三薪

已实现。待联调新增维度、历史画像等值保存及搜索前版本检查。

## 搜索简历重绘和拖动超时

已实现，待桌面实测后台静止页、最小化、迟到输入及不同缩放比例的拼接。

## 搜索自动打招呼保留当前标签

已实现，待客户端真实环境验证。

## 搜索简历末屏容错

已实现连续覆盖至少 95% 时的末屏停滞处理。待实机复测不同缩放比例下的尾差、正常补截和取消。

## 画像月薪统一为元

已实现，待真实环境联调。

## 画像评分格式和多轮确认

已实现，待真实环境联调。

## 加减分确认与历史空分值兼容

已实现，待真实招聘账号与模型联调。

## 年龄回显与画像版本冲突提示

本地组件验证通过，待真实职位联调。

## 多轮权重确认与主动展示画像

已实现。待验证真实招聘版本变更、网关模型意图识别和桌面端操作。

## 重新搜索配置卡展示画像版本

已完成两个入口的版本标识和启动时版本记录，待真实招聘会话联调。

## 职位画像相同内容不升版

已完成本地实现。待跨服务联调手动保存、对话修改、重复提交和并发冲突。未连接生产环境。

## 待确认方案版本校验与自动搜索

前后端同步发布。上线前联调跨日任务、同版本补分、V3 到 V5、同编码状态变更、多端并发及查询超时。

## 搜索前确认是否放弃权重修改

先发布 i快招服务端，再发布 Web。联调时覆盖多端补分、版本更新、切换会话和取消后的增量搜索。

## 职位画像权重确认

联调时核对多轮补分、重新打开会话、取消修改、历史非 90 分画像及版本冲突。未完成确认前禁止保存及搜索。

## 职位画像版本校验

先部署招聘后端 i 快招代理，再协调发布 i 快招后端和 Web。i 快招调用代理 save-checked，代理沿用平台原 /profile/save 接口，无需发布画像平台。旧请求缺少基线时拒绝保存。

## 职位画像规则与搜索保存

[076 职位画像规则](../../requirements/huang218/076-profile-rules.md) 已完成本地验证。待联调招聘正式画像读取、编辑保存后重新读取、首次发布与重复搜索，核对版本号及字段。未改数据库结构，未回填历史数据。

- [后台登录监视焦点保护](../../requirements/huang218/072-boss-monitor-focus.md) 已通过模拟测试，待 macOS 实机验证。

- [招聘授权约束自动采集](../../requirements/huang218/071-boss-collection-auth.md) 已完成本地验证，待 QA2 联调。

- [搜索和回复简历滚动日志](../../requirements/huang218/069-resume-scroll-log.md) 已接入，待 QA2 新版客户端验证。

- [职位列表原始响应导出](../../requirements/huang218/068-job-list-response-export.md) 已实现，待新版客户端在 QA2 验证。

- 已实现服务端签发职位快照版本，待 QA2 跨设备及新旧客户端联调。

- [开放职位默认账号池](../../requirements/huang218/066-boss-default-account-pool.md) 已实现，待真机核对购买职位、账号额度和旧布局。保留 065 的不限查看权益展示。

- 已补充搜索简历截图滚动诊断，待新版 Windows 客户端复现并核对实际输入和位移。
- Web 和 Electron 已实现日志与开放职位一次保存，旧版只保存普通日志。待 Windows 升级包和真实 BOSS 多页数据验证。

- 画像标签编辑与 BOSS 消息导航已在本地实现。待验收：在 QA2 从互动页启动回复任务，再从结果卡片发起立即沟通；复核对话修改标签后的保存与回读。

- 已实现回复附件截图拖动优先，待在真实 BOSS 客户端复测系统悬浮滚动条。

- 回复任务的附件简历先确认滚动到顶部，按实际覆盖区间拼接，确认稳定到底后才上传评分。

- 已完成 AI 寻聘符合条件人才数量展示修复：状态卡完成态不再使用各渠道抓取数 `totalResultsCount`，改为使用评分批次完成事件回写的 `passedCount`；搜索和推荐完成态统一展示“已抓取 N 条符合条件人才数据”，与最终完成结果人数一致。目标文件 ESLint、`yarn build` 和差异检查通过；真实“抓取 10、通过 5”的 SSE 链路待复测。见 [2026-12-08-001](../../ai_log/huang218/2026-12-08-001-ai-recruit-qualified-count-display.md)。

- 账号和职位权益抽屉首次关闭超时后重新探测。仅在原页面仍能命中左侧遮罩时补点一次，记录两次探测和点击、轮询耗时。

- 已完成 BOSS 职位分页内联购买权益：第一页继续先监听职位接口再点击职位管理菜单，每页响应后先检查开放购买职位；首次命中只触发一次“更多 → 剩余权益”，关闭抽屉后继续当前分页，正常路径不再额外进入职位列表或等待第二轮 `/job/data/list`。跨页单次命中测试、定向 28 个和全量 277 个 Node 测试通过；根 lint 0 error，目标 ESLint、语法、Web build 和差异检查通过；真实 Electron/BOSS 跨页触发与抽屉关闭后继续翻页待复测。见 [057](../../requirements/huang218/057-boss-pagination-inline-purchased-privileges.md)。

- 已完成 BOSS 权益抽屉左侧遮罩关闭：账号权益和职位权益归一化后，分别识别对应 H5 iframe 和 `.iframe-box-shade`，只在抽屉左侧安全区通过 CDP 鼠标三连关闭，并以 iframe 与遮罩同时消失作为成功条件；无安全点或关闭超时失败关闭。定向 5 个、全量 276 个 Node 测试通过；根 lint 0 error，目标 ESLint、语法、Web build 和差异检查通过；真实 Electron/BOSS 两类权益抽屉关闭及后续完整采集待复测。见 [056](../../requirements/huang218/056-boss-rights-drawer-dismiss.md)。

- 已完成 BOSS 业务页菜单点击导航：权益采集和回复任务统一复用 BOSS 常驻主签，分别点击 `menu-manager-job`、`menu-im` 和顶部个人菜单 `menu_dropdown_usecenter` 进入职位管理、消息和用户中心；需要刷新接口时先切中间业务页再返回，导航同时校验页签 URL、document URL、loading、readyState 和关键 DOM，不再用业务 URL 直达。定向 5 个、相关回归共 32 个、全量 271 个 Node 测试通过；根 lint 0 error，目标 ESLint、语法、Web build 和差异检查通过；真实 Electron/BOSS 菜单导航与接口刷新待复测。见 [055](../../requirements/huang218/055-boss-menu-click-navigation.md)。

- 已完成 BOSS 回复任务附件 PDF 滚动截图拼接修复：真实 DOM 确认滚动器为 `.bzl-office-pdf`，一次滚轮实际推进 `295px`；截图改用真实 `scrollTop` 增量和 iframe 视口高度拼接，加入布局/画面稳定等待、底部检测、80 屏上限和跨域像素回退。定向 9 个、全量 286 个 Node 测试、目标 ESLint、根 lint、Web build 和差异检查通过；真实 Electron/BOSS 多屏 PDF 长图、上传和评分导入待复测。见 [054](../../requirements/huang218/054-boss-reply-attachment-pdf-scroll-stitch.md)。

- 已完成回复任务常用语第一条发送改造：固定文案不再写入 `#boss-chat-editor-input`，改为打开 BOSS 常用语，读取第一条 `title`，通过真实 hover 让行内 `.phrase-send` 出现后直接点击发送，并按第一条文本确认消息气泡；面板、第一条或文案缺失时以 `BOSS_REPLY_COMMON_PHRASE_NOT_READY` 停止当前职位，不回退编辑器，关闭面板失败也不回滚已确认的发送结果。定向 38 个、全量 284 个 Node 测试、目标 ESLint、根 lint、Web build 和差异检查通过；真实 Electron/BOSS hover、发送和后续求简历动作待复测。见 [053](../../requirements/huang218/053-boss-reply-common-phrase-send.md)。

- 已完成回复任务在线简历滚动与求简历动作修复：真实 DOM 确认 iframe 使用完整内容高度、实际滚动容器为外层 `.resume-detail-wrap`；滚轮改为外层视口命中，并要求原生/CDP/DOM 至少产生一次真实 `scrollTop` 位移。固定文案后的“求简历”增加独立 6 秒工具栏刷新等待，其他动作保持快速探测；用户停止时保持 BOSS 页面现状。定向 37 个、全量 283 个 Node 测试、目标 ESLint、根 lint、Web build 和差异检查通过；真实 Electron/BOSS 滚动、求简历确认气泡与停止保持待复测。见 [052](../../requirements/huang218/052-boss-reply-online-resume-scroll-and-resume-action.md)。

## 已完成

- 搜索末页 10px 容差与单份采集失败跳过，待 QA2 复测。

- 已完成 AI 寻聘 BOSS 简历详情离屏恢复：日计划连续处理候选人时，第二份详情已渲染 canvas 但 `resume-detail-wrap` 可见交集为 0；截图等待现在区分布局就绪与视口就绪，布局完成后主动把简历、详情滚动器和 iframe 链滚入视口，再回简历顶部继续长图。详情打开不因离屏提前失败，恢复后仍不可见才由页面层关闭重开一次。定向 7 个、全量 280 个 Node 测试、目标 ESLint、根 lint、Web build 和差异检查通过；真实 Electron 连续候选人截图、上传、`/detail` 和评分待复测。见 [051](../../requirements/huang218/051-boss-resume-detail-offscreen-recovery.md)。

- 已完成 AI 寻聘职位画像当前版本同步：招聘职位列表返回画像主体 ID、当前生效版本 ID/编码和状态，i快招按字段变化同步到 chat 并保留响应缺失的已有值；AI 搜索评分前按冻结画像 ID 重新查询招聘当前版本，查询或版本异常时失败关闭。既有 `searchConditionId` 兼容和非 AI 路径不变，不新增表结构，历史 NULL 版本后续同步自愈。i快招 60 个、招聘 10 个定向用例、前端 262 个 Node 测试、根 lint、目标 ESLint、Web build 和三仓库差异检查通过；部署后的真实版本发布与 Harness 请求待联调。见 [050](../../requirements/huang218/050-ai-recruit-position-profile-version-sync.md)。

- 已完成回复任务固定文案随机池：默认文案从 20 条索要附件简历话术中随机选择，真正执行 `REPLY_MESSAGE` 时重新抽样；后端显式配置的非默认文案仍原样优先。附件可用或可直接求简历的候选人不触发抽样，混合 Humanize 输入、发送校验和动作幂等协议保持不变。定向 34 个、全量 262 个 Node 测试、目标 ESLint、根 lint、Web build、Electron typecheck/build 和差异检查通过；真实 BOSS 随机发送、编辑器输入和消息气泡待联调。见 [049](../../requirements/huang218/049-ai-recruit-reply-message-pool.md)。

- 已完成回复任务在线简历浏览：附件不可用时先打开 `.conversation-main .resume-btn-online`，等待弹窗内容就绪后执行 3-6 次向下原生滚轮并停留 4-8 秒，再关闭并继续求简历优先和固定文案兜底。在线简历按钮、加载、滚动或关闭失败按非致命降级处理；用户停止、租约丢失、职位变化和 BOSS 权益不足仍失败关闭。不解析简历、不上传、不参与 Harness 评分，不新增接口或持久化状态。定向 33 个、全量 261 个 Node 测试、目标 ESLint、根 lint、Web build、Electron typecheck/build 和差异检查通过；真实 BOSS DOM、iframe 跨域和权益消耗待联调。见 [048](../../requirements/huang218/048-ai-recruit-reply-online-resume-view.md)。

- 已完成回复任务全量分类与混合 Humanize 输入：单职位一次扫描最多 100 人并整批只读分类，按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局排序；`FOLLOW_UP_CLOSED` 只跳过，不提前落库，其他候选人仍逐人 `scan-result` 后立即处理。固定文案改为 ASCII 键盘事件与中文逐字 `Input.insertText` 混合模式，加入字符级随机停顿和少量错字修正，发送前必须校验编辑器文本，失败最多清空重输一次。操作间隔和附件截图节奏保持在产品指定范围。259 个 Node 测试、根 lint、Web build、Electron typecheck/build 和差异检查通过；真实 BOSS 100 人虚拟列表、混合输入和发送状态待联调，不承诺规避风控。见 [047](../../requirements/huang218/047-ai-recruit-reply-full-scan-hybrid-input.md)。

- 历史方案：回复任务逐人增量扫描与固定文案分段输入。取消任务开头的完整扫描，改为每次发现一名候选人；该方案已由 047 恢复全量分类和全局回访优先替代。见 [046](../../requirements/huang218/046-ai-recruit-reply-incremental-scan-segmented-input.md)。

- 已完成回复任务求简历优先：附件不可查看后先探测“求简历”按钮，可直接操作时跳过固定文案并只求简历；按钮不可用或不存在时才先发固定文案再求简历。动作计划新增 2 个定向用例，`aiRecruitReplyTask` 27 个、全量 258 个 Node 测试、目标 ESLint、语法检查、根 lint、Web build 和差异检查通过；真实 BOSS 两种会话状态待联调。见 [045](../../requirements/huang218/045-ai-recruit-reply-direct-resume-priority.md)。

- 已完成自动化蒙层任务级生命周期修复：回复任务提前切到 BOSS 时，不再由页签激活或 BOSS 导航反复调整 `WebContentsView` 层级；蒙层按 owner 只挂载/摘除一次，内容 ready 后才启动 RPA，迟到 hide 不会关闭新任务蒙层。Electron typecheck、目标 ESLint、Electron build、Web build、全量 256 个 Node 测试和差异检查通过；最新 Electron build 已完成“蒙层 PREPARING 时切 BOSS + 连续消息页导航”原生冒烟，无新增崩溃报告。真实回复任务全链路待复测。见 [044](../../requirements/huang218/044-ai-recruit-overlay-task-lifecycle.md)。

- 已完成回复任务蒙层二次闪退防护与会话替代恢复：崩溃进程启动时间晚于上一轮 z-order 修复，确认仅去掉 `removeChildView` 仍不足；现在页签和蒙层已在顶层时不再重复 `addChildView`，蒙层覆盖 BOSS 时页签不会反向置顶。会话替换仍保留 `SESSION_SUPERSEDED` 关闭原因，但回复任务和日计划改记 `TASK_LEASE_LOST`，并兼容历史 `STOPPED/SESSION_SUPERSEDED` 在当前有效会话下手动恢复；租约丢失和授权失效终态不会继续派发下一职位。前端 24 个、后端 46 个定向用例、Electron typecheck、目标 ESLint、Web build 和 Electron build 通过；冷启动、真实切页复测和后端部署验证待执行。见 [042](../../requirements/huang218/042-ai-recruit-reply-zorder-and-session-recovery.md)。

- 已完成 AI 寻聘回复任务租约丢失手动恢复：`STOPPED/TASK_LEASE_LOST` 不再永久锁死手动入口，前端按钮和状态文案与后端恢复白名单同步；登录、账号、权益和用户停止等其他终止原因仍保持禁用。回复任务定向 24 个 Node 用例、目标 ESLint、Web build 和后端定向 41 个用例通过；前后端部署后的真实点击待复测。见 [029](../../requirements/huang218/029-ai-recruit-reply-trigger-visibility.md)。

- 已完成回复任务蒙层后 Electron 闪退恢复：最新原生崩溃与历史报告栈一致，定位到页签/蒙层 z-order 的 `removeChildView + addChildView` 热路径；现在对已挂载视图直接重复 `addChildView` 置顶，不再断开原生父子关系。Electron typecheck、目标 ESLint、完整 build、冷启动和后台 BOSS 登录监视通过，无新崩溃报告；真实回复任务全链路和 macOS/Windows 安装包待复测。见 [018](../../requirements/huang218/018-boss-webcontents-lifecycle-recovery.md)。

- 已完成 AI 寻聘回复任务单职位扫描上限收敛：单次任务、单个 BOSS 职位最多扫描 100 名未读候选人；公共常量统一主扫描、兜底重扫和后端请求校验，超过 100 名的候选人留到下一轮。前端定向 24 个用例和后端定向用例通过；真实 100+ 未读列表待联调。见 [041](../../requirements/huang218/041-ai-recruit-reply-scan-limit.md)。

- 已完成 AI 寻聘回复任务蒙层与随机操作间隔：回复任务在真实 BOSS 操作前显示只覆盖 BOSS 的蒙层，成功后统一关闭；消息页、未读、候选人、附件、固定回复、求简历/交换动作和截图滚动均接入随机等待，等待前后校验停止与租约。回复相关定向 32 个、全量 254 个 Node 测试、目标 ESLint、根 lint、Web build、Electron typecheck 和差异检查通过；真实 Electron/BOSS 蒙层与操作节奏待部署复测。见 [040](../../requirements/huang218/040-ai-recruit-reply-overlay-humanized-intervals.md)。

- 已完成 AI 寻聘招聘授权失效停机：招聘 noauth 请求返回标准鉴权码、HTTP `401/403` 或已知 `code=0` 鉴权消息时，客户端按 `tokenGeneration` 去重并停止本地搜索/回复 RPA，通过既有 `CLOSED` 心跳终止会话和任务租约，复用原客户端关闭通知；失效期间禁止任务恢复和自动重建会话，重新授权后生成新的 `clientSessionId/sessionEpoch`。全量 254 个 Node 测试、根 lint、Web build、Electron typecheck/build 通过，涉及文件目标 ESLint 通过；Electron 全量 lint 仍有 34 个既有无关错误，真实 Electron Token 失效、提醒和重新授权待联调。见 [039](../../requirements/huang218/039-ai-recruit-recruit-token-failure-task-stop.md)。

- 已完成 AI 寻聘回复任务后续 DOM 竞态加固：未读筛选首次出现、职位下拉、新候选人会话、附件控件、回复输入框/发送按钮、工具栏按钮与确认气泡、附件预览关闭均改为有限条件轮询；附件加载态不再误判为 `MISSING`，扫描期间列表根节点替换会整轮重扫。定向 23 个 Node 测试、目标 ESLint、语法和差异检查通过；真实 BOSS 弱网重绘待复测。见 [038](../../requirements/huang218/038-ai-recruit-reply-dom-race-hardening.md)。

- 已完成 AI 寻聘回复任务候选人列表异步就绪：激活“未读”后不再固定 300ms 单次检查，而是在约 10 秒内轮询页签 URL、页面 URL、聊天壳层、未读状态和候选人列表容器；支持 `.user-container .user-list` 与 `.user-list`，列表短暂重挂载不误判，超时仍以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败关闭。定向 20 个、全量 246 个 Node 测试、目标 ESLint、根 lint、Web build 和 Electron typecheck 通过；真实 BOSS 弱网重挂载待复测。见 [037](../../requirements/huang218/037-ai-recruit-reply-async-list-readiness.md)。

- 已完成 AI 寻聘自动日计划任务 UI 会话身份对齐：自动任务继续保留原 `chatId` 执行协议，前端新增 `uiChatId` 将左侧职位卡片、自动选中、评分锚点和完成卡映射到真实会话 UUID；旧任务按 `headcountId + position_id` 兼容回查。新自动任务创建和完成卡写入优先解析真实会话 UUID，避免左侧状态缺失、未选中和继续展示旧完成卡。前端全量 245 个 Node 测试、目标 ESLint、根 lint、Web build 和后端 27 个目标测试通过；真实自动日计划、左右状态和完成卡待部署复测。见 [036](../../requirements/huang218/036-ai-recruit-auto-day-plan-chat-identity.md)。

- 历史方案：AI 寻聘回复任务逐人落库并立即处理。取消 10 人执行窗口、当前候选人完成后再进入下一人的语义由 047 保留；任务开头的完整未读扫描、全量只读分类和全局回访优先已在 047 恢复。见 [035](../../requirements/huang218/035-ai-recruit-reply-single-candidate-persistence.md)。

- 历史方案：AI 寻聘回复任务全局分类与执行窗口。完整扫描和全局回访优先保留，但每 10 人落库粒度已由 035 替换为逐人落库。见 [034](../../requirements/huang218/034-ai-recruit-reply-execution-window.md)。

- 已完成 AI 寻聘回复任务交换动作默认隐藏：无后端动作数据时只回退到固定文案和求简历，不再为换电话、换微信生成 `PENDING`；运行状态面板按候选人实际 `missingActions/actions` 动态展示，服务端显式开启四动作后仍展示四项。定向 24 个 Node 测试通过，真实回复任务 SSE 与面板联调待执行。见 [033](../../requirements/huang218/033-ai-recruit-reply-exchange-actions-visibility.md)。

- 已完成 AI 寻聘回复任务客户端关闭恢复：正常关闭正在执行的回复轮次后，后端重新安排 30-120 分钟等待，不再把当天日计划永久置为 `STOPPED`；历史上已经停在 `STOPPED/CLIENT_CLOSED` 的当日计划允许开发/测试手动恢复，其他停止原因继续禁用。前端 16 个、后端 36 个定向测试通过，真实客户端关闭重开与下一轮自动领取待联调。见 [032](../../requirements/huang218/032-ai-recruit-reply-client-close-recovery.md)。

- 已完成 AI 寻聘回复任务消息页就绪与后台页签保护：消息页必须由 BOSS 页签真实 URL 和页面 URL 同时命中 `/web/chat/index`，并等待页签 loading 结束、聊天壳层出现；未读筛选或 `.user-list` 缺失时以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败，只有完整就绪的空列表才正常完成。回复任务继续与搜索任务一致使用 `background: true` 打开/复用 BOSS 主签，不自动切换页签。定向 16 个、全量 235 个 Node 测试、目标 ESLint、根 lint、Web build、Electron typecheck 和差异检查通过；真实 BOSS 页面待重启客户端复测。见 [008](../../ai_log/huang218/2026-12-01-008-ai-recruit-reply-page-readiness.md)。

- 已完成 AI 寻聘回复任务逐步诊断日志：统一使用 `[任务流程] [AI寻聘回复任务] step=<step> phase=<phase>`，覆盖任务忽略原因、BOSS 页签与消息页、职位切换、未读筛选、虚拟列表扫描、扫描上报、候选人选择、动作发起、附件截图/上传/评分/导入和最终 `finish`；空扫描输出页面 URL 与候选人 DOM 诊断。目标文件语法、ESLint、234 个全量 Node 测试、根 lint 和 Web build 通过，真实 BOSS 页面待复测。见 [007](../../ai_log/huang218/2026-12-01-007-ai-recruit-reply-task-diagnostics.md)。

- 已完成 AI 寻聘自动日计划结果条件恢复：任务 1779 的列表预筛成功返回候选人后，桌面端因 AI 自动任务渠道和请求都没有 `searchConditionId` 而在 `/results` 发送前短路。现在 AI 任务允许后端按“渠道任务 > 请求 > `conversation_history.initial_search_condition_id`”补齐，非 AI 任务仍强制要求；结果保存和推荐流程失败会向上返回 `FAILED`，不再误报任务成功。4 个定向 Node 测试、全量测试、根 lint 和 Web build 通过，真实自动日计划及 Harness 评分回调待部署联调。见 [031](../../requirements/huang218/031-ai-recruit-auto-day-plan-result-condition-recovery.md)。

- 已完成 AI 寻聘回复任务停止本次轮次：仅 `REPLY_RUNNING` 在运行状态卡片下展示停止入口，二次确认后调用后端停止接口；前端先登记任务租约用户停止标记，再取消脚本，执行器以 `STOPPED_BY_USER` 收尾并解锁 BOSS 页签。后端保留自动回复并重新随机 30-120 分钟，等待状态不再展示按钮。定向 15 个 Node 测试、目标 ESLint 和差异检查通过，真实 BOSS 执行中停止待联调。见 [030](../../requirements/huang218/030-ai-recruit-reply-task-manual-stop.md)。

- 已完成 AI 寻聘回复任务正式自动运行与测试手动入口分离：正式构建隐藏手动按钮，开发/测试构建默认显示；测试环境可在 `REPLY_WAITING` 时手动立即执行，手动和自动共用执行及下一轮重排逻辑。定向 20 个 Node 测试通过，真实自动等待与手动加速联调待执行。见 [029](../../requirements/huang218/029-ai-recruit-reply-trigger-visibility.md)。

- 已完成 AI 寻聘回复任务跨轮待回访：BOSS 未读虚拟列表滚动到动态底部并按完整 `data-id` 去重，稳定定位哈希兼容旧会话标识；点击候选人后通过 `geek/info` 校验 UID/职位，后端 30 天内回访复用已完成动作，已有附件或评分事实永久关闭。前端定向 21 个 Node 测试和语法检查通过，真实多轮 BOSS 未读列表待联调。见 [028](../../requirements/huang218/028-ai-recruit-reply-follow-up.md)。

- 已完成 AI 寻聘回复任务沟通权益弹窗停止：同时识别当前和旧 `vip2` 权益弹窗，只关闭右上角弹窗并将当前回复职位结束为 `BOSS_ENTITLEMENT_REQUIRED`，同一职位剩余候选人不再执行；后端继续下一个 `WAITING` 职位，不升级为账号级停止。定向 14 个、全量 234 个 Node 测试、根 lint、Electron typecheck、语法和差异检查通过；真实权益耗尽与跨职位继续待真机联调。见 [027](../../requirements/huang218/027-ai-recruit-reply-entitlement-dialog-stop.md)。

- 已完成 AI 寻聘回复任务附件优先执行：打开候选人后先探测附件，附件可用时不发送固定文案或执行求简历、换电话、换微信，缺失动作回传 `SKIPPED`，直接通过 iframe 截图、上传、评分和导入；附件不可用时才执行原动作流程。截图后立即关闭预览，不下载原始附件，不恢复重启前未完成候选人。定向 16 个、全量 230 个 Node 测试、目标 ESLint、根目录 lint、Electron typecheck、语法和差异检查通过；真实 BOSS 附件预览待真机联调。见 [026](../../requirements/huang218/026-ai-recruit-reply-attachment-priority.md)。

- 已完成 AI 寻聘回复任务禁用附件按钮识别：附件探测同时兼容可用态 `.resume-file-content .resume-btn-file` 和禁用态 `.resume-btn-content .resume-btn-file.disabled`；禁用态返回 `DISABLED` 后继续执行固定文案和求简历，不再等待到 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY` 后跳过候选人。定向 25 个、全量 256 个 Node 测试、目标 ESLint、语法检查、Web build 和 Electron typecheck 通过；真实 BOSS 页面待复测。见 [043](../../requirements/huang218/043-ai-recruit-reply-disabled-attachment-dom.md)。

- 已完成 AI 寻聘打招呼结果回传可靠性增强：成功动作使用不可变 payload 和同一幂等键最多回传 3 次，等待间隔 500ms、1000ms；后端成功写 `communication_type/immediate_chat_at` 后才计入今日 AI 已沟通数量，重复回传由后端幂等识别。定向 13 个测试、目标 ESLint 通过；真实弱网和业务失败待联调。见 [025](../../requirements/huang218/025-ai-recruit-greeting-result-report-retry.md)。

- 已完成 AI 寻聘启动前沟通额度预检查：`FILTER_AND_GREET` 在 `/execute` 合并租约后、打开 BOSS 推荐页前预检查实时额度；额度为 0 或接口失败时直接结束当前职位，不显示蒙层、不执行 RPA。剩余额度同时限制每批人数，候选点击前继续保留最终额度闸门。前端全量 215 个工具测试、config 定向测试、目标 ESLint 和根 lint 通过；测试环境真实额度为 0 和跨批次扣减待联调。见 [024](../../requirements/huang218/024-ai-recruit-greeting-quota-precheck.md)。

- 已完成左侧职位列表选中项稳定性修复：刷新时按“当前有效会话 > 持久化 `chosenJobId` > 候选人来源 `headcountId`”解析，候选人详情定位不再覆盖用户选择，字符串/数字职位 ID 统一匹配。选择测试 5 个、全量 Node 测试 214 个、目标和根目录 ESLint、差异检查、本地 Web dev 启动及 Web build 通过；测试环境刷新与首次候选人详情跳转待复测。见 [023](../../requirements/huang218/023-left-menu-selection-stability.md)。

- 已完成 BOSS 权益采集弱网分段超时与失败关闭：页面就绪 45 秒、页面就绪后接口响应 30 秒、整轮 180 秒；账号失败立即停止，职位失败或列表不完整时不再使用旧职位触发权益点击，页面超时与接口超时使用独立错误码。全量 218 个 Node 测试、目标 ESLint、根目录 lint、语法检查和差异检查通过；真实弱网客户端复测待执行。见 [003](../../requirements/huang218/003-boss-local-snapshot-collection.md)。

- 已完成 AI 寻聘 BOSS 详情慢加载恢复：详情容器与简历 canvas 改为 25 秒和 35 秒分段等待，容器出现后不重复点击卡片；“正在加载中”遮罩和临时 iframe 遮挡不再触发立即失败，残留加载会先落定并关闭旧详情；慢详情、canvas 缺失和元素不稳定类错误最多清理重开一次，权益不足、用户停止和页签失效仍直接失败。定向 5 个、全量 219 个 Node 测试、目标 ESLint、根目录 lint 和差异检查通过；按约定未执行 build，真实 Electron 慢详情首轮待复测。见 [022](../../requirements/huang218/022-ai-recruit-slow-detail-open-recovery.md)。

- 已完成 AI 寻聘搜索筛选模式停止策略：`FILTER_ONLY` 跳过沟通额度并按期望简历数停止，`FILTER_AND_GREET` 允许期望数为 0 且不按目标数停止；详情评分只按分数线判定，预筛仍只看硬性要求和一票否决。前端定向 26 个、全量 199 个 Node 测试、根 lint，后端 71 个定向及全量 560 个测试通过；真实桌面端长跑待联调。见 [020](../../requirements/huang218/020-ai-recruit-search-stop-policy.md)。

- 已完成 AI 寻聘预筛尾批冲刷：未满 `batchSize` 且仍可翻页时继续预筛；列表耗尽或下一轮返回空页时，已有 `PASS/UNKNOWN` 直接开不足额尾批，空页不重复提交预筛。前端全量 196 个 Node 测试、根 lint、Web build 和差异检查通过，真实 BOSS 列表耗尽场景待联调。见 [019](../../requirements/huang218/019-ai-recruit-prefilter-tail-batch-flush.md)。
- 已完成 BOSS WebContents 生命周期恢复：所有 `WebContentsView.webContents` 热路径先经过安全 getter，BOSS 页面关闭或 renderer 退出时幂等清理 tab、active、单例和 overlay 引用；automation runner 中止旧 Page 并返回 `TAB_NOT_FOUND`，登录监视下一轮按需重建。Electron Node typecheck、三个目标文件 ESLint、差异检查和本地冷启动通过；主动杀 BOSS renderer 后未闪退，30 秒内重建 `tab-2`，真实搜索任务页面关闭场景待复测。
- 已完成 AI 寻聘搜索筛选上下文恢复：任务创建、当前任务和执行响应补齐冻结配置与执行快照，AI 手动搜索优先使用执行快照、自动搜索优先使用任务配置；AI 任务缺失筛选时按三项全部不限处理，历史非 AI BOSS 默认值不变。前端 3 个定向测试文件 15 个用例、全量 188 个 Node 测试、根 lint 和后端 3 个定向测试类 57 个用例通过；真实自动/手动任务与 BOSS 页面联调待验证。
- 已完成 AI 寻聘客户端状态合并招聘 Token 有效性：心跳通过 preload 读取 Token 状态并只上报布尔值，i 快招复用 `last_error_code=RECRUIT_ACCESS_TOKEN_EXPIRED` 将招聘客户端投影切为 `OFFLINE`，会话生命周期和任务租约不变，Token 恢复后下一次心跳自动恢复。前端 5 个定向及 182 个全量 Node 测试、目标 ESLint、根目录 lint 和 Web build，后端 3 个定向测试类 27 个用例及全量 529 个测试通过；真实 Electron Token 过期与招聘页面联调待验证。
- 已完成 AI 寻聘 SSE 搜索任务快速唤醒：匹配当前会话的搜索任务事件和带 `currentSearchTaskId` 的日计划事件会立即触发已有 `SearchTasks/resumeFromCurrent`，`/current` 继续作为唯一任务恢复权威源。本地运行中或已排队时跳过，同一会话同一任务合并进行中请求并做 5 秒去重，不同任务不会被旧请求误吞；10 秒 `CurrentTaskPoller` 保留为 SSE 丢失兜底。目标 ESLint、175 个 Node 测试、根目录 lint、Web build 和差异检查通过，真实 Electron/测试环境 SSE 联调待验证。
- 已完成 AI 寻聘桌面端旧运行策略移除：设置弹窗删除工作时间段和 `/ai/runtimePolicy/config` 读写，只保存渠道启停；`scheduleEstimator.js` 同步删除旧工作时段和本地 `predictSchedule` 兜底，预计时间只使用后端接口。AI 任务继续按冻结 `filterMode` 执行，旧 API、数据表和兼容调用保留。目标 ESLint、172 个 Node 测试、根目录 lint、Web build 和差异检查通过，真实 Electron 交互联调待验证。
- 已完成 AI 寻聘心跳响应乱序保护：心跳响应必须匹配当前 session、任务和 lease epoch，执行前发出的旧 `LOST/NONE` 响应不再覆盖新租约或停止刚启动的任务；忽略过期响应后会立即补发当前心跳。定向 15 个、全量 172 个 Node 测试和根目录 lint 通过，未执行 build；真实任务重跑待验证。
- 已完成 AI 寻聘心跳续租任务状态同步：心跳 `ACTIVE` 成功后同时更新客户端和当前 `SearchTasks` 任务租约；执行守卫只采用明确匹配任务的客户端租约，并取任务/客户端有效时间中的较新值，统一支持 Date、毫秒数和 ISO 解析。定向 14 个、全量 171 个 Node 测试和根目录 lint 通过，未执行 build；真实任务超过两分钟长跑待测试环境联调。
- 已完成 AI 寻聘任务租约回写恢复与 BOSS 推荐页遮罩防护：`/execute` 租约立即回写，结果/终态回写统一校验业务成功并携带租约；未领取租约的 `WAITING` 任务可由当前客户端会话停止，运行时任务仍严格校验租约；后端回收过期 `RUNNING/RESTING` 租约；推荐页遇到 `div.vip-mask` 只等待自然消失或失败关闭，并允许首次 CDP 遮挡后等待重试一次。前端 13 个、后端 43 个定向测试和后端编译通过，目标 ESLint 与差异检查通过；按约定未执行 build，真实 BOSS 新进程首轮复测待执行。
- 已完成 BOSS“剩余权益”首次失败自动重试：购买职位权益最多两次，首次定位、菜单、严格命中或职位列表路由异常后重新进入职位列表并完整重新定位；`API_TIMEOUT`、响应解析、目标非法和取消不重试，避免点击已生效后重复触发 `/paid/detail`。定向 23 个和全量 163 个 Node 测试、目标 ESLint、Electron typecheck 和差异检查通过，未执行 build；真实 BOSS 首轮异常后第二轮恢复待真机复测。
- 已完成 BOSS“剩余权益”点击穿透保护：CDP 敏感点击在按下和释放前严格命中同一目标，正常菜单动画位移会跟随新中心重新校验，只有目标消失、遮挡或持续不稳定时失败关闭；购买阶段离开职位列表后跳过账号权益，`PARTIAL` 混合快照不再上报。25 个定向和 161 个全量 Node 测试、目标 ESLint、Electron typecheck 和差异检查通过，未执行 build；真实客户端重启后待复测。
- 已完成 AI 寻聘职位可见性与手动搜索关联：左侧职位同时校验在招、职位画像和 AI 寻聘开关；职位配置卡可在客户端会话就绪前回显同账号原关联，排除其他系统职位占用的 BOSS 职位，并在选择后立即同步招聘侧。19 个定向测试和差异检查通过，测试环境首次登录与并发占用待联调。
- 已完成 AI 寻聘凌晨搜索时间窗前端适配：仅筛选任务允许 `00:00-24:00`，打招呼搜索和回复任务限制为 `08:00-24:00`；缺失筛选模式按打招呼任务失败关闭。3 个定向 Node 测试文件 21 个用例、根目录 lint 和 Web build 通过，真实客户端凌晨与 08:00 边界待联调。
- 建立根 `AGENTS.md`，明确 Web、Electron、模块边界、安全约束和验证命令。
- 建立按维护者拆分的架构、ADR、路线图、数据模型、变更和 AI 日志体系。
- 核对 Quasar/Vue、Electron、路由、store、API、自动化和发版入口。
- 建立 `docs/` 根目录 26 份旧专题文档的总索引，按模块、状态和权威关系提供读取路由。
- 记录本次 AI 初始化需求和详细执行日志。
- 已完成 `IHF-01` 至 `IHF-05` 的桌面端基础链路：BOSS 适配器契约、稳定 API 错误模型、SSO 后客户端会话、10 秒心跳、SSE 会话绑定、账号/公司变化会重建会话和登录周期快照新鲜度门禁。
- 已完成 `IHF-26/27/29`：正常退出关闭握手与 launcher 清理、旧设置入口默认隐藏及环境变量回滚、职位画像以招聘重新读取结果为权威源。
- 已同步招聘侧运行状态读取契约：客户端投影按当前 BOSS 账号匹配，本地健康探测只用于浏览器唤起，不替代会话、心跳和任务 SSE。
- 已完成 AI 寻聘 BOSS 推荐列表批量预筛前端链路：先订阅 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` 再提交批次，按 `taskId/taskChannelId/prefilterBatchNo` 匹配并用 `uniqSign` 合并结果；Node 测试、lint 和 Web 构建通过，真实 Harness 与 BOSS 长跑待联调。
- 已完成自动打招呼服务端额度闸门：每次真实点击前校验额度，已沟通候选人跳过，职位额度/BOSS 权益不足或校验失败时停止当前职位循环；Node 测试、lint 和 Web 构建通过，真实 BOSS 与权益刷新待联调。
- 已完成回复任务 SSE 收敛：客户端只消费 `TASK_CONTEXT + taskKind=REPLY`，继续复用现有 BOSS 未读扫描、固定文案和动作补做执行器；真实 BOSS 回复长跑仍待联调。
- 已完成设置弹窗手动触发回复任务：正式构建默认隐藏，开发/测试构建保留入口；自动搜索完成后可在 `COMPLETED` 或 `REPLY_WAITING` 状态手动立即排队，正式自动轮次仍由后端生成。
- 已完成设置弹窗 BOSS 手动采集入口：仅 Electron 展示，复用现有单飞采集器强制刷新账号、职位和权益；自动采集开关仍关闭，真实客户端链路待复测。
- 已修复 BOSS 未采集时发送空身份 `channel-state` 的问题：登录成功必须等待当前登录周期完整快照，退出登录即时上报，空身份不再进入 30 秒重试；10 秒会话心跳保持不变。
- 已修复新客户端会话初始 `channelStateVersion=0` 导致心跳被拒绝的问题；画像 BOSS 职位下拉确认只使用 RPA 快照，并在会话进入 `READY/BUSY` 后自动重试招聘配置。真实客户端和后端会话推进仍待联调。
- 已修复职位画像首屏对 `manual-search-context` 的批量抢跑：上下文请求仅在客户端会话 `READY/BUSY`、卡片可编辑且上下文标识完整时发起，历史只读卡和已执行重试卡不请求；后端错误文案可区分未找到会话、具体非可执行状态和渠道身份未同步完成。前端 136 个工具测试、定向 ESLint 和后端 10 个用例通过，未执行 build。
- 已修复 BOSS 已登录、权益已采集但职位下拉仍等待会话就绪的问题：本地完整 RPA 职位快照不再依赖 `manual-search-context` 才展示，用户可先选职位并在会话 `READY/BUSY` 后自动保存关联；两个职位配置卡行为一致，搜索执行仍等待招聘侧上下文。9 个定向测试、定向 ESLint 和差异检查通过，未执行 build，真实客户端待热更新复测。
- 已实现 BOSS 职位 iframe + open shadow root 分页 RPA：按 `part="next"` 和 disabled class 驱动 BOSS `tabId` CDP 点击，逐页监听职位接口并按 `totalSize` 校验；`hasMore=false` 或累计数达到总数即停止，第一页已完整时不触发分页。128 个 Node 测试、lint 和 Electron typecheck 通过，真实账号 4 页/63 条职位待手动采集确认。
- 已完成 BOSS 运行状态登录信号拆分：运行面板以常驻登录监视为准，不再等待权益采集；SPA 刷新后主进程补发当前登录态，确认前显示“检测中”。129 个 Node 测试、lint、Electron typecheck 和差异检查通过，真实客户端刷新待复测。
- 已完成 BOSS 启动自动可见后台主签：进入客户端主页后复用或创建单个 BOSS 主 tab，TabBar 可见、active 保持 i 快招；后台空闲时保留 3 分钟登录刷新，采集蒙层、业务锁和用户查看 BOSS 时暂停。129 个 Node 测试、根目录 lint、Electron typecheck 和差异检查通过，真实客户端待完整重启复测。
- 已修复 VIP BOSS 账号职位分页器在 iframe 视口下方时直接失败的问题：探针返回滚动坐标，点击前先尝试 BOSS tab 原生滚轮；如果 iframe 不响应，则在 BOSS tab 内对分页按钮执行 `scrollIntoView`，重新探测可见后才点击。真实 VIP 账号 40 条职位仍待复测。
- 已修复 BOSS 在线竞招职位权益采集成功但 `channel-state` 漏传的问题：账号 `countType=7` 权益现在映射到 `onlineCompetitiveJobQuota`，16 个定向测试和 131 个全量工具测试通过、lint 通过，真实采集后由招聘页面刷新确认 `3/3`。
- 已完成 BOSS 账号切换后的职位关联重选交互：原关联职位名称只读展示，账号/公司不一致分别提示；下拉仅展示与当前会话账号一致的 BOSS 职位快照，改绑使用当前账号身份和原绑定版本。6 个定向测试、134 个全量工具测试和 lint 通过，真实双账号联调待验证。
- 已收紧 BOSS 购买职位权益点击：操作触发器不得回退到职位容器或弹层，权益入口不得回退到“更多”，并删除全文二次点击；CDP 点击前增加 `elementFromPoint` 遮挡校验。失败、部分成功或取消时强制恢复 BOSS 职位列表，避免停留在职位详情。14 个定向测试、141 个全量工具测试、lint、语法检查、Electron typecheck、Web build 和 Electron build 通过，真实账号与客户端重启待复测。
- 已继续收紧 BOSS 权益采集误导航：账号权益限定为 `#header [ka="header_nav_rights"]`，点击和接口等待期间持续校验用户中心路由；剩余权益从触发器作用域回退到同一职位卡片；CDP 对 iframe 目标新增父页面逐层命中校验。18 个定向测试、145 个全量工具测试、根目录 lint、Electron typecheck、目标文件 ESLint 和 Web/Electron build 通过；Electron 全量 lint 仍有 34 个既有无关错误，真实客户端重启与偶发场景待复测。
- 已修复上一轮权益采集安全收紧引入的回归：账号权益允许从职位列表进入用户中心，不再要求点击前已在用户中心；CDP 修正 iframe 宿主命中链，并只在确认命中祖先或其它节点时阻止点击，后台页签 `hitTest=none` 改为诊断放行。18 个定向测试、145 个全量工具测试、根目录 lint、Electron typecheck、目标文件 ESLint 和 Web/Electron build 通过；真实 BOSS 账号仍需完整重启客户端后复测单个职位权益。
- 已调整 BOSS 权益采集编排：完整职位列表后先采集单独购买职位权益，再采集账号权益，确保职位级查看/沟通额度优先落到本地快照；账号共享权益和 `paid/detail` 一次返回全部购买职位权益的规则保持不变。
- 已为 BOSS 权益采集增加 `[BOSS采集] step=... phase=...` 分步日志，覆盖触发、页签、账号、职位分页、单独职位权益、账号权益、快照提交、恢复和超时；后续异常可直接按阶段和子步骤过滤定位。
- 已修复 BOSS 购买职位权益后残留 `div.iframe-box-shade` 导致账号权益被遮挡的问题：购买阶段成功后恢复职位列表并等待遮罩清除，账号权益点击前再次校验；成功收尾同时检查 URL 和 DOM，列表 URL 但有遮罩时也重载。真实账号完整采集已验证 `SUCCESS`、7 个职位、购买和账号权益均成功，最终遮罩计数为 0。

## 进行中

- 团队逐步采用需求、变更、路线图和 AI 日志闭环。
- 在后续业务改动中按需补充模块级架构和接口契约。
- AI 寻聘 V2.1 需求包已建立基线，当前等待技术方案、接口设计和表设计评审。
- BOSS 本地快照采集已实现账号、公司、职位、账号权益和购买职位权益的被动监听、归一化与持久化；当前通过 `AUTO_BOSS_COLLECTION_ENABLED = false` 临时关闭自动采集，Electron 设置页已恢复手动触发入口。职位列表已恢复 iframe 内 `bzl-pagination` 分页 RPA，最多 50 页，`hasMore=false` 或累计数达到 `totalSize` 时停止，第一页已完整时不触发分页；全部页合并数与 `totalSize` 一致时标记 `jobsComplete=true`。已有快照读取、退出态即时上报和完整快照同步保持运行；登录后未完成采集时不再发送空身份 `channel-state`，非 `SUCCESS` 快照也不得全量上报。后台复用现有 BOSS 主签执行 RPA、不切换当前页签并显示 BOSS 渠道蒙层。账号权益只从页头稳定入口触发，购买职位权益只可信点击 `.more-operate` 和同一触发器/职位卡片作用域内的精确“剩余权益”，该敏感点击必须在释放前再次命中同一目标；CDP 同时校验父页面 iframe 宿主和目标命中，失败后恢复职位列表。真实账号分页、权益点击和后续自动链路仍需真机验证。
- V2.1 前端/桌面端已完成 `IHF-22/23` 的回复任务 SSE 分发、BOSS 未读会话扫描、固定文案发送、工具动作补做和租约结束回传；真实 BOSS 页面 DOM 与完整长跑仍待验证。
- 已完成 `IHF-24` 的回复附件优先判断、iframe 长截图、招聘文件中心上传、Harness 评分轮询、当前职位分数线匹配和两阶段查重导入；真实 BOSS 附件预览、跨页 PDF 滚动和完整招聘导入仍待真机联调。
- 已完成 `IHF-25` 的 Electron 运行状态面板、回复候选人动作、附件评分导入状态和失败重试展示；当前候选人事实源为 SSE 与本地回复执行器，服务端候选人查询接口就绪后再切换为分页事实源。
- `IHF-28` 的日志脱敏代码、Web lint、Node 测试和 Web/Electron 构建已完成；真实断网、弱网、崩溃重启和安装包 E2E 仍待验证。
- 列表预筛已完成批量提交和 SSE 完成等待；SSE 丢失时按 5 分钟总超时失败关闭，不提供批次查询兜底。真实 Harness 回调耗时和 SSE 投递仍待联调。
- 下一开发任务为 `IHF-06/07`：完成 BOSS 账号、公司、完整职位列表和权益采集的真实页面验证，并联调服务端额度刷新、SSE 日计划和自动打招呼长跑。
- 搜索任务真实页面闭环由用户后续主导联调，前端侧按列表预筛、详情截图、Harness 评分、自动打招呼和职位切换逐段修正。
- 验证 BOSS 启动自动可见后台主签：首次启动自动出现、SPA 刷新幂等复用、active 不切换、手动采集继续使用同一主签，并观察启动预加载是否降低人工校验触发概率。
- 验证 VIP BOSS 账号手动采集：分页器可经原生滚轮或 `scrollIntoView` 进入视口，第 1/2 页合并 40 条职位，`jobsComplete=true`，并正确关联 `ACCOUNT_POOL` 职位与账号权益。

## 后续计划

- 将根 `npm run test` 从占位命令替换为可维护的 Node 测试聚合命令。
- 为高频任务流程、store 编排和 Electron IPC 增加针对性测试。
- 按旧文档总索引维护专题入口；新增、替代或移动旧文档时同步更新索引，不在无需求时批量搬迁。
- 视团队协作方式决定是否补充 `.codex/agents` 或任务模板。
- 与后端联调 `session/open`、心跳、`channel-state`、`SESSION_CONTEXT_CHANGED` 重开会话和按 `clientSessionId` 路由的 SSE。

## 待确认

- 团队其他维护者的英文用户名和文档归属。
- 是否以及何时接入 SuperSpec 工作流。
- 业务 AI 后端是否另有独立仓库初始化需求。
- V2.1 技术方案、接口设计和表设计的最终评审结论。
- 技术方案引用的两个历史文档当前不在仓库，是否需要补充来源。
- V2.1 DDL 的执行窗口、回滚演练和跨项目联调时间。
- Electron 客户端内“账号权益”、iframe 内“更多/剩余权益”点击链路、职位分页按钮可见性和 4 页完整采集的最终可操作性。
- BOSS 沟通页未读会话列表、职位切换控件及求简历/换电话/换微信确认按钮的真实 DOM 稳定性。
- BOSS 候选人附件预览、PDF viewer 滚动、跨页拼接、弱网加载和不同文件类型仍需真实账号回归；当前选择器是按现有页面结构做的保守适配，不提供原始附件下载兜底。
- BOSS 本地快照与后端最终字段契约、幂等键和上报时序的映射关系。

## Bug 233119

已实现搜索实际入队才停止轮询，待 QA2 联调。

- 2026-12-08 客户端会话恢复已实现，待 QA2 联调。

- 2026-12-09 推荐页锁滚截图边界已修正，待桌面端实测。

## 2026-12-10 本地运行日志

运行日志已实现，待打包 QA2 真机验证四类业务操作及 BOSS 限制提示。

桌面点击诊断已通过 Electron 隐藏窗口验证，真实渠道任务待复测。

已验证跨任务点击观测、队列满和磁盘写入恢复；真实招聘渠道联调待复测。

休眠停止与唤醒恢复已通过模拟系统事件、断网重试验证，待真实操作系统休眠与 QA2 联调。

- 2026-12-10 [零沟通额度职位手动搜索](../../requirements/huang218/061-zero-greeting-quota.md)。桌面端收到零额度终态或启动前额度预检拒绝时，显示一次额度提示。按任务 ID 绑定结果，跳过推荐评分等待，并采用 finish 确认的终态。

搜索首片和附件末屏覆盖校验待 QA2 使用 Bug 233649、233615 中的简历复测。

待桌面端复现附件无位移，核对拖动与滚轮命中采样。

## 2026-12-14 · 禅道 233949

BOSS 可见付费弹窗提示今日查看人数或当前职位沟通数已达上限时，按权益不足结束当前任务。真实账号回归待验证。

## 2026-12-14 · 立即沟通互动入口

结果列表「立即沟通」复用已打开的互动页，其他页面优先点击可见的左侧独立「互动」，没有独立入口时经「消息」切换顶部「互动」。收藏牛人标签选中且列表容器就绪后再定位候选人。

## 2026-12-14 · 安全验证中断采集

BOSS 权益采集遇到安全验证时结束本轮采集，释放蒙层并保留验证页。完成验证后，从「设置功能 → BOSS 权益采集 → 手动采集 BOSS 权益」重试。

- 2026-12-14：立即沟通支持连续查找多页收藏牛人，区分查完未找到和加载超时。[验证记录](../../ai_log/huang218/2026-12-14-004-interaction-list-lookup.md)

- 2026-12-14：回复任务支持原位重截和连续部分附件打分。[实现记录](../../ai_log/huang218/2026-12-14-005-reply-partial-attachment.md)

### 2026-12-15 BOSS 自动采集登录确认
首次自动采集等待 BOSS 账号菜单可见，退出登录或关闭渠道会取消等待。补充页面检查与桌面蒙层耗时日志，冷启动真机复测待完成。

- 2026-12-15 回复附件布局差异与测试环境末页判空截图已接入，待 QA 复现。[诊断记录](../../ai_log/huang218/2026-12-15-002-reply-attachment-diagnostics.md)

- 2026-12-15 空闲合盖跳过回复停止登记，运行中仅停止当轮租约，待桌面合盖复测。[详细记录](../../ai_log/huang218/2026-12-15-003-idle-suspend-reply-lease.md)

- 234127：已补充搜索任务权益弹窗识别和遮挡复查，待 QA2 用受限账号复测两种任务模式。

- 权益耗尽时结束推荐任务：已实现，待 QA 联调。

- 账号中心遮挡后的采集顺序调整已实现，待 BOSS 冷启动实测。

- 自动采集同会话快照重复上报已修复，待桌面实测。

## 2026-12-17 职位翻页遮挡处理

BOSS 权益采集翻页前间隔 150ms 确认页码和按钮位置、尺寸稳定。点击被遮挡后每 500ms 重新定位，最多等待 5 秒。jobs.next_page_occluded 记录页码、遮挡 class 和白名单提示词。

## 2026-12-17 优先采集开放职位

权益采集优先选择「开放中」，按 type=5 和当前页码匹配职位响应。已选中时复用本轮导航后的响应，未找到标签时沿用全部职位流程。

## 2026-12-22 搜索任务结束校验

搜索按执行器的实际结果结束。旧执行与停止清理均退出后再调度新任务，停止会注销预筛和评分等待。重复执行返回 SKIPPED 时只重试，超时按失败处理。 待在测试环境验证预筛时停止并立即重搜。

## 2026-12-22 推荐简历首屏复用

待桌面联调长简历、嵌套 iframe 延迟位移、首屏裁切和停止后清理。

## 2026-12-22 推荐简历采集统计与提示

待联调混合成功与失败的任务、跨批连续失败后继续采集和渠道摘要回查。
