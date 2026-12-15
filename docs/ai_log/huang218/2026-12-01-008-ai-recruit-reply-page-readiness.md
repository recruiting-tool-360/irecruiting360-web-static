# AI 寻聘回复任务消息页就绪与后台页签保护

最后更新：2026-12-01

## 背景

回复任务触发后曾出现仍停留在 BOSS 推荐牛人页、未读筛选不存在时扫描返回空数组，最终任务以 `COMPLETED` 结束的问题。根因是消息页判断只检查聊天 DOM，且空扫描没有区分“页面未就绪”和“确实没有未读”。同时需要确认回复任务与搜索任务一致，打开 BOSS 主签时不抢占当前页签。

## 目标

- BOSS 页签实际 URL 和页面 URL 都进入 `/web/chat/index` 后才判断消息页就绪。
- “未读”筛选或 `.user-list` 不存在时失败关闭，禁止返回空数组完成。
- 不再自动激活 BOSS 页签，active 继续停留在 i快招。

## 实现

- 在 `aiRecruitReplyTask.js` 新增 BOSS 回复消息页 URL 判断和综合就绪判断，统一要求真实页签 URL、页面 URL、页签 loading 和聊天壳层同时满足条件。
- `bossReplyScanner.readTabState()` 保留原始页签 URL 仅供就绪判断，日志仍通过 `sanitizeLogUrl()` 只输出脱敏 URL；消息页等待每 500ms 轮询一次真实页签状态。
- 未读筛选不存在或点击后仍未 active 时抛出 `BOSS_REPLY_CHAT_PAGE_NOT_READY`；扫描结果要求 `hasUserList=true`，否则同样失败。
- 扫描完成后再次校验页签 URL、页面 URL、聊天 DOM、未读筛选和 `.user-list`，全部通过后空候选才正常返回。
- `BOSS_REPLY_CHAT_PAGE_NOT_READY` 加入致命回复错误码，候选重扫阶段遇到该错误时停止当前回复职位而不是跳过候选人。
- 回复任务继续调用 `openOrActivate({ background: true })`，与 `openBossRecommend()` 一致；回复执行文件不包含 `tabs.activate` 调用，BOSS 主签真实渲染但不切换 active。

## 验证

- `node --check src/util/automation/bossReplyScanner.js`
- `node --check src/util/aiRecruitReplyTask.js`
- `node --test src/util/aiRecruitReplyTask.test.js`：16 个用例通过。
- `node --test src/util/*.test.js`：235 个用例通过，0 fail。
- 目标文件 ESLint 通过。
- 根目录 `npm run lint -- --no-fix`：0 error，保留既有 warning。
- `npm run build`：Web SPA 构建成功。
- `cd electron && npm run typecheck`：Node/Web typecheck 通过。
- `git diff --check` 通过。

## 未验证

- 尚未重启桌面端在真实 BOSS 页面复测推荐页停留、聊天页慢导航、未读筛选缺失、`.user-list` 缺失和 active 保持 i快招等场景。

## 影响

- 不新增表、字段、索引或数据库迁移。
- 不改变扫描请求、候选人动作、附件评分、权益弹窗和最终 `finish` 协议。
