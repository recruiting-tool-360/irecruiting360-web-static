# 文档体系

本目录同时承载既有专题设计和按维护者拆分的 AI 协作文档。既有 `docs/*.md` 是当前业务流程、接口、客户端和自动化的重要来源，继续原位保留；新增需求、架构、决策、路线图和 AI 日志按“类别 / 维护者”写入。

## 目录契约

| 路径                                    | 用途                                    |
| --------------------------------------- | --------------------------------------- |
| `architecture/<owner>/architecture.md`  | 模块、依赖、运行时机制和已知边界        |
| `adr/<owner>/adr.md`                    | 全仓库唯一的架构决策记录                |
| `roadmap/<owner>/roadmap.md`            | 已完成、进行中、后续计划和待确认项      |
| `changelog/<owner>/CHANGELOG.md`        | 新增、变更、修复和移除                  |
| `data-model/<owner>/data-model.md`      | 前端状态、接口对象、ID 语义和持久化边界 |
| `ai-log/<owner>/ai-log.md`              | AI 任务摘要索引                         |
| `ai_log/<owner>/YYYY-MM-DD-NNN-slug.md` | AI 详细执行日志                         |
| `requirements/<owner>/NNN-slug.md`      | 需求背景、范围、验收和实施结果          |
| `plans/<owner>/`                        | 复杂需求的设计与实施计划                |

`ai-log` 是摘要，`ai_log` 是详细日志，两者命名不同是有意保留的契约，不创建第三种别名。

## 当前迭代

| 入口                                                                                                                        | 用途                                                                                                    | 状态                   |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------- |
| [002 AI 寻聘 V2.1 迭代需求基线](requirements/huang218/002-ai-recruit-v2.1-baseline.md)                                      | 五份需求文档的权威关系、范围、评审门槛和待确认项                                                        | 评审中                 |
| [003 BOSS 本地快照采集](requirements/huang218/003-boss-local-snapshot-collection.md)                                        | BOSS 账号、公司、职位、账号权益和购买职位权益采集；含点击安全与失败恢复                                 | 本地实现中             |
| [004 AI 寻聘结构化列表批量预筛](requirements/huang218/004-ai-recruit-structured-prefilter.md)                               | BOSS 列表批量提交、Harness SSE 等待和结果合并                                                           | 已实现待联调           |
| [006 BOSS RPA 职位源与会话就绪提示](requirements/huang218/006-boss-rpa-job-source-session-readiness.md)                     | BOSS 职位下拉来源、初始心跳版本和 READY 提示                                                            | 已实现待联调           |
| [007 BOSS 职位分页 RPA](requirements/huang218/007-boss-job-pagination-rpa.md)                                               | iframe + open shadow root 分页按钮、完整职位合并和 totalSize 校验                                       | 已实现待真机联调       |
| [008 BOSS 运行状态登录信号](requirements/huang218/008-boss-runtime-login-status.md)                                         | 常驻登录监视、刷新后状态补发和运行面板独立登录态                                                        | 已实现待真机联调       |
| [009 BOSS 启动自动可见后台主签](requirements/huang218/009-boss-startup-visible-background-tab.md)                           | 启动自动创建或复用 background BOSS 主签，active 保持 i 快招                                             | 已实现待真机联调       |
| [010 BOSS 账号切换后的职位关联重选](requirements/huang218/010-boss-account-switch-rebinding.md)                             | 原关联只读展示、当前账号职位重选和改绑身份来源                                                          | 已实现待联调           |
| [011 AI 寻聘凌晨搜索时间窗](requirements/huang218/011-ai-recruit-greeting-window.md)                                        | 仅筛选全天执行，打招呼搜索和回复限制 08:00-24:00                                                        | 已实现待联调           |
| [012 AI 寻聘职位可见性与手动搜索关联](requirements/huang218/012-ai-recruit-position-visibility-manual-binding.md)           | 左侧双开关过滤、未就绪原关联回显和渠道职位占用过滤                                                      | 已实现待联调           |
| [014 AI 寻聘移除桌面端旧运行策略](requirements/huang218/014-ai-recruit-remove-legacy-runtime-policy.md)                     | 设置弹窗不再读写旧工作时段，AI 执行窗口由任务筛选模式固定                                               | 已实现待联调           |
| [015 AI 寻聘 SSE 搜索任务快速唤醒](requirements/huang218/015-ai-recruit-sse-search-task-wakeup.md)                          | SSE 仅提示任务可用，`/current` 继续作为任务恢复权威源                                                   | 已实现待联调           |
| [016 AI 寻聘客户端状态合并招聘 Token 有效性](requirements/huang218/016-ai-recruit-client-access-token-status-projection.md) | 心跳上报布尔有效性，Token 失效时招聘客户端投影为离线                                                    | 已实现待联调           |
| [018 BOSS WebContents 生命周期恢复](requirements/huang218/018-boss-webcontents-lifecycle-recovery.md)                       | 页面关闭或 renderer 退出后统一清理失效 tab、中止旧自动化并按需重建                                      | 已实现待任务复测       |
| [019 AI 寻聘预筛尾批冲刷](requirements/huang218/019-ai-recruit-prefilter-tail-batch-flush.md)                               | 列表耗尽或空扫描时用不足额通过候选人开尾批，不无限等待凑满                                              | 已实现待联调           |
| [020 AI 寻聘搜索筛选模式停止策略](requirements/huang218/020-ai-recruit-search-stop-policy.md)                               | 仅筛选按期望数停止且跳过沟通额度，筛选并打招呼按沟通上限停止                                            | 已实现待联调           |
| [022 AI 寻聘 BOSS 详情慢加载恢复](requirements/huang218/022-ai-recruit-slow-detail-open-recovery.md)                        | 详情容器与 canvas 分段等待，慢加载受控重开且不重复点击                                                  | 已实现待真机复测       |
| [024 AI 寻聘启动前沟通额度预检查](requirements/huang218/024-ai-recruit-greeting-quota-precheck.md)                          | 打招呼任务先校验额度，额度不足时不打开 BOSS、不显示蒙层、不执行 RPA                                     | 已实现待联调           |
| [025 AI 寻聘打招呼结果回传重试](requirements/huang218/025-ai-recruit-greeting-result-report-retry.md)                       | 打招呼成功回传最多重试 3 次，复用同一幂等键，避免今日沟通计数漏写                                       | 已实现待联调           |
| [026 AI 寻聘回复任务附件优先执行](requirements/huang218/026-ai-recruit-reply-attachment-priority.md)                        | 有附件直接 iframe 截图评分，前置动作回传 `SKIPPED`；无附件才执行动作                                    | 已实现待真机联调       |
| [027 AI 寻聘回复任务沟通权益弹窗停止](requirements/huang218/027-ai-recruit-reply-entitlement-dialog-stop.md)                | 识别 BOSS 权益弹窗并停止当前回复职位，日计划继续下一个职位                                              | 已实现待真机联调       |
| [028 AI 寻聘回复任务跨轮次待回访](requirements/huang218/028-ai-recruit-reply-follow-up.md)                                  | 30 天未读回访、历史动作复用、附件/评分永久关闭、候选人身份校验、消息页 URL/DOM 就绪门禁和 BOSS 后台执行 | 已实现待联调           |
| [029 AI 寻聘回复任务手动触发可见性](requirements/huang218/029-ai-recruit-reply-trigger-visibility.md)                       | 正式包自动触发，开发/测试保留手动立即执行入口                                                           | 已实现待联调           |
| [030 AI 寻聘回复任务停止本次轮次](requirements/huang218/030-ai-recruit-reply-task-manual-stop.md)                           | 仅运行中可停止，本轮停止后保留自动回复并重新计时                                                        | 已实现待联调           |
| [031 AI 寻聘自动日计划结果条件恢复](requirements/huang218/031-ai-recruit-auto-day-plan-result-condition-recovery.md)        | 自动任务允许后端从会话历史补齐结果条件，并向上传播推荐失败                                              | 已实现待联调           |
| [032 AI 寻聘回复任务客户端关闭恢复](requirements/huang218/032-ai-recruit-reply-client-close-recovery.md)                    | 正常关闭后重新计时，历史 `STOPPED/CLIENT_CLOSED` 可手动恢复                                             | 已实现待联调           |
| [033 AI 寻聘回复任务交换动作默认隐藏](requirements/huang218/033-ai-recruit-reply-exchange-actions-visibility.md)            | 默认只展示固定文案和求简历，按后端实际动作动态恢复交换动作                                              | 已实现待联调           |
| [034 AI 寻聘回复任务全局分类与执行窗口](requirements/huang218/034-ai-recruit-reply-execution-window.md)                     | 全量只读分类和全局回访优先；10 人落库粒度已由 035 调整                                                  | 历史方案               |
| [035 AI 寻聘回复任务逐人落库并立即处理](requirements/huang218/035-ai-recruit-reply-single-candidate-persistence.md)         | 取消 10 人窗口并逐人落库；当前由 047 恢复全量分类和全局排序                                             | 历史方案               |
| [036 AI 寻聘自动日计划任务 UI 会话身份对齐](requirements/huang218/036-ai-recruit-auto-day-plan-chat-identity.md)            | 自动任务按真实会话 UUID 展示左侧状态、选中态和本次完成卡，旧任务按 `headcountId` 兼容映射               | 已实现待联调           |
| [037 AI 寻聘回复任务候选人列表异步就绪](requirements/huang218/037-ai-recruit-reply-async-list-readiness.md)                 | “未读”切换后等待候选人列表重挂载，超时才以页面未就绪失败                                                | 已实现待真机复测       |
| [038 AI 寻聘回复任务 DOM 竞态加固](requirements/huang218/038-ai-recruit-reply-dom-race-hardening.md)                        | 会话、附件、固定回复、工具栏、预览关闭和扫描根节点统一条件轮询                                          | 已实现待真机复测       |
| [039 AI 寻聘招聘授权失效停机与重新授权](requirements/huang218/039-ai-recruit-recruit-token-failure-task-stop.md)            | 招聘请求鉴权失败时停止 RPA、复用关闭通知并在重新授权后重建会话                                          | 已实现待 Electron 联调 |
| [040 AI 寻聘回复任务蒙层与随机操作间隔](requirements/huang218/040-ai-recruit-reply-overlay-humanized-intervals.md)          | BOSS 后台回复增加渠道蒙层、真实操作随机等待和停止校验                                                   | 已实现待真机复测       |
| [041 AI 寻聘回复任务单职位扫描上限](requirements/huang218/041-ai-recruit-reply-scan-limit.md)                               | 单次任务单个职位最多扫描 100 名未读候选人，前后端校验一致                                               | 已实现待真机联调       |
| [042 AI 寻聘回复任务蒙层二次防护与会话替代恢复](requirements/huang218/042-ai-recruit-reply-zorder-and-session-recovery.md)  | 顶层视图禁止重复置顶；会话替换终止回复任务时记录可恢复租约丢失并兼容旧错误码                            | 已实现待部署真机复测   |
| [043 AI 寻聘回复任务禁用附件按钮识别](requirements/huang218/043-ai-recruit-reply-disabled-attachment-dom.md)                | 同时识别可用和禁用附件 DOM；禁用态继续固定文案和求简历，不误判加载超时                                  | 已实现待真机复测       |
| [044 AI 寻聘自动化蒙层任务级生命周期](requirements/huang218/044-ai-recruit-overlay-task-lifecycle.md)                       | 蒙层只挂载/摘除一次，导航和切页只改 bounds/visible，内容 ready 后才启动 RPA                             | 已实现待全链路复测     |
| [045 AI 寻聘回复任务求简历优先](requirements/huang218/045-ai-recruit-reply-direct-resume-priority.md)                       | 附件不可查看后先探测求简历；可用时跳过固定文案，不可用时才先发文案再求简历                              | 已实现待真机联调       |
| [046 AI 寻聘回复任务逐人增量扫描与分段输入](requirements/huang218/046-ai-recruit-reply-incremental-scan-segmented-input.md) | 每次发现并处理一名未读候选人；固定文案分段输入并在发送前校验                                            | 历史方案               |
| [047 AI 寻聘回复任务全量分类与混合 Humanize 输入](requirements/huang218/047-ai-recruit-reply-full-scan-hybrid-input.md)     | 单职位最多 100 人整批只读分类和全局回访优先，逐人落库处理；ASCII 键盘事件与中文逐字插入混合输入         | 已实现待真机联调       |
| [048 AI 寻聘回复任务查看在线简历](requirements/huang218/048-ai-recruit-reply-online-resume-view.md)                         | 附件不可用时浏览在线简历 4-8 秒并关闭，失败降级后继续求简历优先和固定文案兜底                             | 已实现待真实 BOSS 联调 |
| [049 AI 寻聘回复任务固定文案随机池](requirements/huang218/049-ai-recruit-reply-message-pool.md)                          | 默认固定文案从 20 条话术池随机选择，自定义文案优先，发送动作时抽样                                       | 历史方案               |
| [051 AI 寻聘 BOSS 简历详情离屏恢复](requirements/huang218/051-boss-resume-detail-offscreen-recovery.md)                   | 区分详情布局与截图视口就绪；离屏时把简历和 iframe 滚入视口后继续长图                                     | 已实现待真机复测       |
| [052 BOSS 回复任务在线简历滚动与求简历动作](requirements/huang218/052-boss-reply-online-resume-scroll-and-resume-action.md) | 外层滚动视口命中并验证真实位移；固定文案后等待求简历按钮刷新；停止时保持页面                     | 已实现待真机复测       |
| [053 BOSS 回复任务常用语第一条发送](requirements/huang218/053-boss-reply-common-phrase-send.md)                              | 固定文案改为打开常用语，真实 hover 第一条并点击行内发送；不回退富文本输入框                               | 已实现待真机复测       |
| [054 BOSS 回复任务附件 PDF 滚动截图拼接](requirements/huang218/054-boss-reply-attachment-pdf-scroll-stitch.md)              | 锁定 `.bzl-office-pdf`，按真实 `scrollTop` 增量拼接，稳定抓帧并识别底部                                   | 已实现待真机复测       |
| [055 BOSS 菜单点击导航](requirements/huang218/055-boss-menu-click-navigation.md)                                             | 职位管理、消息和用户中心统一改为复用 BOSS 主签并点击真实菜单，禁止业务 URL 直达                          | 已实现待真机复测       |
| [056 BOSS 权益抽屉左侧遮罩关闭](requirements/huang218/056-boss-rights-drawer-dismiss.md)                                    | 账号权益和职位权益归一化后，点击抽屉左侧安全遮罩关闭并校验两类节点消失                                    | 已实现待真机复测       |
| [057 BOSS 职位分页内联购买权益](requirements/huang218/057-boss-pagination-inline-purchased-privileges.md)                    | 每页职位响应后先检查开放购买职位，首次命中只触发一次权益并继续分页                                      | 已实现待真机复测       |
| [001 AI 寻聘 V2.1 前端/桌面端实施账本](plans/huang218/001-ai-recruit-v2.1-frontend-delivery.md)                             | `IHF-01` 至 `IHF-30` 的状态、实施域和验证证据入口                                                       | 部分实施中             |

V2.1 原始需求包固定在提交 `6c8edf2`，必须通过基线入口读取。原始五份文档继续原位保留，不复制完整正文。

## 旧文档入口

`docs/` 根目录的 26 份旧专题文档统一登记在 [旧文档总索引](legacy-docs.md)。开始非微小改动前，先按任务模块在索引中定位候选文档，再读取原文并与当前代码、配置和接口核对。索引同时标注历史版本、草案、待评审、实测样本和执行物的权威边界。

## 现有专题文档

下表只用于高频主题快查；未覆盖的任务范围以[旧文档总索引](legacy-docs.md)为准。

| 主题                   | 入口                                                                                                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 接口与任务契约         | `05-api-contract.md`、`10-frontend-task-sse-integration(1).md`、`11-task-channel-execute-and-detail.md`                                                                                                                                                   |
| i 人事集成与客户端唤起 | `ihr-integration.md`、`client-launcher-flow.md`                                                                                                                                                                                                           |
| 插件与 Electron 桥接   | `plugin-bridge.md`、`electron-handover-plan.md`                                                                                                                                                                                                           |
| 招聘站点自动化         | `automation-protocol.md`、`12-recommend-boss-cdp-automation.md`                                                                                                                                                                                           |
| 构建、签名、更新与发版 | `build-and-package.md`、`client-signing-guide.md`、`client-auto-update.md`、`macos-release.md`、`windows-release.md`                                                                                                                                      |
| AI 寻聘 V2.1           | `ai-recruit-v2.1-technical-design-legacy-launch.md`、`ai-recruit-v2.1-interface-design-legacy-launch.md`、`ai-recruit-v2.1-table-design-legacy-launch.md`、`ai-recruit-v2.1-backend-ddl-and-rollback.md`、`ai-recruit-v2.1-four-project-delivery-plan.md` |

标题中含有“设计”“计划”或“待补”的专题不自动等于代码已完成。使用前核对当前代码、接口实现和最近提交。

## 维护者与读取规则

- 维护者目录使用团队英文用户名，不使用邮箱、中文名或全名。
- 只写自己的维护者目录；读取任一类别时遍历所有维护者目录，不只读取自己的文件。
- 修改既有共享 `docs/README.md` 或 `docs/ai_log/README.md` 前先核对团队约定。
- 现有专题文档不做自动搬迁或删除。需要迁移时先列出引用影响和兼容方式。

## 事实与冲突

冲突优先级：

1. 当前代码、配置、接口实现和运行结果。
2. 与当前代码一致的接口契约、数据模型和专题文档。
3. 带“最后更新”且日期最新的维护者文档。
4. 日期相同或缺失时，按对应 Git 提交时间最新者。

仍无法裁决时，在自己的需求或 ADR 中登记分歧、证据和待确认结论，不擅自改写其他维护者事实。

`architecture.md`、`adr.md`、`roadmap.md`、`data-model.md` 开头写 `最后更新：YYYY-MM-DD`；缺少日期视为未核对。需求按维护者从 `001` 递增，ADR 编号全仓库唯一，详细日志按维护者和当天从 `001` 递增，禁止覆盖。
