# 2026-12-02 AI 编码日志：AI 寻聘回复任务候选人列表异步就绪

## 任务

修复回复任务在 BOSS 已经展示消息页、职位和“未读”候选人列表后，仍因 `.user-list` 不存在而以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败的问题。

## 依据

- 用户提供任务 1784 / 任务渠道 2355 的 `finish`：`扫描前未找到 BOSS 候选人列表容器 .user-list`。
- 同一时刻页面已经展示职位、未读筛选和候选人列表，说明请求失败并非登录或路由未进入 `/web/chat/index`。
- 当前代码在点击“未读”后固定等待 300ms，然后只检查一次列表容器；BOSS 页面会先卸载再重挂载列表，存在明确竞态。
- 旧专题要求 `docs/automation-protocol.md`、`docs/12-recommend-boss-cdp-automation.md` 和 `docs/boss标签管理.md`：业务页面探测留在前端自动化，BOSS 主签保持后台真实渲染，不自动抢占 active 页签。
- `028-ai-recruit-reply-follow-up.md` 和 `008-ai-recruit-reply-page-readiness.md` 已规定页面未就绪不得冒充空扫描，本次在该失败关闭边界内补异步等待。

## 改动

- `src/util/aiRecruitReplyTask.js` 新增候选人列表综合就绪判断，要求页签 URL、页面 URL、loading、聊天壳层、列表容器和未读状态同时满足。
- `src/util/automation/bossReplyScanner.js` 点击“未读”后等待筛选重新进入 active，再每 250ms 轮询候选人列表，最多 40 次；超时保留最后诊断并以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 失败。
- 列表选择器统一支持 `.user-container .user-list` 和 `.user-list`，候选卡片从实际列表根节点查找；不使用动态 `d-c` 属性。
- 扫描结果仍区分“列表已挂载但卡片为 0”和“列表容器不存在”，前者允许真实无未读，后者等待超时后失败关闭。
- 新增 `unread.candidate_list` 的 `WAIT/READY/TIMEOUT` 日志，携带尝试次数、耗时、脱敏 URL、页签 loading、聊天壳层、列表容器和未读状态。
- 更新需求 028、新增需求 037，并同步 README、架构、路线图、变更日志和旧客户端使用说明。

## 验证

```text
node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js
```

- 20 个定向用例通过。

```text
node --test --test-concurrency=1 src/util/*.test.js
```

- 246 个全量用例通过，0 fail、0 cancelled、0 skipped。

- 目标文件 ESLint 通过。
- 根目录 `npm run lint -- --no-fix` 通过，0 error，保留仓库既有 warning。
- `npm run build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `cd electron && npm run typecheck` 通过。
- `git diff --check` 通过。

## 遗留

- 尚未重启或部署桌面端，真实 BOSS 消息页的列表重挂载、弱网和空列表场景仍需复测。
- 本次不修改接口、数据库结构或 Electron 主进程能力。
