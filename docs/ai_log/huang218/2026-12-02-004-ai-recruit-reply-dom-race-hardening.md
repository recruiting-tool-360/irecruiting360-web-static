# 2026-12-02 AI 编码日志：AI 寻聘回复任务 DOM 竞态加固

## 任务

在 037 已修复候选人列表异步挂载后，继续处理回复任务进入单个候选人后的 DOM 竞态，避免职位切换、会话残留、附件延迟、输入区重绘、工具栏动画和附件预览关闭造成误判。

## 依据

- 用户追问“回复任务后续的 DOM 竞态问题都兼容了吗”，代码核对确认此前只覆盖了未读筛选激活后的候选人列表重挂载。
- `bossReplyScanner` 仍存在职位下拉固定 `250/450/600ms`、附件控件单次查询、回复输入/发送单次点击、工具栏确认固定 `180/250ms`、预览关闭单次查询和扫描根节点无替换检测。
- `028-ai-recruit-reply-follow-up.md` 要求消息页和列表未就绪必须失败关闭，附件优先和身份校验不能替代后续 DOM 就绪。
- `docs/automation-protocol.md` 和 `docs/12-recommend-boss-cdp-automation.md` 的自动化边界要求真实页面探测留在前端自动化，BOSS 页签保持后台真实渲染，不依赖动态属性或抢占 active 页签。

## 改动

- `src/util/aiRecruitReplyTask.js` 新增通用 `pollBossReplyDomState`，统一收敛读取异常、尝试次数、间隔和最后状态。
- 新增会话选中医、附件控件和可点击元素状态判断，并在 `aiRecruitReplyTask.test.js` 增加 3 个定向测试，总定向用例从 20 增至 23。
- `bossReplyScanner` 的未读筛选首次出现和点击重定位、职位下拉打开和选项、职位选中确认均改为条件轮询。
- BOSS 暴露选中卡片 `data-id` 时，会话等待必须命中目标候选人；没有选中标记时继续使用 `geek/info` 身份接口兜底。
- 附件控件等待真实按钮渲染，超时返回 `BOSS_REPLY_ATTACHMENT_STATE_NOT_READY`，不再返回 `MISSING` 后误发送前置动作。
- 固定回复输入框和发送按钮、工具栏动作和确认气泡、确认后收敛状态均等待可见可用后再操作，元素重绘时重新定位一次。
- 附件预览打开前允许重新定位可用附件按钮；关闭时等待关闭按钮出现、点击重试和弹窗消失。
- 扫描脚本记录虚拟列表根节点身份，根节点替换时丢弃当前结果并重新激活未读、等待列表就绪后整轮重扫，最多 3 次。
- 新增需求 038 和 ADR-031，并同步 README、架构、路线图、变更日志和 AI 日志索引。

## 验证

```text
node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js
```

- 23 个定向用例通过。

```text
node --check src/util/aiRecruitReplyTask.js
node --check src/util/automation/bossReplyScanner.js
npx eslint src/util/aiRecruitReplyTask.js src/util/aiRecruitReplyTask.test.js src/util/automation/bossReplyScanner.js
node --test --test-concurrency=1 src/util/*.test.js
npm run lint -- --no-fix
npm run build
cd electron && npm run typecheck
```

- 语法检查和目标 ESLint 通过。
- 全量 Node 测试 249 个用例通过，0 fail。
- 根 lint 通过，0 error，保留仓库既有 warning。
- Web SPA 构建成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- Electron typecheck 通过。
- 全仓 `git diff --check` 通过。

## 遗留

- 尚未在真实 BOSS 弱网页面复测职位下拉重绘、旧会话残留、附件按钮延迟、工具栏气泡动画、预览关闭动画和扫描根节点替换。
- 本次不修改接口、数据库结构或 Electron 主进程能力。
