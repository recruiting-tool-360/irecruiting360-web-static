# irecruiting360-web-static

i 快招智能招聘助手的前端与桌面客户端工程。Web SPA 负责招聘搜索、AI 对话与画像、简历任务、反馈结果和客户端唤起；Electron 客户端负责桌面壳层、招聘站点标签、登录态桥接、自动化和客户端更新。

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

排查搜索简历重复截图时，导出覆盖任务时段的运行日志，按 `taskId`、`taskChannelId` 筛选。按 `collectionBatchNo` 和 `candidateIndex` 查看同一轮中的同一项，`detailAttempt` 增加表示重开详情。`FIRST_PROBE` 和正式首片可能都在顶部。查看 `screenshot.scroll` 的输入和位移，再看 `screenshot.capture` 最终结果及 `candidate.collection` 是否重试。完整滚动字段需要同步升级 Web 和桌面端。

在「设置功能 → BOSS 权益采集」完成采集后，从「本地运行日志」选择包含本次采集的时间范围并点击「导出日志」。支持 runtimeLog.supportsJobBatch 的客户端一次保存「i快招运行日志-完整-采集编号.jsonl」，包含桌面日志、权益解析结果和最近一批开放职位原始行。文件含未脱敏字段和完整权益链接，仅向授权人员分享。没有对应批次时只导出普通日志。2.1.0 等旧版客户端仅导出普通日志。重新采集、重载页面、退出登录或切换会话后旧批次失效。

新版客户端默认在本机应用日志目录的 `runtime` 子目录保存脱敏 JSONL。打开「设置功能 → 本地运行日志」，按本机时间范围导出。空闲时的登录态变化、权益采集及异常可按时间查询。每个分片最多 5 MiB，本地保留约 7 天，总量上限 100 MiB。

系统锁屏、解锁、休眠、唤醒会写入本地运行日志（system.power）。锁屏期间任务可继续；休眠中止当前自动化和回复预约。唤醒先确认旧会话关闭，重新建立会话并确认心跳后恢复调度。断网时等待重试。
