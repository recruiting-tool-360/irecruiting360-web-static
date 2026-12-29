# irecruiting360-web-static

[回复任务点击复核](docs/requirements/huang218/103-reply-click-recheck.md) 需配套更新 Electron 与 Web。先更新客户端，再发布 Web。原 `clickOnTab` 可选传入 `replyGuard`，旧客户端忽略该字段，无法在鼠标按下、释放前复核动作与会话，也可能打印原生选择器。

[简历取帧耗时诊断](docs/requirements/huang218/093-frame-timing.md) 在原 screenshot.frame 中记录 IPC、解码、裁剪和导出耗时。Electron captureTab 成功响应增加可选 mainBase64Ms，需配套更新桌面端及 Web 才能导出全部新增字段。

[任务后台执行保护](docs/requirements/huang218/092-task-power-guard.md) 需要配套发布 Web 和 Electron。主页通过可选的 `appLifecycle.syncTaskActive(boolean)` 同步任务运行状态。旧壳跳过电源保护，心跳协议不变。

[搜索简历后台重绘与拖动保护](docs/requirements/huang218/090-resume-frame-input.md) 需要配套发布 Web 与 Electron。旧客户端沿用分步输入，无法主动重绘或在主进程取消拖动。

[多轮权重确认与主动展示画像](docs/requirements/huang218/083-chat-profile.md) 聊天接口新增 `showProfileCard` 和 `profileDraft`，允许用户直接查看职位画像。前后端配套发布，无数据库迁移。

[职位画像相同内容不升版](docs/requirements/huang218/081-profile-equality.md) JobProfileCard 按维度、有效分值、展示内容和选项比较。ChatCard 在保存或搜索时识别与同一正式版本相同的草稿，跳过招聘发布。手动改回正式值时同步会话。

[待确认方案版本校验与自动搜索](docs/requirements/huang218/080-weight-version.md) 自动搜索只使用招聘当前生效画像。会话打开、手动刷新、补分和搜索时核验待确认方案，过期后显示新版并提示。

[搜索前确认是否放弃权重修改](docs/requirements/huang218/079-weight-search-choice.md) 待确认时可继续调整权重或放弃本次修改并按招聘正式画像搜索。重搜及增量搜索沿用原任务类型。

[职位画像权重确认](docs/requirements/huang218/078-profile-weight-confirmation.md) 卡片切换规则时保留其他维度的分值，新权重项留空。实时提示欠缺或超出的分值，未填、非正整数或合计不等于 90 分时禁止保存和发起搜索。

[职位画像版本校验](docs/requirements/huang218/077-profile-version-guard.md)

当前画像卡打开时展示招聘最新正式画像，较早的卡片按历史消息展示。刷新、编辑和发起搜索前只读查询。保存与草稿发布使用原始版本，冲突后保留编辑或确认加载最新，停止本次操作。切换会话后丢弃旧请求结果。

先部署招聘后端 i 快招代理，再协调发布 i 快招后端和 Web。i 快招调用代理 save-checked，代理沿用平台原 /profile/save 接口，无需发布画像平台。旧请求缺少基线时拒绝保存。

i 快招智能招聘助手的前端与桌面客户端工程。Web SPA 负责招聘搜索、AI 对话与画像、简历任务、反馈结果和客户端唤起；Electron 客户端负责桌面壳层、招聘站点标签、登录态桥接、自动化和客户端更新。

[职位画像规则与搜索保存](docs/requirements/huang218/076-profile-rules.md) 支持六类标签规则。已有画像未编辑时跳过保存，聊天新画像依据 `profileChanged` 首次发布。

## 职位快照版本

`POST /ai-recruit/client/channel-state` 的完整列表由 i快招后端按渠道账号签发 `jobSnapshotVersion` 和每个职位的 `channelJobSnapshotId`。Web 只提交会话内的 `channelStateVersion` 与原始采集信息。旧客户端传入的两个快照字段会被忽略。先升级所有后端节点，再发布 Web。

## 技术栈

- Web：Quasar 2、Vue 3、Vuex 4、Vue Router 4、Axios、SSE、Vite、Tailwind CSS。
- Desktop：Electron 38、React 19、TypeScript、electron-vite、electron-builder、playwright-core。

详细模块边界见 [架构说明](docs/architecture/huang218/architecture.md)。

## 启动

建议使用 Node.js 20、npm 或 Yarn Classic 1.22。

Web 开发：

```bash
npm install
npm run dev
```

默认开发服务器端口为 `8080`，环境变量和 API 代理配置见 `quasar.config.js` 与本地 `.env.*` 文件。

Electron 开发：

```bash
cd electron
npm install
npm run dev
```

若需要让 Electron 壳层加载本地 Web SPA：

```bash
DEV_TARGET_URL=http://localhost:8080/ npm run dev
```

## 验证

Web：

```bash
npm run lint
node --test src/util/*.test.js
npm run build
```

Electron：

```bash
cd electron
npm run typecheck
npm run lint
npm run build
```

`npm run test` 当前仍是占位脚本，不代表已有测试通过。页面、接口、SSE、招聘站点自动化、安装器、签名、公证和自动更新还需要各自对应的运行环境验证。

## 文档

- 协作规则：[AGENTS.md](AGENTS.md)
- 文档目录与冲突规则：[docs/README.md](docs/README.md)
- 旧专题文档索引与阅读路由：[docs/legacy-docs.md](docs/legacy-docs.md)
- 客户端与 i 人事融合：[docs/ihr-integration.md](docs/ihr-integration.md)
- 客户端唤起流程：[docs/client-launcher-flow.md](docs/client-launcher-flow.md)
- 插件与 Electron 桥接：[docs/plugin-bridge.md](docs/plugin-bridge.md)
- 招聘站自动化协议：[docs/automation-protocol.md](docs/automation-protocol.md)
- 构建、签名与发版：[docs/build-and-package.md](docs/build-and-package.md)

### BOSS 代理职位与查看权益

更新 Web 后重新采集。开放代理职位在两个代理标记均为 1、没有权益链接且本批沟通额度有效时按账号池处理，日志原因是 `PROXY_JOB_ACCOUNT_POOL_FALLBACK`。查看上限需要 BOSS 明示「不限」，可在 `accountPrivileges.view` 记录中核对。招聘助手展示新标签和不限上限需要同时更新招聘聚合接口及前端。

### 桌面运行日志

搜索查看 `screenshot.scroll`，回复在线简历查看 `candidate.online_resume.scroll`。按任务、渠道和候选人序号筛选，结合 `scrollIndex` 关联同一轮输入。搜索的 DISPATCHED 只表示输入已发出，实际位移看结果的 `actualDelta`。回复的 PLAN 记录目标停留毫秒数和计划轮数，同一轮不同 `inputMode` 表示发生回退。普通及完整日志均支持，需配套新版 Web 和桌面端。

排查搜索简历重复截图时，导出覆盖任务时段的运行日志，按 `taskId`、`taskChannelId` 筛选。按 `collectionBatchNo` 和 `candidateIndex` 查看同一轮中的同一项，`detailAttempt` 增加表示重开详情。`FIRST_PROBE` 和正式首片可能都在顶部。查看 `screenshot.scroll` 的输入和位移，再看 `screenshot.capture` 最终结果及 `candidate.collection` 是否重试。完整滚动字段需要同步升级 Web 和桌面端。

在「设置功能 → BOSS 权益采集」采集后，从「本地运行日志」选择覆盖采集完成时间的范围，点击「导出日志」。新版 Web 和支持 runtimeLog.supportsJobListResponses 的 Electron 配合，收到列表 JSON 后可保存「i快招运行日志-完整-采集编号.jsonl」。即使开放职位数为零也可查看 jobs.response 的 bodyJson。jobs.raw 仅列出归一化开放明细。完整响应可能含未脱敏职位和权益链接，仅向授权人员分享。原始数据不进普通运行日志，重采、页面重载、退出或切换会话后失效。仅支持 supportsJobBatch 的旧版按原协议导出兼容明细，更早版本只导出普通日志。

新版客户端默认在本机应用日志目录的 `runtime` 子目录保存脱敏 JSONL。打开「设置功能 → 本地运行日志」，按本机时间范围导出。空闲时的登录态变化、权益采集及异常可按时间查询。每个分片最多 5 MiB，本地保留约 7 天，总量上限 100 MiB。

系统锁屏、解锁、休眠、唤醒会写入本地运行日志（system.power）。锁屏期间任务可继续；休眠中止当前自动化和回复预约。唤醒先确认旧会话关闭，重新建立会话并确认心跳后恢复调度。断网时等待重试。
