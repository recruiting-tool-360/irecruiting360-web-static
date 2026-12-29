# 变更日志

## 2026-12-29 回复附件动态加载

修复 PDF 页面节点数变化导致长截图提前结束的问题。页数增减后等待渲染稳定并核对重叠区内容，继续保护真实布局变化。原有部分附件和评分策略保持不变。

## 2026-12-29 回复任务点击前再次检查目标

修复未读及工具栏位置变更导致误点、隐藏关闭按钮挡住可见按钮的问题。禁用确认、多个可用附件、同名动作和选中会话冲突时拒绝误点。点击桥增加可选 replyGuard。

## 2026-12-29 回复任务移除自定义 DOM 定位属性

移除回复扫描器和共用权益弹窗的 13 处写入。保留 `clickOnTab`，动态控件在点击前重新定位，主进程隐藏选择器中的会话和职位标识。

## 2026-12-29 修复回复任务在线简历滚动方向

向下浏览时修正 Electron 原生滚轮符号。反向位移不再记为成功，超时日志保留实测值和 `WRONG_DIRECTION`。

## 2026-12-28 搜索任务收藏后在详情内打招呼

筛选并打招呼改为逐人收藏、校验、发送、上报和关闭详情。兼容发送成功提示和直接显示继续沟通，取消批末列表发送。仅筛选保持原流程。

## 2026-12-28 修复权益采集漏识别图片版下载广告

删除旧文案匹配和通用关闭按钮搜索，仅定位专属下载广告的直属关闭按钮。透明遮罩仍拦截点击时继续等待，完全移出视口后连续两次确认解除即可继续。仅广告关闭按钮开启严格命中校验，复查时同时匹配弹窗与按钮的本轮标记和下载广告容器，目标变化时不补点。

## 2026-12-24 回复任务在线简历移除 DOM 滚动

原生和 CDP 滚轮均未确认位移时，结束本轮，不再直接写入 `scrollTop`。保留只读采样以及原有的停留和关窗逻辑。

## 2026-12-24 清空搜索复用打招呼的互动导航

清空搜索取消收藏时复用当前互动页，或通过独立菜单、消息页内的互动标签进入。

## 2026-12-24 权益采集关闭 BOSS 首登客户端下载广告

采集前识别居中客户端下载广告，点击右上角关闭后确认消失。个人中心或职位菜单受阻且实际关闭广告后，再试一次导航。

## 2026-12-24 采集前和异常后的残留权益抽屉清理

个人中心导航前清理残留账号或职位权益，复核遮罩与抽屉均消失。异常清理失败保留原采集错误，停止后续点击。

## 2026-12-24 BOSS 账号权益入口点击与抽屉校验

修复账号权益标签向上提升到父元素的问题。仅当无响应、无抽屉、无遮罩且未跳转时重新定位补点一次，共用原有详情监听。

## 2026-12-24 画像下拉编辑回显未关联文本

最高学历、院校等下拉框保留无知识库关联的原文，字典加载不改变画像，临时选项不作为 ID 回传。

## 2026-12-24 画像草稿隐藏版本号

未发布画像仅显示“草稿”，正式画像继续显示版本号。保留保存及冲突校验所需的基础版本。

## 2026-12-24 搜索简历取帧耗时诊断

每次取帧记录 IPC 往返、主进程 Base64 编码、主页解码、裁剪和 PNG 导出耗时，失败时保留最后阶段。

## 2026-12-24 任务后台执行保护

本地搜索和回复任务期间申请电源保护并暂时关闭主页后台节流。搜索简历首屏首次取帧主动重绘。增加主进程、窗口和心跳诊断。

## 2026-12-23 招聘画像模板与默认十三薪

Web 画像卡片对齐招聘的履历分组。金额编辑器显示已有薪数，支持单值和区间。读取无薪数的旧金额时不补值，修改金额后缺省为 13 薪。

## 2026-12-23 简历取帧重绘与滚动超时

搜索简历取帧失败后主动重绘。新增单次输入、拖动及滚动目标时间预算，释放未确认时隔离后续输入。增加分阶段耗时日志。

## 2026-12-23 搜索自动打招呼保留当前标签

搜索任务在匹配的 BOSS 推荐标签内滚动、点击并确认沟通状态，取消点击前的标签激活和切换等待。手动立即沟通仍在成功后激活 BOSS。未改 Electron。

## 2026-12-23 搜索简历末屏容错

修复最后 10px 滚动偏差导致整份简历重截的问题。末屏无法推进、布局稳定且从顶部连续覆盖至少 95% 时，按实际高度拼接。日志用 TAIL_STALLED 区分容错成功，回复附件规则不变。

## 2026-12-23 画像月薪统一为元

卡片和编辑框共用月薪解析，兼容万、千、K、元、单边及混合单位。保留薪数后缀，不改原始消息。等值比较使用元，历史未知格式保留原文。

## 2026-12-23 画像评分格式和多轮确认

手动编辑保留分值原文，先校验正整数格式再生成数字载荷。格式错误时禁用保存并阻止从搜索提交。历史同维度同规则空分可保留，字母、空格等错误输入不能按空分放行。

## 2026-12-23 加减分确认与历史空分值兼容

画像卡编辑显示三类分数合计，新增规则不默认赋分，空值、非正整数和超限均提示。历史空分显示未设置。搜索前检查正式画像或编辑内容，沿用原有确认弹窗。

## 2026-12-23 年龄回显与画像版本冲突提示

编辑时识别“30岁以下”等单边年龄和常见区间。弹窗并排展示当前版本和招聘最新版本，默认聚焦保留编辑。

## 2026-12-23 多轮权重确认与主动展示画像

聊天页按独立展示标记或原搜索标记渲染 JobProfileCard，最近一张卡片承接编辑和版本校验，历史卡保留快照。

## 2026-12-23 重新搜索配置卡展示画像版本

清空重新搜索与保留增量搜索共用标题版本标识。启动前随当前画像刷新，启动后保留此次校验的版本。

## 2026-12-23 限定画像版本保护范围

仅招聘后端的 i 快招代理校验版本并比较画像内容。招聘原生入口与画像平台保持原样。

## 2026-12-23 职位画像相同内容不升版

### 修复

JobProfileCard 按维度、有效分值、展示内容和选项比较。ChatCard 在保存或搜索时识别与同一正式版本相同的草稿，跳过招聘发布。手动改回正式值时同步会话。

## 2026-12-22 待确认方案版本校验与自动搜索

自动搜索只使用招聘当前生效画像。会话打开、手动刷新、补分和搜索时核验待确认方案，过期后显示新版并提示。

## 2026-12-22 搜索前确认是否放弃权重修改

待确认时可继续调整权重或放弃本次修改并按招聘正式画像搜索。重搜及增量搜索沿用原任务类型。

## 2026-12-22 职位画像权重确认

卡片切换规则时保留其他维度的分值，新权重项留空。实时提示欠缺或超出的分值，未填、非正整数或合计不等于 90 分时禁止保存和发起搜索。

## 2026-12-22 职位画像版本校验

当前画像卡打开时展示招聘最新正式画像，较早的卡片按历史消息展示。刷新、编辑和发起搜索前只读查询。保存与草稿发布使用原始版本，冲突后保留编辑或确认加载最新，停止本次操作。切换会话后丢弃旧请求结果。

## 2026-12-22

- 职位画像卡只展示和提交已有维度，标签沿用六种规则。打开编辑不重分配权重，未修改的正式画像搜索时不保存。

- 推荐任务展示简历采集成功和失败份数，连续失败仍继续采集，全部采集失败不再显示正常完成。

- 推荐简历首屏完整且下滚验证成功后直接向下截图，顶部缺失仍回顶修正。滚轮被 iframe 阻挡时重新测量迟到位移。

- 搜索按执行器的实际结果结束。旧执行与停止清理均退出后再调度新任务，停止会注销预筛和评分等待。重复执行返回 SKIPPED 时只重试，超时按失败处理。

## 2026-12-21

- 客户端失焦时暂停 BOSS 定时刷新和定时重建，保留 URL 监听，移除后台加载后十秒内的强制失焦逻辑。

- BOSS 登录及跨天自动采集等待招聘令牌校验、客户端会话就绪。授权过期中止当前自动采集，恢复后合并触发一次。

- 搜索截图增加滚动输入记录，回复在线简历记录目标停留时间、轮次、输入方式、实测位移与失败原因。

- 完整日志按页附加 BOSS 职位列表原始 JSON，空列表也能导出。开放职位明细按归一化状态判断，上报前记录条数。

## 2026-12-18

- 职位快照改由 i快招后端分配版本与职位快照 ID，兼容旧请求，保留会话内状态排序。

- BOSS 开放中列表统一标记 OPEN，旧布局按原状态过滤。除明确单独购买外，开放职位默认共享账号权益。

## 2026-12-17

- 开放代理职位无权益链接且本批沟通额度有效时使用账号池。保留原始 UNKNOWN，识别查看不限并记录额度类型。
- 搜索运行日志区分首屏探测、正式截图和详情重试，记录滚动路径、目标和实际位移、容器尺寸及失败原因。
- 升级后从「导出日志」一次保存桌面日志、开放职位全部原始字段与权益解析结果。2.1.0 等旧版只导出普通日志，移除二次选取文件的流程。未手动编辑的结束时间跟随最新批次。

## 2026-12-13

- 对话画像优先读取本轮 tagContent。专业技能、软实力和工作经历支持回显纯文本标签；保存时 display_value 包含全部名称，dataTypeValue 只包含知识库选项。
- 回复任务从互动页先点击左侧「消息」。5 秒后仍停在已加载的互动页时，有可见的顶部「消息」标签就点击该标签，独立页面布局则重试左侧菜单。最多补点一次，共用 25 秒等待窗口。
- 结果卡片的「立即沟通」先进入消息列表，再点击顶部「互动」并等待收藏列表就绪。搜索、回复执行和有效任务租约期间拦截该操作。


## 待发布

- 搜索长图末页连续覆盖后仍有最多 10px 尾差时按实际高度上传。采集成功的简历进入评分批次，单份采集失败记入本地日志。

- 回复任务附件截图优先拖动 PDF 滚动条回顶和翻页，未推进时回退滚轮。截完直接关闭附件。

### 2026-12-08 回复附件简历完整覆盖

回复任务的附件简历先确认滚动到顶部，按实际覆盖区间拼接，确认稳定到底后才上传评分。

### 2026-12-07 权益抽屉关闭恢复

账号和职位权益抽屉首次关闭超时后重新探测。仅在原页面仍能命中左侧遮罩时补点一次，记录两次探测和点击、轮询耗时。
### 2026-12-08 AI 寻聘符合条件人才数量展示

#### 修复

- 状态卡完成态不再使用各渠道抓取数 `totalResultsCount` 展示最终结果，改为读取评分批次完成统计 `passedCount`。
- SSE 收到 `RESUME_SCORE_BATCH_COMPLETED` 后按 `taskId` 回写 `scoreTotalCount`、`scoreCompletedCount`、`passedCount`、`failedCount` 和 `filteredCount`，使完成前的状态卡与最终完成结果使用同一人物数量口径。
- 搜索和推荐完成态统一展示“已抓取 N 条符合条件人才数据”；评分完成事件到达前显示“正在确认符合条件人才数据...”。

#### 验证

- 目标文件 ESLint 0 error。
- `yarn build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。
- 真实“全渠道抓取 10、最终符合条件 5”的 SSE 链路待复测。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 BOSS 职位分页内联购买权益

#### 变更

- 购买职位权益从“完整分页结束后二次进入职位列表”改为“每页职位响应后先检查”。
- 当前页存在 `OPEN + PURCHASED` 职位时，只选择第一个职位触发一次“更多 → 剩余权益”；后续页不再重复触发。
- 购买权益成功后关闭抽屉并继续当前分页，不再强制回第一页或等待第二轮 `/job/data/list`。
- 全部职位页完成后直接从当前职位列表触发账号权益。
- UI/DOM/点击失败改为当前页重试；离开职位列表或接口异常直接失败，避免分页状态失真。
- 购买权益失败会把本轮职位列表标记为不完整并跳过账号权益，防止不完整快照上报。

#### 验证

- 新增跨页单次命中测试；定向 28 个、全量 277 个 Node 测试通过。
- 根 lint 0 error，目标 ESLint、语法检查、Web build 和差异检查通过。
- 真实 Electron/BOSS 跨页权益触发、抽屉关闭后继续翻页和账号权益待复测。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 BOSS 权益抽屉左侧遮罩关闭

#### 新增

- 新增 `bossRightsDrawer.js`，统一识别账号权益 `iframe[src*="/vip/privilege/boss"]` 和职位权益 `iframe[src*="/vip/paid_rights_use"]`。
- 新增权益抽屉安全关闭、iframe/遮罩探测、点击后消失校验和 5 个定向 Node 测试。

#### 变更

- 职位权益和账号权益归一化后分别执行 `close_rights_drawer`，关闭失败使当前权益阶段失败。
- 关闭只点击抽屉左侧 `.iframe-box-shade` 内部安全点，并通过 `elementFromPoint` 精确命中后才发送 CDP 鼠标三连。
- 点击后必须同时确认权益 iframe 和遮罩消失，不回退第三方关闭按钮、Esc、URL 跳转或 DOM click。

#### 验证

- 定向 5 个、全量 276 个 Node 测试通过，0 fail。
- 目标 ESLint、三个文件语法检查、根目录 lint 和 Web SPA build 通过。
- 根 lint 为 0 error，保留仓库既有 1558 个 warning；build 保留既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 在收尾验证中执行。

#### 未验证

- 尚未在真实 Electron/BOSS 中分别验证账号权益和职位权益抽屉的左侧遮罩点击、关闭动画和后续采集。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 BOSS 业务页菜单点击导航

#### 变更

- 权益采集不再通过 `openChannelUrl` 直达用户中心，也不再通过 `tabs.loadUrl` 进入职位管理；改为复用登录监视创建的 BOSS 常驻主签并点击真实菜单。
- 用户中心先点击顶部 `.nav-item.nav-logout .ui-dropmenu-label`，再点击 `[ka="menu_dropdown_usecenter"]`。
- 职位管理点击 `a[ka="menu-manager-job"]`，回复任务消息页点击 `a[ka="menu-im"]`，均不再调用 `openOrActivate` 直达业务 URL。
- 菜单导航同时校验页签 URL、document URL、loading、readyState、body 和关键 DOM；当前已在目标页但需要刷新接口时，先点击中间业务页再返回。
- 菜单缺失或路由未命中时以稳定错误码失败关闭，不回退 URL 导航。

#### 验证

- BOSS 菜单导航定向 5 个用例、相关 BOSS 采集回归共 32 个用例通过，0 fail。
- `src/util/*.test.js` 全量 271 个 Node 测试通过，0 fail。
- 根目录 lint 0 error；目标 ESLint、语法检查和 `git diff --check` 通过。
- Web SPA build 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。

#### 未验证

- 尚未在真实 Electron/BOSS 中复测职位管理、消息和用户中心三种菜单导航及对应接口刷新。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 BOSS 回复任务附件 PDF 滚动截图拼接

#### 修复

- 回复附件截图不再从 iframe 内所有溢出元素中按范围猜测滚动器，优先锁定 BOSS PDF viewer 的 `.bzl-office-pdf`。
- 诊断样本确认 `.bzl-office-pdf` 的 `scrollHeight=2166`、`clientHeight=834`，一次真实滚轮从 `0` 到 `295`；截图拼接改为使用真实 `scrollDelta / iframe视口高度`。
- PDF 文本层小 `span` 不再参与首选滚动器判断；仅在 `.bzl-office-pdf` 缺失时回退到可见的 `overflowY=auto/scroll/overlay` 容器。
- 首屏和每个滚动分片截图增加连续画面稳定等待，避免 PDF viewer 尚未重绘时抓到旧帧。
- 每次滚动后计算真实最大滚动距离、已滚动距离和剩余距离，明确判断是否到达底部。
- 到达 80 屏仍未到底部时返回 `ATTACHMENT_SCROLL_LIMIT_REACHED`，不再静默返回截断长图。
- iframe 文档不可访问时保留像素重叠匹配，不扩大原始附件读取或下载范围。

#### 验证

- 定向 9 个、全量 286 个 Node 测试通过，0 fail。
- 目标 ESLint 和根 lint 均为 0 error；Web SPA build 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 Electron/BOSS 中验证多屏 PDF 长图无重复、无缺页，以及截图后的上传、Harness 评分和招聘导入闭环。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 回复任务常用语第一条发送

#### 变更

- 回复任务固定文案不再点击 `#boss-chat-editor-input`，也不再调用 `automation.typeBossReplyMessage`。
- 固定文案动作改为打开 BOSS 常用语面板，读取第一条 `title` 作为实际消息文本。
- 通过 `automation.clickOnTab` 将真实鼠标 hover 到第一条，等待行内 `.phrase-send` 出现后直接点击发送。
- 发送后按第一条实际文本确认新增的 `.item-myself .text-content`，不点击原 `.submit-content .submit`。
- 常用语面板、第一条、文案或发送入口缺失时返回 `BOSS_REPLY_COMMON_PHRASE_NOT_READY` 并停止当前职位，不回退编辑器输入。

#### 验证

- 回复相关定向 38 个、全量 284 个 Node 测试通过，0 fail。
- 目标 ESLint 和根 lint 0 error；保留仓库既有 1552 个 warning。
- Web SPA build 成功，保留既有 CSS、browserslist 和大 chunk warning；`git diff --check` 通过。

#### 未验证

- 尚未在 Electron 客户端真实验证常用语展开、hover 第一行、点击“发送”、消息气泡确认和后续“求简历”动作。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 回复任务在线简历滚动与求简历动作

#### 修复

- 在线简历滚轮命中区域改为外层 `.resume-detail-wrap`，不再按 iframe 完整内容高度生成可能位于视口外的坐标。
- 原生滚轮、CDP 滚轮和 DOM 滚动都必须通过主文档或同源 iframe 的 `scrollTop` 前后变化确认，调用成功不再等同于真实滚动。
- 滚动目标使用稳定 DOM 结构路径匹配前后状态，避免懒加载或元素集合变化导致键错位。
- 固定文案发送后紧接着执行“求简历”时，工具栏可用性最多等待 6 秒；普通求简历、换电话和换微信仍使用约 2 秒快速探测。
- 用户手动停止或发生租约、授权等致命终止时，在线简历弹窗保持当前页面状态，不再强制关闭。

#### 验证

- 回复相关定向 37 个、全量 283 个 Node 测试通过，0 fail。
- 目标 ESLint 0 error；根 lint 0 error，保留仓库既有 warning。
- Web SPA build 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。

#### 未验证

- 尚未重启 Electron 并使用真实 BOSS 会话确认在线简历可见滚动、固定文案后的求简历确认气泡，以及停止时页面保持。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-03 BOSS 简历详情离屏恢复

#### 修复

- 修复日计划连续处理候选人时，第二份 BOSS 简历 canvas 已渲染但 `resume-detail-wrap` 位于视口外，导致 `RESUME_DETAIL_SCROLLER_NOT_READY` 连续失败的问题。
- 截图等待拆分布局就绪和视口可截取；布局签名不再包含会随裁切动画变化的可见矩形尺寸。
- 布局就绪但不可截取时，对 `div#resume`、`resume-detail-wrap` 和祖先 iframe 执行原生 `scrollIntoView`，最多等待 5 秒重新确认。
- 详情打开继续以已渲染 canvas 为就绪，`screenReadyCanvases` 只作为诊断，不阻断截图阶段的离屏恢复。

#### 验证

- 定向 7 个、全量 280 个 Node 测试通过，0 fail。
- 目标 ESLint 0 error；根 lint 0 error，保留仓库既有 warning。
- Web SPA build 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。

#### 未验证

- 尚未在 Electron 客户端使用真实日计划连续处理至少两名候选人，验证第二位候选人的长图截图、上传、`/detail`、Harness 评分和导入闭环。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 AI 寻聘职位画像当前版本同步

#### 新增

- 招聘 `application/position` 返回 `positionHarnessProfileId`、`positionHarnessProfileVersionId`、`positionHarnessProfileVersionCode` 和 `positionHarnessProfileStatus`。
- 只有画像状态为 `EFFECTIVE` 时返回当前版本 ID 和版本编码；长整型版本 ID 按字符串输出。
- i快招职位 chat 同步携带招聘当前 `harnessProfileVersion`，并把版本 ID/编码、状态和画像 ID 纳入变更检测。

#### 变更

- `LeftMenu` 合并职位字段时，响应缺失的画像主体 ID、状态和版本字段沿用已有值，避免刷新清空。
- `createChatPlus` 更新已有会话时保留后端已保存的画像字段；本次不新增版本 ID 列。
- AI 搜索任务评分前按冻结 `positionHarnessProfileId` 查询招聘当前画像；旧数据库搜索条件会刷新为无主键的当前画像条件。
- 当前画像查询失败、画像不存在或版本缺失时停止评分并触发批次终态，不回退本地评分。

#### 边界

- 既有非 AI 任务和历史 `searchConditionId` 兼容路径保持不变。
- 不执行历史 NULL 版本专项修复；后续职位列表同步会自然更新。

#### 验证

- i快招评分上下文、任务详情、匹配和 chat 同步共 60 个定向 Maven 用例通过，Maven reactor `BUILD SUCCESS`。
- 招聘适配器 4 个、provider enricher 与接口契约 6 个定向 JUnit 用例通过，共 10 个；标准 Maven 仍被仓库既有私有依赖的 HTTP 镜像策略阻断。
- 前端 `node --test src/util/*.test.js` 262 个用例通过，0 fail；根 lint、目标 ESLint 和 Web SPA build 通过。
- 三个仓库 `git diff --check` 通过。

#### 数据影响

- 不新增或修改数据库表、字段、索引、唯一键和迁移。

### 2026-12-02 回复任务固定文案随机池

#### 新增

- 回复任务默认固定文案新增 20 条索要附件简历话术池。
- 每次真正执行 `REPLY_MESSAGE` 时重新随机选择一条文案，不在任务启动或候选人入队时预选。
- 显式配置的非默认 `fixedReplyMessage` 继续优先使用。

#### 变更

- 后端未配置文案、配置空白或仍返回旧默认文案“你好，方便发一份简历过来吗？”时，统一进入本地随机池。
- 随机选择只发生在需要发送固定文案的动作分支；附件可用或可直接求简历的候选人不会触发抽样。
- 混合 Humanize 输入、发送前文本校验、永久幂等键和动作结果回传协议保持不变。

#### 验证

- 定向测试 34 个用例通过，0 fail。
- 全量 `src/util/*.test.js` 262 个用例通过，0 fail。
- 回复相关目标 ESLint 0 error；根目录 lint 0 error，保留仓库既有 warning。
- Web SPA build、Electron typecheck 和 Electron build 通过。
- `git diff --check` 通过。

#### 未验证

- 尚未使用真实 BOSS 会话验证 20 条文案的混合输入、发送按钮、消息气泡和随机分布。
- 尚未执行多候选人长跑确认每个实际发送动作都会重新抽样。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。
- 随机池和最终选中的聊天文案不写入前端持久化状态。

### 2026-12-02 回复任务查看在线简历

#### 新增

- 附件简历不可查看时，回复任务先打开候选人在线简历，执行 3-6 次向下滚动并停留 4-8 秒后关闭。
- 在线简历打开前、滚动前和关闭前继续校验任务租约、用户停止和 BOSS 权益弹窗。
- 回复任务日志新增 `candidate.online_resume START/SKIPPED/SCROLL/VIEWED/FAILED/CLOSED/CLOSE_FAILED`，不记录简历正文、姓名或原始 URL。

#### 变更

- 附件不可用后的顺序调整为“查看在线简历 -> 探测求简历 -> 必要时发送固定文案 -> 再求简历”。
- 在线简历优先使用 Electron `automation.mouseWheel` 原生滚轮；不可用时才回退到 DOM 滚动。
- 在线简历按钮缺失、禁用、弹窗加载失败、跨域 iframe 无法读取或滚动失败均按非致命降级处理，不阻断后续动作。
- 弹窗正常查看结束或发生非致命查看失败时关闭；用户手动停止或致命终止时保持当前 BOSS 页面，不执行强制关闭或清理。
- 在线简历浏览不写入后端动作状态。

#### 验证

- 在线简历按钮/弹窗状态、4-8 秒停留范围和 Humanize 操作区间定向测试 33 个用例通过，0 fail。
- 全量 `src/util/*.test.js` 261 个用例通过，0 fail。
- 回复相关目标 ESLint 0 error；根目录 lint 0 error，保留仓库既有 warning。
- Web SPA build、Electron typecheck 和 Electron build 通过，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 通过。

#### 未验证

- 尚未使用真实 BOSS 会话验证在线简历按钮、弹窗 DOM、滚动容器、关闭动画和 iframe 同源/跨域行为。
- 尚未确认查看在线简历是否消耗 BOSS 权益，以及对后续求简历按钮可操作性的影响。

#### 数据影响

- 不新增或修改后端接口、表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 回复任务全量分类与混合 Humanize 输入

#### 变更

- 单次回复任务、单个 BOSS 职位恢复一次完整扫描，最多收集 100 名未读候选人。
- 扫描结果一次提交只读 `reply-candidates/classify`，并按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局稳定排序。
- `FOLLOW_UP_CLOSED` 只累计统计并跳过，不调用 `scan-result`，不提前写入当前任务候选人表。
- 可执行候选人仍逐人处理，只在轮到当前候选人时以单元素 `candidates` 调用 `scan-result`，成功落库后立即执行附件、动作、截图、评分和导入。
- `replyRun.currentCandidateTotal` 改为分类后的可执行候选人数，不表示已经落库的整批人数。
- 固定文案改为混合 Humanize：ASCII 使用 `Input.dispatchKeyEvent` 的 `rawKeyDown -> char -> keyUp`，中文和中文标点逐字使用 `Input.insertText`。
- 输入增加字符级随机停顿、少量 ASCII 错字修正和发送前规范化全量校验；首次失败时清空并最多重输一次，仍失败返回 `INPUT_VERIFY_FAILED` 且禁止发送。
- 保留产品指定操作间隔：消息页、职位、未读、候选人、附件、回复和工具栏动作均为 1-2.5 秒级随机等待；附件截图复用搜索长截图节奏。

#### 验证

- `node --test --test-concurrency=1 src/util/*.test.js`：259 个用例通过，0 fail。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- Electron 目标 ESLint 0 error，`npm run typecheck` 和完整 `npm run build` 通过。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 账号验证 100 人扫描后的虚拟列表定位、全局回访优先和页面重排。
- 尚未验证 ASCII 大小写、数字、英文标点、中文逐字插入、清空重试以及发送按钮和消息气泡状态。
- 尚未验证附件 iframe 多分片截图在完整回复链路中的表现。
- 混合 Humanize 不是完整中文输入法，不承诺规避 BOSS 风控。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键、后端接口和数据库迁移。

### 2026-12-02 历史方案：回复任务逐人增量扫描与固定文案分段输入

#### 变更

- 回复任务不再在开头完整扫描当前职位全部未读，也不再执行全量分类和全局排序。
- 主循环每次只扫描一名尚未尝试的候选人，以 `data-id` 排除本轮已尝试项，缺少 `data-id` 时失败关闭。
- 可执行候选人单人调用 `scan-result` 落库并立即进入附件/动作链路，处理结束后再发现下一位；`FOLLOW_UP_CLOSED` 只计数并跳过，不写当前任务候选人表。
- 单次任务、单个职位仍最多尝试 100 名候选人；本轮顺序改为 BOSS 当前未读列表顺序。
- 打开消息页、职位下拉、职位选择、未读筛选、候选人、附件、“下一个候选人”、固定回复和工具栏动作按产品给定区间随机等待。
- 附件截图移除回复任务独有随机区间，复用搜索长截图的 750ms 渲染等待、1200ms 滚动稳定上限和 120ms 轮询间隔。
- 固定文案继续使用固定编辑器和可信 `Input.insertText`，改为 1-3 个 Unicode 字符分段输入，并在发送前对编辑器文本做规范化全量校验；不一致返回 `INPUT_VERIFY_FAILED`。

#### 验证

- `node --test --test-concurrency=1 src/util/*.test.js`：259 个用例通过，0 fail。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- Web SPA `npm run build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- Electron `npm run typecheck:node` 和完整 `npm run build` 通过。
- 回复执行器、扫描器、截图工具、Electron 输入分发和 preload 涉及文件目标 ESLint 通过。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 页面验证逐人重扫时虚拟列表回顶、已处理候选人消失、列表重排和 100 人边界。
- 尚未验证分段输入后的编辑器格式、光标位置、发送按钮状态及真实发送结果。
- 尚未验证附件 iframe 多分片滚动、拼接和搜索任务表现完全一致。
- 分段输入只降低一次性整段插入特征，不承诺规避 BOSS 风控或消除账号限制。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键、后端接口和数据库迁移。

### 2026-12-02 回复任务求简历优先

#### 修复

- 附件不可查看时不再无条件先发固定文案。
- 新增只读工具栏探测：`REQUEST_RESUME` 为 `AVAILABLE` 时，固定文案回传 `SKIPPED/REQUEST_RESUME_AVAILABLE`，直接点击求简历。
- 求简历按钮为 `UNAVAILABLE/MISSING` 时保持原兜底顺序：先发固定文案，再尝试求简历。
- 探测逻辑不使用动态 `d-c` 属性，只匹配现有工具栏结构和“求简历”文本。

#### 验证

- `aiRecruitReplyTask` 定向 27 个 Node 测试通过。
- `src/util/*.test.js` 全量 258 个 Node 测试通过，0 fail。
- 涉及文件目标 ESLint 和语法检查通过。
- 根目录 `npm run lint` 0 error，保留仓库既有 warning。
- Web SPA `npm run build` 成功，保留仓库既有 CSS 压缩、CSS 语法和大 chunk warning。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 会话中分别验证“历史会话求简历可点击”和“首次会话求简历禁用/不存在”两条 UI 分支。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 自动化蒙层任务级生命周期

#### 修复

- 修复回复任务手动触发后，用户在 RPA 开始前提前切到 BOSS，蒙层首次挂载、页签激活和 BOSS 导航重叠导致 Electron 主线程 `SIGTRAP` 的问题。
- BOSS 导航事件不再恢复或重排蒙层层级；页签激活只更新蒙层尺寸和可见性。
- 蒙层改为 `IDLE/PREPARING/VISIBLE/CLOSING` 任务级状态机，每个任务最多挂载和摘除一次。
- `showOverlay` 等待蒙层内容加载完成后才返回 `ready=true`，回复任务在未就绪时返回 `BOSS_REPLY_OVERLAY_NOT_READY` 并停止 RPA。
- 回复任务以 `taskId/taskChannelId/taskLeaseEpoch` 生成 owner；旧任务迟到的 hide 不会关闭新任务蒙层。

#### 验证

- Electron typecheck、目标 ESLint、Electron build 和 Web SPA build 通过。
- `src/util/*.test.js` 全量 256 个 Node 测试通过。
- `git diff --check` 通过。
- 最新 Electron build 已完成原生定向冒烟：蒙层 `PREPARING` 时切到 BOSS，随后连续 4 次导航到 `/web/chat/index` 并往返主页/BOSS，全程只挂载和摘除一次，进程正常退出，未新增 `Electron-*.ips` 崩溃报告。

#### 未验证

- 尚未完成真实回复任务从后端触发到候选人处理结束的全链路复测；原生蒙层、提前切页和 BOSS 导航竞态已用最新 Electron build 定向验证。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 回复任务禁用附件按钮识别

#### 修复

- 修复回复任务只识别 `.resume-file-content` 附件控件的问题；BOSS 禁用态实际渲染在 `.resume-btn-content`，旧选择器持续得到 `buttonCount=0` 并超时返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`。
- 禁用附件现在明确返回 `DISABLED`，继续执行固定文案和求简历，不再把候选人以 `ATTACHMENT_INSPECT_FAILED` 直接跳过。
- 附件可用态继续返回 `AVAILABLE` 并直接进入截图评分；原生 `disabled` 属性、`aria-disabled=true` 和 `.disabled` class 均按禁用处理。
- 只有两种真实附件按钮都未渲染时才保留加载态轮询和超时失败关闭。

#### 验证

- 回复任务定向测试 25 个用例通过。
- 全量 `src/util/*.test.js` 256 个用例通过，0 fail。
- 目标 ESLint、语法检查、Web SPA build 和 Electron typecheck 通过。

#### 未验证

- 尚未部署后在真实 BOSS 页面复测禁用附件候选人继续发送固定文案和求简历。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 回复任务蒙层二次防护与会话替代恢复

#### 修复

- 修复页签或蒙层已经位于 `contentView` 最上层时仍重复调用 `addChildView` 的问题。
- 修复 BOSS 蒙层已覆盖当前页签时，页签置顶逻辑仍可能把 BOSS 重新顶到蒙层上方的问题。
- 修复回复任务因客户端崩溃重连、旧会话被替换后，日计划写成不可恢复 `SESSION_SUPERSEDED` 的问题。
- 会话 `close_reason` 继续保留 `SESSION_SUPERSEDED`，回复任务、渠道和日计划改记 `TASK_LEASE_LOST`。
- 前后端恢复白名单兼容历史 `STOPPED/SESSION_SUPERSEDED`，当前会话仍执行完整账号、登录和租约校验。
- 修复回复任务因租约丢失或招聘授权失效停止后，结束回调仍可能派发下一职位的问题。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- Electron `npm run typecheck:node` 和目标 ESLint 通过。
- Web `npm run build` 和 Electron `npm run build` 通过。
- 后端 `AiRecruitClientTaskTerminationServiceImplTest` 3 个、
  `AiRecruitReplyTaskServiceImplTest` 43 个，共 46 个用例通过。
- 两个仓库 `git diff --check` 通过。

#### 未验证

- 尚未完成 Electron 完整构建、冷启动和真实回复任务切页复测。
- 尚未部署后端验证新会话替换后的 `TASK_LEASE_LOST` 写入和历史 `SESSION_SUPERSEDED` 手动恢复。

#### 数据影响

- 不新增或修改表、字段、索引、唯一键和数据库迁移。

### 2026-12-02 回复任务租约丢失后允许手动恢复

#### 修复

- 修复回复任务日计划进入 `STOPPED/TASK_LEASE_LOST` 后，“手动触发回复任务”按钮一直置灰的问题。
- 前端手动触发白名单扩展为 `CLIENT_CLOSED`、`TASK_LEASE_LOST` 和历史 `SESSION_SUPERSEDED`，统一通过 `isReplyPlanRecoverableStopCode()` 判断。
- 设置弹窗对租约丢失展示“任务执行中断，可手动重试”，客户端关闭继续展示“客户端已关闭，可手动恢复”。
- 后端手动触发接口同步放开 `STOPPED/TASK_LEASE_LOST`，复用原回复任务重置、渠道重置和立即排队流程。

#### 边界

- `TASK_LEASE_LOST` 按进程崩溃、心跳中断或租约回收后的可恢复执行中断处理。
- 登录失效、账号替换、权益耗尽、用户主动停止等其他 `STOPPED` 原因继续禁止手动恢复。
- 不自动触发任务，不绕过当前客户端会话、BOSS 登录态、自动搜索完成状态和后端租约校验。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- 前端目标 ESLint 和 `npm run build` 通过。
- 后端 `AiRecruitReplyTaskServiceImplTest`：41 个用例通过。
- 两个仓库 `git diff --check` 通过。

#### 未验证

- 尚未部署前后端并在真实客户端点击 `STOPPED/TASK_LEASE_LOST` 日计划的手动触发按钮复测。

#### 数据影响

- 不新增或修改表、字段、索引、约束和数据库迁移。

### 2026-12-02 回复任务蒙层后客户端闪退恢复

#### 修复

- 修复回复任务显示 BOSS 蒙层、尚未开始候选人操作时 Electron 主进程偶发 `EXC_BREAKPOINT / SIGTRAP` 的问题。
- 页签和蒙层提升 z-order 时不再执行 `removeChildView + addChildView`，改为对已挂载 `WebContentsView` 直接重复 `addChildView`，避免导航期间原生父子状态短暂不一致触发宿主层断言。
- 蒙层隐藏只移除子视图，不再先设置零尺寸，减少一次无意义的原生属性变更。

> 2026-12-02 16:35 再次出现同栈崩溃；重复 `addChildView` 仍不足，最终规则以本文件顶部“回复任务蒙层二次防护与会话替代恢复”和需求 042 为准。

#### 验证

- Electron `npm run typecheck:node` 和完整 `npm run build` 通过。
- `TabManager.ts`、`automationOverlay.ts` 定向 ESLint 和 `git diff --check` 通过。
- 开发客户端冷启动成功，BOSS 主签和后台登录监视持续运行，无新的 Electron 崩溃报告。

#### 未验证

- 尚未重新执行真实 BOSS 回复任务的蒙层、职位切换、候选人处理和附件流程。

#### 数据影响

- 不修改后端接口、数据库表、字段、索引或迁移。

### 2026-12-02 回复任务单职位扫描上限调整为 100

#### 变更

- 单次回复任务、单个 BOSS 职位最多扫描 100 名未读候选人，超过 100 名的剩余候选人留到下一轮。
- 前端新增公共常量 `REPLY_SCAN_MAX_CANDIDATES=100`，扫描脚本即使收到更大参数也会收敛到 100。
- 主扫描、扫描日志、候选人定位失败后的两轮重扫全部移除 500 硬编码。
- 后端 `classify` 和 `scan-result` 共用校验改为 100，第 101 名候选人明确拒绝。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：255 个用例通过。
- 后端 `AiRecruitReplyTaskServiceImplTest`：40 个用例通过。
- 后端 `mvn -pl :ihire-solution-start -am test`：605 个用例通过，0 失败，3 跳过。
- 根目录 `npm run lint -- --no-fix`、Web `npm run build`、Electron `npm run typecheck` 通过；lint 输出仓库既有 warning，构建输出既有 CSS 和大 chunk warning。

#### 未验证

- 尚未在测试环境使用超过 100 名真实 BOSS 未读验证首轮截断和下一轮继续处理。

#### 影响

- 不新增或修改表、字段、索引、唯一键和迁移。
- 只读分类、逐人 `scan-result`、全局回访优先、附件评分、导入和权益停止语义不变。

### 2026-12-02 回复任务蒙层与随机操作间隔

#### 新增

- 回复任务新增只覆盖 BOSS 渠道的“AI 寻聘进行中”蒙层；执行成功、失败、用户停止或招聘授权失效时统一关闭。
- 新增 `bossReplyHumanize.js`，统一维护消息页、候选人、回复动作、工具栏动作和附件截图的随机等待区间。
- 新增 `step=overlay phase=SHOWN|HIDDEN|FAILED` 和 `step=humanize phase=WAIT` 诊断日志。

#### 修复

- 修复回复任务执行时没有请求 BOSS 蒙层的问题。
- 修复回复任务真实操作只有固定短等待、执行节奏过快的问题。
- 修复随机等待期间用户停止或招聘授权失效后，仍可能继续下一步操作的问题。
- 清理扫描器真实操作边界上重复的双层等待，DOM 就绪轮询继续保留固定短间隔。

#### 兼容

- BOSS 继续以 `background: true` 执行，不自动激活页签。
- 不改变回复扫描、分类、逐人落库、附件截图、评分、导入、权益停止和 `finish` 协议。
- 不新增表、字段、索引或数据库迁移。

### 2026-12-02 招聘授权失效停机与重新授权

#### 新增

- Electron 主进程为招聘 `accessToken` 增加单调 `tokenGeneration`，识别 HTTP `401/403`、业务码 `9084/9085/9090/9500` 及招聘当前会返回的 `code=0` 鉴权消息，并只向主页 SPA 发送一次同代次失效事件。
- preload 新增 `onAuthExpired`，SPA 新增 `AiRecruitClient.recruitAuthFailure` 运行态和统一失效处理入口。
- 招聘重新授权成功后强制创建新的 `clientSessionId/sessionEpoch`，旧 Token 代次的迟到失败不会影响新会话。

#### 修复

- 招聘授权实际失效后立即停止搜索/回复执行器和自动化脚本，不再等待后续附件、评分或导入接口随机失败。
- 停止本地任务后发送既有 `CLOSED` 心跳，由 i 快招后端终止客户端会话和任务租约，并复用原 `AI_RECRUIT_CLIENT_TERMINATED` 通知，标题和正文不变。
- 授权失效期间禁止搜索任务恢复、任务启动、渠道同步自动重建和日计划/任务 SSE 唤醒；招聘授权弹窗保持到重新授权成功。
- 修正故障停机前预先把任务标成 `STOPPED` 会导致 `stopForChat` 误判无需停止的问题；回复执行器不再把授权失效记成用户主动停止。

#### 兼容

- 不修改招聘前端、招聘后端、通知模板、表结构或数据库迁移；不把全部非 200 响应或普通业务错误当作授权失效。

### 2026-12-02 回复任务后续 DOM 竞态加固

#### 修复

- “未读”筛选首次短暂缺失时继续等待，筛选切换后元素重挂载会重新定位再点击。
- 职位下拉不再依赖 `250/450/600ms` 固定等待，打开下拉、输入职位、等待选项和确认选中结果都改为条件轮询。
- BOSS 暴露选中候选人 `data-id` 时，新会话就绪必须命中目标卡片，避免旧会话残留导致提前进入附件检查。
- 附件控件必须真实渲染为可用或禁用按钮；加载态超时返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`，不再误判为 `MISSING` 后发送固定文案和求简历。
- 固定回复输入框、发送按钮、工具栏动作按钮、确认气泡和确认后收敛状态均等待可见、可用后再操作。
- 附件预览关闭按钮和弹窗消失均增加轮询与重试，避免遮罩残留影响下一候选人。
- 扫描期间检测候选人列表根节点替换；发现后重新激活“未读”、等待列表就绪并整轮重扫，最多 3 次。

#### 验证

- `node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js`：23 个用例通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：249 个用例通过，0 fail。
- 目标文件语法检查、目标 ESLint、根目录 `npm run lint -- --no-fix`、`npm run build` 和 `cd electron && npm run typecheck` 通过。
- 根 lint 仍保留仓库既有 warning；Web build 仍保留既有 CSS、browserslist 和大 chunk warning。
- 全仓 `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 弱网页面复测职位下拉重绘、旧会话残留、附件按钮延迟、工具栏气泡动画、预览关闭动画和扫描根节点替换。

#### 影响

- 不新增表、字段、索引或数据库迁移。
- 不改变回复扫描、分类、动作、附件截图、评分、导入、权益停止、用户停止和逐人落库协议。

### 2026-12-02 回复任务候选人列表异步就绪

#### 修复

- “未读”筛选切换后，BOSS 会短暂卸载再重挂载 `.user-list`；原逻辑固定等待 300ms 后单次检查，导致页面已经显示候选人列表仍返回 `BOSS_REPLY_CHAT_PAGE_NOT_READY`。
- 现在激活“未读”后每 250ms 检查一次，最多 40 次，统一等待页签真实 URL、页面 URL、页签 loading、聊天壳层、未读状态和候选人列表容器。
- 候选人列表同时支持 `.user-container .user-list` 和 `.user-list`；扫描与候选人定位都从实际列表根节点查找 `geek-item[data-id]`，不依赖动态 `d-c` 属性。
- 列表已挂载但候选人卡片为 0 时仍按真实“无未读”处理；等待超时、URL 错误或未读失效继续失败关闭。

#### 诊断

- 新增 `[任务流程] [AI寻聘回复任务] step=unread.candidate_list phase=WAIT|READY|TIMEOUT` 日志。
- 等待诊断包含尝试次数、最大次数、耗时、脱敏页面 URL、页签 URL 匹配、loading、聊天壳层、列表容器、未读状态和页面脚本错误。

#### 验证

- `node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js`：20 个用例通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：246 个用例通过，0 fail。
- 目标文件 ESLint、根目录 `npm run lint -- --no-fix`、`npm run build` 和 `cd electron && npm run typecheck` 通过。

#### 未验证

- 尚未重启或部署桌面端，真实 BOSS 消息页的列表重挂载、弱网和空列表场景待复测。

#### 影响

- 不新增表、字段、索引或数据库迁移。
- 不改变回复扫描接口、候选人动作、附件评分、权益停止和最终 `finish` 协议。

### 2026-12-02 自动日计划任务 UI 会话身份对齐

#### 修复

- 自动日计划任务不再把 `headcountId` 直接当作左侧界面会话键；前端新增 `uiChatId`，按聊天列表映射、显式 UI UUID 或 UUID 执行键解析真实会话。
- 左侧职位卡片、自动选中、评分锚点、延迟 `finish` 和终态清理统一使用 UI 会话身份，自动任务能够展示与手动搜索一致的排队中/执行中状态。
- 旧任务仍以 `headcountId` 作为 `chatId` 时，按 `positionId/headcountId` 回查同一职位的任务和会话。
- 新自动任务创建时优先写入真实会话 UUID；完成卡的 `conversation_history` 写入、SSE/CHAT 推送和 `data-chat-id` 同样使用解析后的 UI 会话。

#### 验证

- `node --test --test-concurrency=1 src/util/*.test.js`：245 个用例通过，0 fail。
- 后端 `AiRecruitSearchTaskCreationServiceImplTest` 和 `SearchTaskExecutionServiceImplTest`：27 个用例通过，Maven reactor `BUILD SUCCESS`。
- 此前目标 ESLint、根目录 `npm run lint`、`npm run build` 和两个仓库 `git diff --check` 通过。

#### 未验证

- 尚未部署前后端，也未重新生成真实自动日计划复测左侧状态、自动选中和本次完成卡。

#### 影响

- 不新增表、字段、索引或数据库迁移，不改变 `/execute`、`/results`、`/finish` 的任务执行键协议。

### 2026-12-02 回复任务逐人落库文档对齐

#### 变更

- 回复任务架构、ADR、数据模型和路线图统一为当前事实：全量只读分类和全局排序后，前端逐位调用 `reply-candidates/scan-result`，当前候选人处理结束后再进入下一人。
- `scan-result` 后端接口仍兼容单次最多 500 条，但当前桌面端固定每次只传 1 名候选人，不再使用 10 人执行窗口。
- ADR-028 的 10 人窗口方案标记为已被 ADR-029 替代；历史需求 034 保留原方案但明确不再是当前实现。

#### 验证

- 核对 `aiRecruitReplyTaskRunner.js`：每位候选人开始前单独调用 `reportReplyCandidateScan()`，请求体只包含当前候选人。
- 核对后端客户端 API：`classify` 和 `scan-result` 保留最多 500 条协议兼容，无执行窗口或批次字段。
- 两个仓库执行 `git diff --check`。

#### 未验证

- 本次只更新文档，不重新执行真实 BOSS 100+ 未读、弱网或中途停止联调。

#### 影响

- 不修改前端代码、后端接口参数、数据库结构或运行配置。
- 附件优先、动作配置、截图评分、招聘导入、权益停止和 08:00-24:00 执行窗口不变。

### 2026-12-01 回复任务逐人落库并立即处理

#### 变更

- 回复任务保留全量未读扫描、只读分类和全局回访优先，但取消每 10 人执行窗口。
- 即将处理某位候选人时才单独调用 `reply-candidates/scan-result`，取得后端快照后立即处理，再进入下一人。
- 每位候选人写库前重新校验任务租约和用户停止状态，停止后不会继续写后续候选人。
- 运行面板改为展示当前候选人序号和可执行总数，不再出现“批”或执行窗口。

#### 修复

- 修复 10 人窗口提前落库后任务中途停止，可能遗留多条没有有效业务动作的待处理记录。

#### 验证

- `aiRecruitReplyTask.test.js` 19 个定向用例和 238 个全量工具测试通过；目标文件语法检查、目标 ESLint、全仓 lint 和 SPA 构建通过。

#### 未验证

- 未执行真实 BOSS 100 条以上未读、弱网和中途停止验证。

#### 影响

- 不新增或修改表、字段、索引、迁移和后端接口。

### 2026-12-01 回复任务交换动作默认隐藏

#### 变更

- 后端动作数据缺失时，桌面端默认只回退到固定文案和求简历。
- 动作状态归一化不再为未返回的换电话、换微信生成 `PENDING`。
- 运行状态面板按候选人实际 `missingActions/actions` 动态展示；服务端显式开启四动作后仍展示四项。

#### 验证

- `aiRecruitReplyTask.test.js` 和 `aiRecruitRuntimeState.test.js` 共 24 个定向用例通过。

#### 未验证

- 未部署客户端，未验证真实回复任务 SSE 候选人和完整 BOSS 长跑。

#### 影响

- 不修改后端接口字段、数据库结构、附件评分、导入、待回访或任务状态机。

### 2026-12-01 回复任务客户端关闭恢复

#### 修复

- 正常关闭正在执行的回复任务时，当前渠道仍以 `STOPPED/CLIENT_CLOSED` 收口，但日计划改为结束当前轮次并重新随机 30-120 分钟；跨业务日进入 `COMPLETED`，不再永久进入 `STOPPED`。
- 历史已经停在 `STOPPED/CLIENT_CLOSED` 的当日计划允许开发/测试手动触发恢复，后端复用原回复任务重置、渠道重置和立即排队流程。
- 前端手动触发门禁把 `CLIENT_CLOSED` 纳入判断，其他 `STOPPED` 原因继续不可触发；运行面板不再直接展示英文内部错误码。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：16 个用例通过。
- 后端回复任务和客户端终止服务定向测试：36 个用例通过，0 failure、0 error、0 skipped。
- 两个仓库 `git diff --check` 通过。

#### 未验证

- 未部署测试环境，未验证真实客户端执行中关闭、重新打开和下一轮自动领取。

#### 影响

- 不新增表、字段、索引或数据库迁移。
- 不改变回复扫描、附件优先、评分导入、权益停止和 08:00-24:00 执行窗口。

### 2026-12-01 回复任务消息页就绪与后台页签保护

#### 修复

- 回复任务打开 BOSS 消息页后轮询真实 `tabs.list()` URL，不能再只凭残留 DOM 判断就绪；必须由 BOSS 页签实际 URL 和页面 `location.href` 同时匹配 `/web/chat/index`，且页签未 loading、聊天壳层已出现。
- “未读”筛选不存在或激活后仍未生效时立即抛出 `BOSS_REPLY_CHAT_PAGE_NOT_READY`，不再继续扫描。
- 扫描脚本返回 `.user-list` 存在状态；容器缺失时以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败，不返回空数组并把任务误结束为 `COMPLETED`。
- 只有消息页 URL、聊天 DOM、未读筛选和候选人列表容器全部就绪时，空候选才表示确实没有未读；页面未就绪统一以 `FAILED` 结束。
- 回复任务继续使用与搜索任务一致的 `background: true` 打开/复用 BOSS 主签，真实渲染但 active 保持 i 快招，不调用 `tabs.activate` 自动切换 BOSS 页签。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：16 个用例通过。
- `node --test src/util/*.test.js`：235 个用例通过，0 fail。
- 目标文件 ESLint 通过。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 warning。
- `npm run build`：Web SPA 构建成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `cd electron && npm run typecheck`：Node 和 Web typecheck 通过。
- `git diff --check` 通过。

#### 未验证

- 需要重启桌面端后在真实 BOSS 页面复测：从推荐页触发回复任务时保持停留在 i 快招、页签实际导航到 `/web/chat/index`、未读筛选和 `.user-list` 缺失时返回 `FAILED`。

#### 影响

- 不新增表、字段、索引或数据库迁移。
- 不改变回复任务扫描请求、候选人动作、附件评分、权益弹窗和最终 `finish` 协议。

### 2026-12-01 回复任务逐步诊断日志

#### 新增

- 回复任务统一输出 `[任务流程] [AI寻聘回复任务] step + phase` 日志，可直接复用现有 `任务流程` Console 过滤入口；覆盖任务受理与忽略原因、BOSS 消息页打开、实际页签 URL、聊天壳层就绪、职位切换、未读筛选、扫描结果、扫描上报失败、候选人选择、动作发起、附件截图/上传/评分/导入和最终 `finish`。
- 未读扫描结果额外记录 `candidateCount/candidateDomCount/visibleCandidateCount/hasUserList/unreadFilterFound/unreadActive/pageUrl`；扫描为 0 时使用 warning 级别明确输出页面诊断。
- 消息页等待每 5 次输出一次 URL、`hasChatShell`、登录页和页签 loading 状态，便于定位停留在推荐牛人页或导航未提交。

#### 验证

- 两个改动文件 `node --check` 通过。
- 目标文件 ESLint 和 `git diff --check` 通过。
- `node --test src/util/*.test.js`：234 个用例通过。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 `no-console` warning。
- `npm run build`：Web SPA 构建成功，保留仓库既有 CSS、大 chunk 和 browserslist warning。

#### 未验证

- 尚未在真实 BOSS 页面复现“停留在推荐牛人页并扫描 0 人”，需要重启桌面端后重新触发回复任务并查看新增日志。

#### 影响

- 只增加诊断日志和扫描结果中的只读页面状态字段，不修改回复任务执行、停止、重试、扫描上报或 `finish` 状态规则。
- 不新增表、字段、索引或数据库迁移。

### 2026-12-01 AI 自动日计划结果条件恢复

#### 修复

- 修复 AI 自动任务在列表预筛成功后被前端误拦截的问题：当渠道任务和请求都没有 `searchConditionId` 时，前端不再对 AI 任务报告必填字段缺失，允许 `/results` 发出并由后端从 `conversation_history.initial_search_condition_id` 补齐兼容值。
- 普通非 AI 搜索任务继续要求 `searchConditionId`；AI 与普通任务的判定统一收敛到 `resolveTaskResultSearchCondition`。
- `/results` 依赖未就绪、请求上下文缺失、必填字段缺失、响应缺少候选人映射和网络/业务失败改为结构化错误，不再返回空数组冒充成功。
- 推荐执行结果增加 `SUCCESS/FAILED/SKIPPED`，`runRealAggregateSearch` 会传播推荐失败，自动任务不会再在评分链路未启动时结束为成功。

#### 验证

- 新增 `taskResultCondition.test.js` 4 个用例，覆盖渠道优先、请求兜底、AI 服务端兜底和非 AI 必填。
- `node --test src/util/*.test.js`：234 个用例通过，0 fail。
- 根目录 `npm run lint -- --no-fix` 通过，0 error；项目既有 warning 未在本轮处理。
- `npm run build` 通过。

#### 未验证

- 尚未部署测试环境，未使用新的自动日计划任务复验 `/results`、`taskResumes`、Harness 评分和 `RESUME_SCORE_BATCH_COMPLETED` 全链路。

#### 影响

- 不新增表、字段、索引或迁移，不修改评分画像来源。
- 依赖后端从同一用户、同一 `chatId` 的有效会话历史读取 `initial_search_condition_id`。

### 2026-12-01 回复任务支持停止本次轮次

#### 新增

- “AI 寻聘运行状态 → 运行状态”当前状态卡片下方新增“停止本次回复”，仅在日计划 `REPLY_RUNNING` 时展示。
- 停止前显示二次确认，明确只结束本轮，30-120 分钟后自动开始下一轮，AI 自动回复不会关闭。
- 新增 `stopAiRecruitReplyTask`，调用 `POST /ai-recruit/task/reply-task/stop`。

#### 修复

- 停止成功后先登记当前任务租约的用户停止标记，再取消脚本，执行器以 `STOPPED/STOPPED_BY_USER` 收尾，不再记为执行失败。
- 用户停止不调用 `/finish` 覆盖后端事务，但继续解锁 BOSS 页签并清理本地任务租约。
- 附件评分轮询和候选人动作节点增加停止标记检查，避免用户停止后继续轮询或操作 BOSS。

#### 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：15 个用例通过，0 fail、0 cancelled、0 skipped。
- 目标文件 ESLint 通过。
- `git diff --check` 通过。

#### 未验证

- 未执行 build，未部署测试环境。
- 尚未在真实 BOSS 回复执行中验证脚本取消、页签解锁和下一轮自动领取。

#### 影响

- 不新增表、字段、索引或迁移；不改变自动回复窗口、附件优先、权益停止、评分和导入规则。

### 2026-12-01 回复任务正式自动运行并保留测试手动入口

#### 变更

- 回复任务不再把设置弹窗手动触发作为正式运行入口；后端默认自动物化，正式构建隐藏手动按钮。
- 开发、测试和 QA 构建默认展示“手动触发回复任务”，可用 `VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE=true|false` 显式覆盖。
- 自动物化开启后，测试环境可在 `REPLY_WAITING` 自动等待状态手动立即执行；`REPLY_RUNNING` 仍不可重复启动。
- 正式构建在日计划完成后显示“今日回复已结束”，不再显示“可手动执行”。
- 手动和自动回复任务共用执行逻辑，整轮结束后都由后端重新计算 30-120 分钟等待时间。

#### 验证

- `aiRecruitFeatureFlags.test.js` 和 `aiRecruitReplyTask.test.js` 共 20 个 Node 用例通过。
- 根目录 `npm run lint` 通过。
- 本次改动文件定向 `git diff --check` 通过。

#### 未验证

- 尚未在测试环境验证自动物化后的 `REPLY_WAITING -> 手动立即执行 -> 下一轮重新计时` 完整联调。
- 按当前约定未执行 build，未提交代码。

#### 影响

- 不新增表、字段、索引或数据库迁移。
- 正式构建只隐藏测试入口，后端手动接口仍保留用于 QA 和故障排查。

### 2026-12-01 回复任务跨轮待回访

#### 新增

- BOSS 回复扫描支持稳定 `locatorHash`、旧会话哈希兼容字段、回访状态和关闭状态展示。
- 未读虚拟列表从顶部滚动到动态底部连续稳定后结束，按完整 `data-id` 去重；目标候选人滚动到可视区后再点击。
- 点击候选人后监听 `/wapi/zpjob/chat/geek/info`，校验 UID 和职位身份，通过后才执行附件或动作。
- `geek/info` 监听能力不可用或身份不匹配时停止当前回复职位；响应超时或无法解析时只跳过当前候选人，不把无身份校验的会话继续执行。
- 回复候选人按 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 处理，历史已完成的固定文案和工具动作不重复执行。

#### 修复

- 已取得附件或进入评分的历史候选人显示为“已结束回访”并跳过，不再被当成新未读候选人。
- 扫描请求不再包含原始 `uid/dataId`，旧格式哈希只用于后端只读历史匹配。

#### 验证

- `aiRecruitReplyTask.test.js` 和 `aiRecruitRuntimeState.test.js` 共 21 个 Node 用例通过。
- 四个回复执行相关源码 `node --check` 通过。
- 根目录 `npm run lint`、`cd electron && npm run typecheck`（Node/Web）和 `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 账号验证虚拟列表完整滚动、`geek/info` 监听时序、跨轮未读重现和附件出现后的关闭转换。
- 按当前约定未执行 Web/Electron build。

### 2026-12-01 回复任务遇到沟通权益弹窗时停止当前职位

#### 修复

- 回复任务现在同时识别当前 BOSS 权益弹窗和旧 `vip2` 商业弹窗，不依赖每次变化的动态弹窗 ID。
- 未读扫描、会话切换、附件检查、固定回复和求简历/换电话/换微信流程都会检查权益弹窗；点击失败后也会补检一次。
- 命中后只关闭 `.boss-popup__close`，不点击购买、支付或遮罩下层页面，并抛出 `BOSS_ENTITLEMENT_REQUIRED`。
- 当前回复职位以 `FAILED` 回传并停止处理该职位剩余候选人；后端继续下一个 `WAITING` 职位，不停止整个日计划。

#### 验证

- 回复任务和权益弹窗定向测试 14 个通过。
- 全量工具及自动化 Node 测试串行执行 234 个通过，0 fail、0 cancelled、0 skipped。
- 根目录 `npm run lint`、Electron typecheck、四个源码文件语法检查和 `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 沟通权益耗尽场景验证弹窗关闭、当前职位失败和下一个职位继续执行。
- 按当前约定未执行 Web/Electron build，未部署测试环境。

### 2026-12-01 回复任务改为附件优先

#### 变更

- 回复任务打开候选人会话后先探测附件按钮；附件可用时不再发送固定文案、求简历、换电话或换微信，缺失动作统一回传 `SKIPPED/ATTACHMENT_AVAILABLE`。
- 附件通过 BOSS 预览 iframe 滚动截图并拼接长图，不再读取或下载原始附件；截图完成后立即关闭预览，再上传招聘文件中心、评分并按分数线导入。
- 附件不可用时保留原动作流程；工具按钮不存在、已经完成或联系方式已经交换时回传 `SKIPPED`，不伪造成功。
- BOSS 固定回复输入框切换为 `#boss-chat-editor-input[contenteditable='true']`，附件关闭按钮标记前清理旧标记，避免复用失效 DOM。
- 保持现有边界：客户端重启后不恢复已经点击但未完成的候选人，只按下一轮 BOSS 当前未读列表重新扫描。

#### 验证

- 回复任务与附件定向测试 16 个通过。
- 全量工具及自动化 Node 测试串行执行 230 个通过，0 fail、0 cancelled、0 skipped。
- 目标 ESLint、根目录 `npm run lint`、四个修改文件语法检查和 `git diff --check` 通过。
- Electron Node/Web typecheck 通过。

#### 未验证

- 尚未在真实 BOSS 回复页验证附件按钮、PDF iframe 跨页滚动、弱网加载、预览关闭和完整评分导入。
- 按当前约定未执行 Web/Electron build，未部署测试环境。

### 2026-11-30 左侧职位列表保持用户选中项

#### 修复

- 修复 `recruit-workflow` 来源的候选人详情职位定位在职位列表刷新后覆盖 `chosenJobId`，导致用户选中的“产品经理”被重置为第一项“前端开发”的问题。
- 选中项统一按“当前有效会话 > 持久化 `chosenJobId` > 候选人来源 `headcountId`”解析；候选人来源只在没有其他有效选择时兜底。
- 职位 `positionId` 和聊天 `id` 比较统一做字符串归一化，避免后端字段类型不一致导致恢复失败。

#### 验证

- 新增选择优先级测试 5 个，全部通过。
- 全量工具 Node 测试串行执行 214 个通过，0 fail。
- 目标 ESLint、根目录 `npm run lint` 和 `git diff --check` 通过。
- `npm run dev` 启动成功，`http://localhost:8081/` 返回 200。
- `npm run build` 通过，产物生成到 `dist/spa`。

#### 未验证

- 尚未在测试环境完成用户选中“产品经理”后刷新、首次候选人详情跳转的真实账号复测。
- 本次未修改后端接口和数据结构。

### 2026-11-30 BOSS 权益采集弱网分段超时

#### 修复

- 修复 BOSS 权益采集把整页加载和接口响应共用 15 秒预算的问题：页面路由和 DOM 就绪最多 45 秒，页面就绪后接口响应最多 30 秒，整轮采集最多 180 秒。
- BOSS 主签打开后直接进入用户中心，账号成功后再进入职位列表，避免职位列表与账号页导航竞争。
- 账号阶段失败后立即跳过职位、购买职位权益和账号权益；职位阶段失败或职位列表不完整时同样不再进入权益点击。
- 删除权益目标对上一轮本地职位快照的回退，避免弱网失败后继续用旧职位执行 RPA；失败时保留的最近成功快照只用于诊断。
- 页面未就绪返回 `BOSS_PAGE_READY_TIMEOUT`，接口等待超时统一返回 `API_TIMEOUT`；`collection.complete` 不再以成功 phase 包裹 `PARTIAL/FAILED` 结果。

#### 验证

- 定向 `node --test src/util/bossSnapshotCollectionTimeout.test.js src/util/bossJobActionTarget.test.js src/util/bossSnapshotNormalizer.test.js`：37 个测试通过。
- 全量工具 Node 测试串行执行 218 个通过，0 fail。
- 目标文件 ESLint、根目录 `npm run lint`、`node --check` 和 `git diff --check` 通过。

#### 未验证

- 尚未在用户本次弱网环境重启客户端复测真实账号、职位与两类权益的完整采集。
- 本次未修改后端接口、数据库和任务协议，未执行 Web/Electron build。

### 2026-11-30 AI 寻聘 BOSS 详情慢加载恢复

#### 修复

- 修复 AI 寻聘候选人预筛 `PASS` 后，BOSS 详情页加载较慢被原 12 秒合并超时误判为失败的问题。详情容器和简历 canvas 现在分别等待 25 秒与 35 秒，容器出现后不再重复点击候选人卡片。
- 修复详情首次等待 4 秒后 BOSS 仍在显示“正在加载中”时再次点击卡片、却被 `ELEMENT_OCCLUDED` 立即判失败的问题：加载遮罩存在时跳过重复点击，临时遮挡继续等待原 25 秒详情预算。
- 详情清理会等待残留加载层落定；若加载成上一位候选人的异步详情，先关闭旧详情再开始下一位，避免串用候选人或继承遮罩。
- 详情打开阶段补入页面级重试边界：慢详情、canvas 缺失和元素不稳定类错误允许清理后重开一次；`BOSS_ENTITLEMENT_REQUIRED`、`TASK_STOPPED` 和 `TAB_NOT_FOUND` 不重试。
- 新增 `detail.open.detected`、`detail.canvas.waiting`、`detail.canvas.ready`、`detail.open.timeout` 和 `detail.canvas.timeout` 阶段日志，便于区分页面打开慢与截图正文未就绪。

#### 验证

- 定向 Node 测试 5 个通过。
- 全量工具 Node 测试串行执行 219 个通过，0 fail。
- 目标文件 ESLint 和根目录 `npm run lint` 通过，0 error。
- 相关源码 `git diff --check` 通过。

#### 未验证

- 尚未重启本地 Electron 客户端复测慢详情首轮场景。
- 尚未验证恢复后能继续完成截图、上传、`/detail`、收藏和打招呼。
- 按当前约定未执行 Web/Electron build。

### 2026-11-29 AI 寻聘搜索筛选模式停止策略

#### 修复

- `FILTER_ONLY` 搜索不再因沟通额度为 0 被前端执行守卫停止，完成条件只使用累计详情评分通过人数与期望简历数。
- `FILTER_AND_GREET` 不再要求期望简历数大于 0，也不按目标数提前结束；继续由沟通上限、BOSS 权益、候选池耗尽、时间窗和用户停止控制。
- 手动搜索状态只在 `FILTER_ONLY` 时返回 `EXPECTED_RESUME_COUNT_EMPTY`，并暴露归一化 `filterMode` 供执行流程复用。
- 后端筛选并打招呼批次返回 `shouldContinue=null`；前端仍只在明确 `false` 时停止，避免把空值误判成结束。

#### 验证

- 前端定向 Node 测试 26 个通过。
- 全量 `node --test src/util/*.test.js` 199 个通过，0 fail、0 cancelled、0 skipped。
- 根目录 `npm run lint` 通过，0 error。
- 后端对应批次、日计划、任务快照、手动搜索上下文和 Harness 回调定向测试通过；全量 Maven 测试 560 个通过，0 failure、0 error、3 skipped。
- 两个仓库 `git diff --check` 通过。

#### 未验证

- 尚未在真实桌面端、BOSS 页面和测试环境验证两种筛选模式的长跑、权益耗尽和期望数边界。
- 按用户要求未执行 build，也不把本地测试视为部署或真实渠道验证。

### 2026-11-28 AI 寻聘预筛尾批冲刷

#### 新增

- 新增 `aiRecruitScoreBatchFlow` 批次决策：统一输出继续扫描、立即开批或停止。
- 新增 8 个 Node 用例，覆盖仍可翻页、整页淘汰、列表耗尽、空扫描尾批、满批和权益停止边界。

#### 修复

- 修复上一轮已累计少量 `PASS/UNKNOWN`、下一轮推荐列表返回空数组时直接结束，导致尾批没有进入 `/results` 开批、详情截图上传和封批的问题。
- 空扫描现在不会重复提交预筛，也不会仅凭 `hasMore=true` 形成无限循环；无累计候选人时正常停止。
- 列表仍有更多候选人时继续预筛，即使当前页候选人全部被 `REJECTED`。

#### 验证

- `node --test src/util/aiRecruitScoreBatchFlow.test.js` 通过，8/8 测试成功。
- `node --test src/util/*.test.js` 通过，196/196 测试成功，0 fail、0 cancelled、0 skipped。
- `npx eslint src/util/aiRecruitScoreBatchFlow.js src/util/aiRecruitScoreBatchFlow.test.js src/pages/IndexPage.vue` 通过，无 error。
- 根目录 `npm run lint` 通过，0 error；输出 1515 个既有 `no-console` warning。
- `npm run build` 成功，仅有既有 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 BOSS 账号验证最后一次翻页返回空数组、剩余通过人数少于 `batchSize` 的完整开批和封批链路。

### 2026-11-28 AI 寻聘客户端状态合并招聘 Token 有效性

#### 新增

- 心跳新增可选布尔字段 `recruitAccessTokenValid`，从桌面端 preload `getAccessTokenStatus()` 读取，只表达招聘 noauth Token 是否仍可用。
- i 快招复用 `ai_client_session.last_error_code=RECRUIT_ACCESS_TOKEN_EXPIRED` 作为招聘投影标记，不新增数据库字段。

#### 变更

- Token 无效时，所有发往招聘的 `CLIENT_SESSION_CHANGED.state` 在非 `CLOSED/ERROR` 生命周期下统一投影为 `OFFLINE`，心跳 `connectionState` 同步为 `OFFLINE`。
- 持久化会话仍保持 `READY/BUSY` 等生命周期，任务租约、搜索和回复执行状态不受 Token 失效影响；Token 恢复后的下一次心跳清除标记并恢复原状态。
- 旧版 preload 没有 Token 状态接口时不发送新字段，保持旧客户端兼容；接口存在但读取失败时失败关闭为无效。

#### 修复

- 修复招聘侧只看到桌面端进程在线、但 noauth Token 已过期时机器人开关仍显示在线并无法通过客户端状态关闭的问题。

#### 验证

- `node --test src/util/aiRecruitClientHeartbeat.test.js` 通过，5/5 测试成功。
- `node --test src/util/*.test.js` 通过，182/182 测试成功，0 fail、0 cancelled、0 skipped。
- 目标 ESLint 通过，无 error。
- 根目录 `npm run lint` 通过，0 error；输出 1512 个既存 `no-console` warning。
- `npm run build` 通过，仅有既存 CSS 压缩、chunk 体积和 browserslist warning。
- i 快招 `AiRecruitClientSessionServiceImplTest`、`AiRecruitChannelStateServiceImplTest`、`AiRecruitDayPlanServiceImplTest` 共 27 个测试通过，Maven reactor build success。
- i 快招全量 Maven 测试 529 个通过，0 failure、0 error、3 skipped，Maven reactor success。
- 两个仓库 `git diff --check` 通过。

#### 未验证

- 尚未在真实 Electron 客户端和测试环境验证 Token 过期、重新打开招聘侧授权、招聘机器人开关以及自动恢复。

### 2026-11-28 AI 寻聘 SSE 搜索任务快速唤醒

#### 变更

- `AiRecruitClient` 对匹配当前客户端会话的搜索任务 SSE 调用已有 `SearchTasks/resumeFromCurrent`，不再只依赖 10 秒 `/search/task/current` 轮询等待任务。
- `AI_RECRUIT_DAY_PLAN` 改为先应用日计划状态，再根据 `ownerClientSessionId/currentSearchTaskId` 决定是否唤醒已有搜索任务。
- 搜索唤醒要求 `taskKind=SEARCH`、有效任务 ID 和租约代次、当前 `clientSessionId/sessionEpoch` 完全匹配；回复任务继续走独立执行器。
- 本地 `runningTaskId` 或 runtime `queue` 非空时跳过；同一会话同一任务合并进行中的 Promise 并做 5 秒去重，不同任务在旧请求结束后重新判断。
- `/search/task/current` 仍是唯一任务恢复权威源，未恢复旧 `STEP_COMMAND` 指令执行协议，也未修改 `runTask`、搜索、评分、打招呼、结果回写或 `/finish`。

#### 验证

- 目标 ESLint 通过，无 error。
- `node --test src/util/*.test.js` 通过，175/175 测试成功，0 fail、0 cancelled、0 skipped。
- 根目录 `npm run lint` 通过，0 error；输出 1511 个既存 `no-console` warning。
- `npm run build` 通过，仅出现既有 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过。

#### 未验证

- 尚未在真实 Electron 客户端和测试环境验证 SSE 建连、重连快照、事件丢失、旧会话事件过滤和任务实际启动延迟。

### 2026-11-28 AI 寻聘移除桌面端旧运行策略

#### 变更

- `SettingsModal.vue` 删除工作时间段、周末及节假日只读项、时段校验和相关样式，设置弹窗只保留渠道启停、BOSS 权益手动采集和回复任务手动触发。
- `scheduleEstimator.js` 删除 `DEFAULT_WORK_SLOTS`、本地预计时长和 `predictSchedule` 兜底，只保留后端返回时间的格式化；相关卡片注释同步改为只读 `/search/task/estimate`。
- 打开和保存设置不再 GET/PUT `/ai/runtimePolicy/config`；`runtimePolicyApi.js`、后端接口和历史数据继续保留。
- AI 搜索和回复的执行窗口完全由任务 `taskKind + filterMode` 决定，后端队列、执行门禁和前端执行守卫使用同一口径。

#### 验证

- `SettingsModal.vue`、`LeftMenu.vue`、`scheduleEstimator.js`、`RetryConfigCard.vue` 和 `AIProfileActionPanel.vue` 目标 ESLint 通过。
- `node --test src/util/*.test.js` 通过，172/172 测试成功，0 fail、0 skipped。
- 根目录 `npm run lint` 通过，0 error；仍有 1509 个既存 `no-console` warning。
- `npm run build` 通过，仅有既存 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过；本地 Web dev server 可启动，BrowserSkill 截图因扩展版本不兼容未完成。

#### 未验证

- 尚未在真实 Electron 客户端完成设置弹窗交互、保存渠道启停和凌晨/08:00 边界的端到端联调。

### 2026-11-28 AI 寻聘心跳响应乱序保护

#### 修复

- 修复 `/execute` 领取新租约后，执行前发出的旧心跳响应晚到并返回 `LOST/NONE`，导致新任务在几秒内被 `INTERRUPTED` 停止的问题。
- 心跳响应现在必须与请求时的 `clientSessionId/sessionEpoch/currentTaskId/taskLeaseEpoch` 匹配；旧 session 响应整体忽略，旧任务租约响应不得覆盖本地新 epoch。
- 忽略过期租约响应后立即补发当前租约心跳，只有匹配当前 epoch 的 `LOST` 才执行停止流程。

#### 验证

- 任务上下文和执行守卫定向 Node 测试 15/15 通过。
- 全量 `src/util/*.test.js` 最终复跑 172/172 通过，根目录 `npm run lint` 和目标 ESLint 通过。
- 按约定未执行 build；测试环境真实任务重跑仍待验证。

### 2026-11-28 AI 寻聘心跳续租任务状态同步

#### 修复

- 心跳续租成功后同时回写 `SearchTasks` 当前任务和 `AiRecruitClient`，避免后端已续租、任务对象仍保留 `/execute` 初始到期时间，导致任务运行约两分钟后误判 `TASK_LEASE_LOST`。
- 执行守卫只在 `currentTaskId` 明确匹配时采用客户端租约，并在任务与客户端都有到期时间时取较新值；`LOST` 和 epoch 不一致不再影响其他任务。
- 租约过期判断统一解析 `Date`、毫秒数和 ISO 字符串，修复 ISO 时间直接转数字得到 `NaN` 后跳过过期校验的问题。

#### 验证

- `aiRecruitTaskContext` 与 `aiRecruitTaskExecutionGuard` 定向 Node 测试 14/14 通过。
- 全量 `src/util/*.test.js` 171/171 通过，目标 ESLint 和根目录 `npm run lint` 通过。
- 按约定未执行 build；真实任务超过两分钟的心跳续租长跑仍待测试环境验证。

### 2026-11-28 AI 寻聘任务租约回写恢复与推荐页遮罩防护

#### 修复

- `/execute` 返回的客户端会话和任务租约现在立即合并回 `SearchTasks` 与 `AiRecruitClient`；`/finish`、`/results` 和心跳复用同一 `clientSessionId/sessionEpoch/taskLeaseEpoch`。
- `/finish` 与 `/results` 响应先经过统一业务成功校验，`success=fail` 不再被本地误判为任务已结束，避免前端显示中断而后端长期保持运行。
- 客户端会话身份与任务租约拆开：当前客户端会话可用于停止尚未领取租约的 `WAITING` 重复任务，但租约 epoch 和过期时间只在当前客户端任务匹配时回填，不能借用运行中任务的租约。
- BOSS 推荐页的职位选择、筛选和推荐操作增加 `.vip-mask` 可见性保护：遮罩存在时只等待 DOM 消失，超时返回 `BOSS_PAGE_OCCLUDED`；首次 CDP 报该遮罩遮挡时最多等待并重试一次，不删除遮罩或穿透点击。

#### 验证

- `bossRecommendMaskGuard`、`aiRecruitTaskContext` 和 API 错误定向 Node 测试共 13 个通过，0 失败。
- 任务上下文、`SearchTasks`、`taskResumeBridge`、`IndexPage` 和 BOSS 推荐自动化目标文件 ESLint 通过。
- 后端租约服务、渠道终态服务和控制器 3 个定向测试类共 43 个用例通过，0 失败；后端 reactor 编译通过。
- 两个仓库 `git diff --check` 通过；按约定未执行 build。

#### 未验证

- 尚未在真实 BOSS 客户端完成“新进程首轮推荐搜索 + `vip-mask` 出现/消失 + 失败终态回写 + 后端队列释放”的完整复测。

### 2026-11-28 BOSS“剩余权益”首次失败自动重试

#### 修复

- “剩余权益”首次出现 `ELEMENT_CHANGED_BEFORE_RELEASE`、目标/菜单定位失败、严格命中失败或误离职位列表时，最多自动重试一次。
- 重试前重新加载并等待 BOSS 职位列表，第二次重新定位职位、`.more-operate` 和“剩余权益”，不复用第一次的 DOM 标记。
- `API_TIMEOUT`、响应空体、HTTP 错误、归一化失败、目标文本非法和采集取消不重试，避免点击已触发后重复请求 `/paid/detail`。

#### 验证

- 定向 `bossJobActionTarget.test.js` 23/23 通过，全量 `src/util/*.test.js` 163/163 通过。
- 目标文件 ESLint、Electron typecheck、语法检查和差异检查通过；按约定未执行 build。

#### 未验证

- 真实 BOSS 页面首轮严格点击失败后，第二次重新进入职位列表并成功取得 `paid/detail` 仍需客户端真机复测。

### 2026-11-28 AI 寻聘职位可见性与手动搜索关联

#### 修复

- 左侧招聘中职位改为同时校验在招白名单、职位画像开关和 AI 寻聘开关，避免仅开启职位画像的职位进入 i 快招。
- 职位画像卡和重试配置卡可在客户端会话完全就绪前回显同 BOSS 账号的招聘侧原关联，不再从 `SSO_AUTHENTICATED` 开始长期等待。
- BOSS 职位下拉排除已被其他系统职位占用的当前账号渠道职位，并保留当前职位自己的有效绑定。
- 搜索按钮和点击处理同时要求上下文可执行、绑定 `ACTIVE` 且选中职位等于已保存关联。

#### 变更

- `manual-search-context` 前端请求支持 `displayOnly=true`，严格和展示请求分别合并并发调用；任务创建仍使用严格门禁。
- 用户修改关联后在选择时立即同步招聘侧，成功后重读上下文；点击搜索只确认关联仍有效，不延迟到搜索时静默改绑。

#### 验证

- `applicationPositions` 与 `aiRecruitManualSearch` 定向 Node 测试 19 个通过，0 失败。
- 目标文件 ESLint 和差异检查通过；按约定未执行 build。

#### 未验证

- 测试环境部署后的 SSO 首次登录默认回显、两位招聘人员并发占用和真实 BOSS 账号改绑仍待联调。

### 2026-11-28 AI 寻聘凌晨搜索时间窗

#### 修复

- 前端执行守卫按 `filterMode` 区分执行窗口：仅筛选搜索允许全天，打招呼搜索和回复任务保持 `08:00-24:00`。
- 任务缺少筛选模式时由默认 `FILTER_ONLY` 改为 `FILTER_AND_GREET`，与后端失败关闭策略一致。
- `IndexPage.vue` 在执行守卫前从当前任务和 BOSS 渠道构建冻结上下文，避免有上下文却未传给守卫。
- 手动搜索继续读取后端 `manualSearchAllowed/manualSearchAllowedUntil/manualSearchBlockedReason`，凌晨打招呼职位显示明确提示并在 08:00 后刷新。

#### 验证

- 3 个定向 Node 测试文件共 21 个用例通过，0 失败。
- 根目录 `npm run lint` 通过，0 error。
- `npm run build` 通过，仅保留既有 Vite/CSS 和 chunk 体积 warning。

#### 未验证

- 尚未在真实桌面客户端验证凌晨仅筛选执行、08:00 边界和打招呼任务不恢复。

### 新增

- 初始化 AI 协作入口 `AGENTS.md`。
- 新增按维护者拆分的架构、ADR、路线图、数据模型、需求、变更和 AI 日志体系。
- 新增本次 AI 初始化需求与详细执行日志。
- 新增 AI 寻聘 V2.1 迭代需求基线和前端/桌面端实施账本。
- 新增 V2.1 五份原始文档的权威关系、缺失引用和评审门槛记录。
- 新增 `docs/legacy-docs.md`，覆盖 `docs/` 根目录 26 份旧专题文档的模块入口、状态和权威关系。
- 新增 BOSS 本地快照采集需求、归一化模块、采集编排及 `node --test` 单元测试。
- 新增 BOSS 账号、公司、完整职位、账号权益和购买职位权益的本地 Vuex 快照字段与 getter。
- 新增 BOSS 登录态驱动的自动采集和自动同步，采集完成后将账号、职位和权益输出到客户端控制台。
- BOSS 自动采集日志统一使用 `[BOSS采集]` 前缀，便于控制台过滤完整采集链路。
- 新增回复任务 SSE 执行器、BOSS 未读会话扫描器、500 条分片上报和任务租约校验。
- 新增 Electron 受限 IPC `automation:typeBossReplyMessage`，通过 CDP 原生输入固定回复文案，不接受 renderer 传入任意 selector。
- 新增固定文案、求简历、换电话和换微信的动作结果回传，支持失败动作跨执行轮次重试。
- 新增回复附件稳定引用、BOSS 同源附件下载、招聘文件中心上传、附件评分状态轮询和两阶段查重导入。
- 新增回复附件评分报告查询和回复任务附件执行定向测试。
- 新增 Electron `AI 寻聘`运行状态入口和右侧面板，展示日计划、客户端、BOSS、当前职位、扫描进度、渠道状态和停止原因。
- 新增回复候选人动作状态、附件评分/导入状态、待人工确认和失败重试提示。
- 新增 BOSS 渠道适配器契约、能力枚举、适配器版本和 `channelExt` schema 兼容校验；不兼容版本会失败关闭。
- 新增 AI 寻聘统一 API 错误模型、稳定错误码和可重试标记。
- 新增桌面端正常退出关闭心跳握手、认证失败退出清理和旧设置入口回滚开关。
- 新增招聘权威职位画像保存结果收敛：保存失败保留编辑态，成功后用招聘重新读取的画像覆盖本地。
- 新增招聘侧 AI 寻聘聚合查询契约说明，明确账号投影与客户端投影分离。
- 新增 BOSS 推荐列表批量预筛工具和 `POST /ai-recruit/task/{taskId}/prefilter-batch` API。
- 新增 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED` SSE 等待、三元上下文校验、`uniqSign` 结果合并和缺失结果 `UNKNOWN` 降级。
- 新增自动打招呼服务端额度闸门，每次真实 BOSS 点击前调用 `/ai-recruit/task/greeting-quota/check`。
- 新增启动前沟通额度预检查，`FILTER_AND_GREET` 在打开 BOSS 推荐页前调用 `/ai-recruit/task/greeting-quota/precheck`。
- 新增打招呼动作结果回传重试工具，使用不可变 payload 和同一幂等键最多尝试 3 次。
- 新增回复任务上下文识别：`TASK_CONTEXT + taskKind=REPLY` 启动现有回复执行器，固定文案从任务配置快照回退到默认文案；相关 Node 测试 51 个通过。
- 新增桌面端设置弹窗“手动触发回复任务”，调用 `POST /ai-recruit/task/reply-task/trigger` 并展示客户端、BOSS 和日计划触发条件。
- 新增桌面端设置弹窗“手动采集 BOSS 权益”，复用现有单飞采集器强制刷新账号、职位和权益，并展示登录态、采集状态和最近成功时间。
- 新增 BOSS iframe + open shadow root 分页 RPA：按 `part="next"` 驱动 BOSS 页签 CDP 点击，逐页监听职位列表接口，并按 `totalSize` 校验完整职位集合。
- 新增 BOSS 运行状态登录信号：常驻登录监视结果直接驱动运行面板，并在 SPA 刷新后补发当前登录态。
- 新增 BOSS 启动自动可见后台主签需求、ADR 和 AI 执行日志，明确隐藏监视页由可见 background 主签替代。

### 变更

- 根 `README.md` 补充 Web、Electron、验证命令和文档入口。
- 文档索引、路线图和数据模型增加 V2.1 当前迭代入口。
- 根 `AGENTS.md` 和 `docs/README.md` 接入旧文档总索引，要求非微小改动按模块读取相关原文。
- V2.1 数据模型只记录候选接口边界，不复制后端 DDL。
- 调试完成后恢复 BOSS 登录成功后的本地快照自动采集和自动同步；调试期设置页手动触发入口已关闭。
- BOSS 登录态驱动的自动采集与 AI 寻聘客户端会话解耦，每次新登录周期强制刷新一次；会话建立后只补报状态，避免重启后被旧快照拦截或重复采集。
- 当前通过 `AUTO_BOSS_COLLECTION_ENABLED = false` 临时关闭 BOSS 自动采集；Electron 设置页恢复手动采集入口，已有快照读取、退出态上报和完整快照同步继续运行。
- BOSS 职位发布预检查改为只读本地快照；没有快照时直接放行，不打开 BOSS 页签，也不主动请求 BOSS 接口。
- BOSS 快照增加总超时取消、分阶段状态、完整性校验、账号切换清理和购买权益新鲜度校验。
- 自动采集复用现有 BOSS 页签打开能力，以 background 模式打开或复用 BOSS `tabId`，不切换当前 active 页签；i 快招页面不受操作影响。
- 采集期间显示只覆盖 BOSS 的“正在查看渠道权益”蒙层，完成、失败或超时后自动关闭。
- 回复任务使用独立执行队列和任务状态，`/search/task/queue` 与 `/search/task/current` 中的 REPLY 任务不再进入旧聚合搜索执行器。
- 固定文案失败可使用永久业务键重试；其他动作使用每次执行轮次唯一的幂等键，成功后由后端 `missingActions` 阻止重复动作。
- 回复附件只在候选人当前会话最新附件发生变化时上传和评分；相同附件引用重复上报返回已有评分记录。
- 附件导入严格执行当前 BOSS 职位的分数线、硬性条件和一票否决结果；低于分数线时保留评分结果但不导入。
- 招聘导入采用 `isSelectPosition=false` 查重后 `isSelectPosition=true` 正式落库；第二阶段结果未知时进入 `PENDING_CONFIRM`，不自动重复导入。
- 运行面板的“已处理”优先读取回复执行器实际处理数；普通 `SKIPPED` 不显示自动重试，低分附件固定显示“分数未达标”。
- SSO 成功后按“招聘用户 + 招聘企业”创建客户端会话；切换用户或企业时关闭旧会话并生成新的 `openRequestId/clientSessionId`。
- 心跳改为会话建立后立即上报，之后每 10 秒一次；连续三次失败标记离线，网络恢复和下一条成功心跳自动恢复在线。
- 渠道状态上报 `SESSION_CONTEXT_CHANGED` 时清理旧会话、重新 `session/open` 并单次重试，不允许在旧会话内覆盖账号上下文。
- BOSS 快照上报增加当前登录周期新鲜度门禁，避免账号切换后把上一个账号的缓存职位上报为当前账号数据。
- 招聘侧 AI 寻聘页面读取客户端运行状态时，只使用与当前 BOSS 账号匹配的 `CLIENT` 投影；本地健康探测仅负责浏览器唤起反馈。
- 推荐列表预筛由逐候选人调用改为一次批量提交；SSE waiter 在 POST 前注册，匹配事件优先于迟到的 POST 失败。
- `PASS/UNKNOWN` 进入详情截图评分，`REJECTED` 跳过；预筛 POST 失败后保留 30 秒观察窗口，仍无匹配 SSE 或总等待超时则停止当前爬取流程。
- 筛选并打招呼模式改为服务端额度最终校验；本地额度仅用于预判，服务端响应覆盖本地使用数和剩余数。
- 筛选并打招呼任务的批大小改为按实时剩余沟通额度计算：剩余 1 至 4 取剩余数，剩余 5 及以上取 5；`FILTER_ONLY` 继续按期望简历数计算且忽略沟通额度。
- 打招呼结果回传等待改为 500ms、1000ms 递增重试；失败日志补充实际尝试次数，便于区分后端业务失败和短时网络失败。
- 回复任务 SSE 由 `REPLY_SCAN_CONTEXT` 收敛为 `TASK_CONTEXT`；客户端不再等待后端逐步下发扫描步骤。
- 已沟通候选人跳过并继续，职位额度耗尽、BOSS 权益不足和校验失败均停止当前职位打招呼循环。
- 自动搜索完成后默认不再自动生成回复任务；日计划只在后端返回 `COMPLETED` 后展示手动触发入口，点击成功后更新为 `REPLY_WAITING`。
- 手动触发携带当前 `clientSessionId/sessionEpoch`，不在前端自行生成回复任务、职位执行单元或伪造等待时间。
- BOSS 职位列表改为读取 iframe 内 `bzl-pagination`，通过 `part="next"` 和禁用 class 判断可点击状态；每页先监听 `/wapi/zpjob/job/data/list` 再真实点击，最多采集 50 页，`hasMore=false` 或累计数达到 `totalSize` 后停止，全部页合并数与 `totalSize` 一致时标记完整。
- 桌面端进入客户端主页后，BOSS 渠道启用且主 tab 不存在时自动以 background 模式创建；已存在则复用，旧隐藏主签原位转为可见，不重复导航或切换 active。
- BOSS 登录监视不再根据 background 可见状态直接跳过刷新，改为仅在 active、业务锁、自动化蒙层或推荐页场景暂停。

### 修复

- 修复筛选并打招呼任务在沟通额度已耗尽时仍打开 BOSS、执行预筛和详情截图，直到候选人收藏后才在打招呼阶段失败的问题：启动前预检查拒绝时直接结束当前职位，不显示蒙层、不打开推荐页、不执行 RPA。
- 修复 BOSS 已打招呼但结果回传遇到短时网络波动时只尝试两次、容易导致今日已沟通数量漏写的问题：现在最多尝试 3 次且始终复用同一幂等键。
- 修复开启 AI 寻聘任务后 Electron 偶发闪退：BOSS 页面被站点关闭或 renderer 退出后，旧 `TabManager` 仍对 `undefined/destroyed` 的 `WebContentsView` 执行原生调用并触发主线程断言。现在所有热路径统一经过安全 getter，失效 tab 按对象身份清理并同步清除 BOSS 单例、后台渲染和 active 引用；自动化 runner 中止旧 Page 并返回 `TAB_NOT_FOUND`，overlay 失效后下次展示重建。Electron Node typecheck、目标 ESLint、差异检查和本地冷启动通过；主动终止 BOSS renderer 后应用未闪退，30 秒内自动重建新 tab，真实搜索任务场景仍待复测。
- 修复 AI 寻聘手动搜索在招聘筛选为三项“不限”时仍打开 BOSS 筛选弹窗的问题：`/search/task/create`、`/current`、`/execute` 补齐冻结配置和执行快照，`/current` 恢复不再用空字段覆盖本地上下文；AI 任务缺失 BOSS 筛选时按全 `0` 处理，普通非 AI 任务继续保留历史默认值。自动任务仍优先读取自己的冻结配置，并继续与手动任务共用推荐执行器。前端 3 个定向测试文件 15 个用例、全量 188 个 Node 测试、根 lint 和后端 3 个定向测试类 57 个用例通过；真实自动/手动任务 BOSS 页面联调待验证。
- 修复 BOSS 购买职位权益首次点击遇到安全取消后整个阶段直接失败的问题：“剩余权益”现在只对定位、菜单、严格命中和职位列表路由类可恢复异常重试一次，重试前重新进入职位列表并重新定位；接口等待超时和响应解析失败仍直接失败，避免重复触发已可能成功的点击。
- 修复 BOSS“剩余权益”菜单在按下期间消失后，`mouseReleased` 穿透到下方职位卡片并进入机械工程师编辑页的问题：CDP 新增严格命中模式，点击前等待目标稳定，按住后目标仅移动时跟随新中心并再次精确命中，只有消失、遮挡或持续不稳定才取消释放；购买权益点击后立即校验路由，离开职位列表时跳过账号权益；`channel-state` 只允许 `snapshotStatus=SUCCESS` 的完整快照上报。定向 25 个、全量 161 个 Node 测试、目标 ESLint、Electron typecheck 和差异检查通过，真实客户端重启待复测。
- 修复 BOSS 购买职位权益后残留全屏 `div.iframe-box-shade` 导致账号权益阶段 `ELEMENT_OCCLUDED` 的问题：购买成功后先恢复职位列表并等待遮罩消失，账号权益点击前再次执行 DOM 遮罩检查，超时返回 `BOSS_PAGE_OCCLUDED`；采集成功收尾也不再只判断 URL，列表页存在阻塞遮罩时仍重载复位。真实账号完整采集已恢复为 `SUCCESS`，最终遮罩计数为 0。
- BOSS 权益采集增加统一分步日志：所有顶层阶段以及页签准备、接口监听、导航、响应等待、分页、单独职位权益点击、账号权益入口、快照提交、页签恢复和蒙层关闭均输出 `[BOSS采集] step=... phase=...`，失败时带错误码、错误消息和耗时，便于按步骤定位测试环境异常。
- 将 BOSS 权益采集顺序调整为“账号 → 完整职位 → 单独职位权益 → 账号权益”：职位列表完成后先触发一次 `paid/detail` 获取全部购买职位权益，再通过职位列表页头采集账号权益；`ACCOUNT_POOL` 职位仍只关联账号级权益。
- 修复 BOSS 已登录、权益已采集但职位画像下拉仍显示“正在同步当前 BOSS 账号职位”的问题：两个职位配置卡不再把 `manual-search-context` 已加载作为本地 RPA 职位展示前置条件；完整职位快照可直接展示并允许先选职位，执行上下文就绪后自动保存关联，后端 `READY/BUSY` 门禁保持不变。
- 修复职位画像首屏批量请求 `manual-search-context` 导致 `CLIENT_SESSION_NOT_READY` 的问题：上下文只在客户端会话进入 `READY/BUSY`、卡片可编辑且具备职位/会话 ID 时读取；历史只读卡和已执行重试卡不再请求，相同职位和会话的并发请求合并为一次。i 快招后端保留安全门禁，并将错误细分为未找到会话、具体非可执行状态和渠道身份未同步完成。
- 修复 BOSS 账号切换后职位画像编辑只能显示旧职位裸 ID 的问题：`manual-search-context` 现在返回原关联职位名称、当前 BOSS 会话账号和具体失效状态；前端不再把旧 ID 注入下拉，并校验职位快照属于当前 BOSS 用户和公司。用户必须从当前账号开放职位中重新关联，改绑提交当前账号身份和原 `bindingVersion`。
- 修复客户端会话初始 `channelStateVersion=0` 导致心跳持续被后端拒绝的问题；新会话在 `session/open` 后立即生成大于 `0` 的单调版本，连接态先显示“连接中”，心跳成功后才显示已连接。
- 明确职位画像 BOSS 职位下拉使用 `BossData.jobList` 的 RPA 快照；仅保留开放且具有 `externalJobId/encryptJobId` 的职位，并为 `CLIENT_SESSION_NOT_READY` 增加渠道同步提示和会话 READY 后自动重试。

- 修复 BOSS 后台采集在总超时后仍可能继续写入 store 或恢复页签的竞态。
- 修复隐藏 BOSS 单例导航可能把客户端窗口带到前台的问题。
- 修复自动快照采集停留在 i 快招页签时，职位列表滚动和权益入口 hover 可能命中异常页面的问题。
- 修复购买职位权益在 hover 菜单显示前查找“更多/剩余权益”导致 `job-action-not-found` 的问题。
- 修复购买职位权益 hover 后依赖旧 DOM 标记，页面重渲染时出现 `job-title-not-found-after-hover` warning 的问题。
- 修复购买职位权益 hover 职位标题无法稳定打开 BOSS 操作弹层的问题；改为定位右侧 `.more-operate`，并优先通过同进程 CDP 在后台 BOSS tab 内发送鼠标移动。
- 修复 BOSS hover 弹层“剩余权益”为 `li.job-operate-item` 时未参与操作入口查找，导致仍报 `job-action-not-found` 的问题。
- 修复 BOSS 当前职位列表位于 iframe 内时 `.more-operate` 坐标未叠加 iframe 偏移、且依赖 hover 无法稳定打开菜单的问题；改为在同一 BOSS `tabId` 的 iframe 内先可信点击“更多”，hover 仅作为失败兜底。
- 新增 BOSS 操作菜单失败诊断日志，输出点击命中元素、popover `open` 状态和“剩余权益”节点状态，统一使用 `[BOSS采集]` 标记。
- 修复购买职位权益归一化只提供沟通权益便捷字段的问题，新增 `viewPrivilege`，并在渠道状态、采集控制台和旧快照回退路径中同时保留查看与沟通权益；关联职位时兼容 `竞招职位-/集招职位-` 展示前缀。
- 修复非固定回复动作把动作下标当作尝试号，导致跨轮次重试复用旧幂等键而被后端判重的问题。
- 修复回复任务结束回传缺少客户端会话和任务租约上下文的问题。
- 修复回复附件流程依赖搜索评分批次和 `condition_resume` 的问题；回复附件独立写 `reply_task_candidate -> resume_blind2/resume_detail2 -> resume_score_record`。
- 修复同一招聘企业内切换用户时复用旧客户端会话的问题。
- 修复会话上下文变化后复用原 `openRequestId` 可能拿到旧 `clientSessionId` 的问题。
- 修复 Harness 回调早于批次 POST 响应时前端尚未注册监听导致结果丢失的竞态。
- 修复自动打招呼仅依赖本地额度快照，可能在 BOSS 权益已变化时继续点击的问题。
- 修复回复任务仍依赖已移除的 `REPLY_SCAN_CONTEXT` 导致任务上下文无法启动执行器的问题。
- 修复设置弹窗只能等待自动回复排队的问题；自动物化关闭后，搜索完成态也可由用户确认后安全触发一轮回复任务。
- 修复 BOSS 登录后尚未采集账号和公司身份就立即发送 `channel-state`，导致后端持续返回 `CHANNEL_IDENTITY_REQUIRED` 并每 30 秒重试的问题；登录成功改为等待当前登录周期完整快照，退出登录仍即时上报，10 秒心跳不受影响。
- 修复 BOSS 职位翻页依赖滚动容器猜测、第二页懒加载未触发导致 15 秒超时的问题；改为 iframe 内真实分页按钮点击，并在页码不递增、空页仍 `hasMore` 或总数不一致时失败关闭。
- 修复第一页已包含全部 BOSS 职位时仍可能进入分页探测的问题；当累计职位数已达到接口 `totalSize` 时直接结束，即使接口异常返回 `hasMore=true` 也不再点击下一页。
- 修复 AI 寻聘运行面板的 BOSS 登录态依赖权益采集和 `channel-state` 响应、刷新后长期显示未知的问题；登录态现在独立读取常驻监视，未确认时显示“检测中”。
- 修复 BOSS 权益控制台只展示职位 ID 和权益来源、导致无法确认具体职位与额度的问题；新增账号权益明细和职位与权益对照表，并区分职位级权益与 `ACCOUNT_POOL` 账号共享权益。
- 修复 BOSS 主 tab 改为启动可见后台页后，3 分钟登录监视刷新会被“可见即跳过”条件永久阻止的问题。
- 修复 VIP BOSS 账号分页按钮存在但位于职位 iframe 当前视口下方时，采集直接报 `JOB_NEXT_PAGE_NOT_VISIBLE` 并导致职位、账号池权益目标均为空的问题；现在先通过 BOSS tab 原生滚轮尝试滚动，若 iframe 未响应则在同一 BOSS tab 内对分页按钮执行 `scrollIntoView`，重新探测可见后才点击。
- 修复 BOSS 采集控制台表格使用中文属性名、容易被误认为本地快照字段契约变更的问题；表格属性名统一回 `jobName/rightsSource/viewPrivilege` 等模型字段。
- 恢复采集完成后的 `[BOSS采集] 完整快照集合` 日志，合并展示账号、职位、账号权益、购买职位权益及版本状态；BOSS 采集日志不再对业务字段做脱敏替换。
- `channel-state.snapshot.jobs` 仅上报 `normalizedJobStatus=OPEN` 的职位；关闭和未知状态职位只保留在本地完整快照，避免向后端同步无执行价值的职位。
- 修复 BOSS 职位列表归一化漏采岗位条件及 `viewCount/concatCount/interestCount/remainDays` 的问题；购买职位统计增加完整/分页范围标识，完整无购买职位与仅当前已采集页无购买职位分别输出原因。
- 修复 BOSS 权益目标只识别 `PURCHASED` 的问题；有效目标统一为 `OPEN && (PURCHASED || ACCOUNT_POOL)`，账号池职位关联账号权益。存在开放购买职位时只用一个职位触发一次“剩余权益”，一次响应保存全部购买职位权益。
- 修复 BOSS 在线竞招职位权益未写入 `channel-state.snapshot.account.channelExt.boss.accountPrivileges.onlineCompetitiveJobQuota` 的问题；采集结果中的 `countType=7` 现在映射为 `usedCount/totalCount/remainingCount`，招聘侧可正常展示在线竞招职位数量。
- 修复 BOSS 购买职位权益点击偶发落到职位详情的问题：操作触发器只接受 `.more-operate`，权益入口只接受精确“剩余权益”且删除二次点击；CDP 点击前增加命中节点遮挡校验，失败/部分成功或取消时强制将 BOSS 主签恢复到职位列表。
- 修复 BOSS 权益采集偶发跳到发布职位页的问题：账号权益限定为页头稳定入口 `#header [ka="header_nav_rights"]`，点击后持续校验用户中心路由；“剩余权益”从触发器作用域继续回退到同一职位卡片；CDP 对 iframe 目标逐层校验父页面宿主和最终元素命中，父层被发布按钮或其它浮层覆盖时失败关闭。
- 修复上述安全收紧造成的权益采集回归：账号权益不再错误要求点击前已经位于用户中心，并允许职位列表到用户中心的正常导航；CDP 修正 iframe 宿主命中链，后台页签 `elementFromPoint` 返回空时不再误报 `ELEMENT_OCCLUDED`，恢复单职位“更多 → 剩余权益”点击链路。

### 移除

- 移除客户端启动补采和职位预检查触发采集，BOSS 登录后的同步流程负责自动采集。
- 2026-11-23 曾移除设置页 BOSS 手动采集调试入口；2026-11-25 已以正式设置项恢复，不收窄为调试状态。
- 移除 BOSS 快照专用视口开始/结束 IPC、原页签恢复逻辑和未使用的 BOSS 职位列表事件桥接。
- 新推荐列表链路不再调用旧的单候选人预筛 API；旧导出暂时保留兼容。

### 2026-12-01 AI 寻聘回复任务全局分类与执行窗口（历史方案）

> 该版本使用的 10 人前端执行窗口已由 2026-12-01 的逐人落库方案替代；本节保留当时的实现和验证记录。

#### 新增

- 新增只读 `POST /ai-recruit/task/reply-candidates/classify`，对当前 BOSS 职位的全部未读候选人返回 `FOLLOW_UP_RESPONSE/NEW_UNREAD/FOLLOW_UP_CLOSED` 分类和统计。
- 新增前端全量分类合并、全局排序、分类汇总和每 10 人执行窗口工具。
- 运行面板新增待回访、新未读、已评分跳过和当前执行窗口展示。

#### 变更

- 回复任务先扫描完整未读列表，再调用只读分类接口，最后按全局回访优先顺序逐窗口调用原 `scan-result` 落库执行。
- `replyCandidates` 只接收当前及已执行窗口中由后端成功落库的候选人；等待后续窗口的候选人保留在局部内存，不再一次进入运行面板。
- `FOLLOW_UP_CLOSED` 不再提前写入当前任务候选人表，只保留分类计数。
- 后端分类按职位批量预取当前任务和同账号、公司、职位的历史回访候选人，避免逐个未读会话重复查询。
- 写接口仍以每批后端响应作为最终执行依据，本地分类不能覆盖服务端最新状态。

#### 修复

- 修复回复任务一次扫描 100 个以上未读时，运行面板一次出现大量待处理候选人的问题。
- 修复待回访候选人位于扫描列表后部时，可能排在新未读后面的问题。
- 修复为分类每个候选人重复查询历史回复记录导致全量扫描数据库访问次数线性放大的问题。

#### 验证

- 前端 `aiRecruitReplyTask.test.js` 19 个用例通过。
- 前端全量 `src/util/*.test.js` 238 个用例通过；`npm run lint` 0 error，`npm run build` 构建成功并保留既有 CSS/包体积警告；`git diff --check` 通过。
- 后端三组定向测试 48 个用例通过，包含只读分类、批量历史预取、回访关闭和 Controller 路由。
- 后端全量 `mvn -pl :ihire-solution-start -am test` 602 个用例通过，0 failure、0 error、3 skipped，`BUILD SUCCESS`。
- 未执行真实 100 条以上 BOSS 未读列表、弱网执行窗口切换和跨窗口待回访联调。

#### 数据库

- 不新增或修改表、字段、索引和迁移。

## 2026-12-07

- 修复搜索轮询收到回复任务后提前停止。

- 2026-12-08 招聘再次唤醒和定时心跳共用会话校验。明确失效后更换开启请求号，同次重建重试复用请求号。新会话立即发送心跳并按当前渠道登录态上报完整快照。

- 2026-12-09 BOSS 搜索截图按推荐页 iframe 内容区计算锁滚时的可见高度；分片滚动和末屏修正使用相同边界。

## 2026-12-10 本地运行日志

新增生产默认开启的脱敏桌面运行日志；设置支持按时间范围导出。

桌面公共点击入口记录定位、命中和点击后 DOM 变化；回复任务 DOM 等待超时记录最后可用状态。

任务切换后，点击观测、HTTP 失败和截图沿用操作开始时的任务标识。写入恢复时补记丢失条数。

新增四种系统电源事件日志。系统休眠停止任务与等待，唤醒确认会话和心跳后重新调度。

- 2026-12-10 [零沟通额度职位手动搜索](../../requirements/huang218/061-zero-greeting-quota.md)。桌面端收到零额度终态或启动前额度预检拒绝时，显示一次额度提示。按任务 ID 绑定结果，跳过推荐评分等待，并采用 finish 确认的终态。

回复附件末屏支持 1px 取整误差；搜索首片偏差不超过 10px 时重新定位并重截，缺片停止上传。

回复附件滚动诊断增加 attachment.drag 和 attachment.wheel 前后采样。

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

- 2026-12-15：仅筛选和筛选并打招呼任务在点击受遮挡时复查 VIP 权益窗，命中后停止后续候选人操作。

- 2026-12-15 BOSS 推荐任务检测到权益耗尽后直接提交 finish。按会话、租约和渠道保存收尾请求；同一页面会话内恢复该租约时，仅重试 finish，避免重复选职位和打开候选人详情。

- 2026-12-16 账号中心点击被遮挡时等待 500 毫秒重试一次。仍被遮挡则暂存本轮职位与权益采集结果，最后一次打开账号中心确认账号，核对职位权益所属用户后写入快照。末次失败时结束本轮并丢弃暂存结果。

- 2026-12-16 自动采集、快照变化和会话恢复共用上报去重。按客户端会话、会话代次和采集快照识别已确认请求；失败可重试，账号重新登录、新会话或新快照可重新上报。

## 2026-12-17 职位翻页遮挡处理

BOSS 权益采集翻页前间隔 150ms 确认页码和按钮位置、尺寸稳定。点击被遮挡后每 500ms 重新定位，最多等待 5 秒。jobs.next_page_occluded 记录页码、遮挡 class 和白名单提示词。

## 2026-12-17 优先采集开放职位

权益采集优先选择「开放中」，按 type=5 和当前页码匹配职位响应。已选中时复用本轮导航后的响应，未找到标签时沿用全部职位流程。
