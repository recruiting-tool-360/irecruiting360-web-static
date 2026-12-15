# AI 寻聘回复任务逐步诊断日志

最后更新：2026-12-01

## 背景

`taskId=1782` 手动触发回复任务后，桌面端仍停留在推荐牛人页，最终扫描结果为 0 并正常 `finish COMPLETED`。现有日志只在具体动作失败时输出，无法判断消息页是否提交导航、当前实际 URL、未读筛选是否生效，以及扫描时是否存在候选人 DOM。

## 目标

- 为回复任务补充统一、可检索的 `[任务流程] [AI寻聘回复任务] step + phase` 日志，复用现有 Console `任务流程` 过滤入口。
- 日志覆盖任务受理、消息页导航、职位切换、未读扫描、候选人处理、接口回传和最终结束。
- 空扫描必须输出足以区分“确实没有未读”和“页面未就绪”的诊断字段。

## 实现

- `bossReplyScanner` 通过 `window.api.tabs.list()` 读取实际页签 URL、loading 和 active 状态，并与页面内 `location.href` 分开记录。
- 消息页等待每 5 次输出一次 `chat.ready WAIT`，记录页面 URL、聊天壳层、登录页和页签状态；超时输出 `TIMEOUT`。
- 职位切换记录目标职位、当前职位、目标职位 value、切换结果和实际页签 URL。
- 未读筛选记录开始、缺失、点击、已激活、结果和 URL；候选人扫描结果新增候选人数、DOM 卡片数、可见卡片数、`.user-list` 是否存在、未读筛选状态和页面 URL。
- 扫描为 0 时输出 `unread.scan EMPTY` warning；非空时输出 `SUCCESS`。
- `aiRecruitReplyTaskRunner` 记录任务受理与忽略原因、扫描上报请求/成功/失败、候选人开始/结束、候选人选择、动作发起/结果、附件检查、截图、上传、评分、导入、`finish` 请求/响应和最终状态。
- 任务、页签、外部职位、会话和候选人相关标识继续使用脱敏值；URL 查询串不进入日志。

## 验证

- `node --check src/util/automation/bossReplyScanner.js`
- `node --check src/util/automation/aiRecruitReplyTaskRunner.js`
- `npx eslint src/util/automation/bossReplyScanner.js src/util/automation/aiRecruitReplyTaskRunner.js`
- `node --test src/util/*.test.js`：234 个用例通过。
- 根目录 `npm run lint -- --no-fix`：0 error，保留仓库既有 `no-console` warning。
- `npm run build`：Web SPA 构建成功，保留仓库既有 CSS、大 chunk 和 browserslist warning。
- `git diff --check` 通过。

## 未验证

- 尚未在真实 BOSS 页面重新触发回复任务，需要重启桌面端确认新增日志能指出推荐牛人页停留时是导航未提交、页面被重定向还是 DOM 选择器未命中。

## 影响

- 不修改回复任务执行分支、停止、重试、回传或 `finish` 状态规则。
- 扫描脚本返回值新增只读诊断字段，不进入后端请求。
- 不新增表、字段、索引或数据库迁移。
