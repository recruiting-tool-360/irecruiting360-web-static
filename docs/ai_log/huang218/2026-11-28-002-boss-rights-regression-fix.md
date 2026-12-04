# 2026-11-28 AI 编码日志：BOSS 权益采集回归修复

## 任务

用户提供桌面端控制台截图：账号权益阶段报 `ACCOUNT_PRIVILEGES_PAGE_NOT_READY`，实际 BOSS tab 已从用户中心返回 `/web/chat/job/list`；随后单职位权益阶段定位到 `产品经理` 的 `.more-operate`，但点击前报 `ELEMENT_OCCLUDED hitTest=none`，用户没有看到“剩余权益”。目标是修复上一轮点击安全收紧造成的误失败，同时保留发布职位误点击防护。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`：确认 Web/Electron 边界、文档同步要求和 BOSS 自动化专题入口。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`、`docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`：确认账号权益、购买职位权益、BOSS 单例主签、失败关闭和快照状态边界。
- `docs/boss-job-rights-classification.md`、`docs/boss-privilege-api-fields.md`、`docs/boss地址资料.md`、`docs/12-recommend-boss-cdp-automation.md`、`docs/automation-protocol.md`：确认账号级与职位级权益分层、接口字段、职位列表 iframe 和 CDP 输入安全约束。
- 用户截图日志：`stage=accountPrivileges failed`、错误 `ACCOUNT_PRIVILEGES_PAGE_NOT_READY`、URL `https://www.zhipin.com/web/chat/job/list`；`click action trigger job=产品经理 class=more-operate x=1204 y=280` 后出现 `ELEMENT_OCCLUDED hitTest=none`。
- `src/util/automation/bossSnapshotCollector.js`、`src/util/bossJobActionTarget.test.js`、`electron/src/main/cdpInputDispatcher.ts`：核对当前导航白名单、入口脚本、iframe 坐标链和点击命中判断。

## 根因

1. 职位阶段结束后 BOSS tab 正常停留在 `/web/chat/job/list`，账号权益阶段却错误要求点击前已经在 `/web/chat/user-center`，流程在点击前直接失败。
2. `header_nav_rights` 是合法导航链接，正常目标就是用户中心；上一轮的通用“拒绝跨路径导航”规则把该入口也过滤掉了。
3. iframe 命中链从顶层页面检查时，没有把“命中当前 iframe 宿主”视为中间层成功，反而把 iframe 元素当作异常节点。
4. 后台 BOSS 页签的 `elementFromPoint` 可能返回空，上一轮把 `none` 当成确定遮挡，导致精确找到的 `.more-operate` 没有发出点击，因此后续“剩余权益”没有机会出现。

## 改动

- `src/util/automation/bossSnapshotCollector.js`
  - 账号权益阶段允许从 `/web/chat/job/list` 或 `/web/chat/user-center` 开始，不再要求点击前已经进入用户中心。
  - 账号权益稳定入口仍限定 `#header [ka="header_nav_rights"]`；导航检测显式允许 `/web/chat/user-center`，发布职位等其它路径继续拒绝。
  - 等待 `/my/detail` 期间只接受职位列表或用户中心，路由异常时仍以 `ACCOUNT_PRIVILEGES_ROUTE_CHANGED` 失败关闭。
  - 新增 `isBossChatPathIn`，用于多路由白名单判断。
  - 修复生成脚本中的路径正则转义，避免模板字符串把 `\\/+$` 变成无效正则。
- `electron/src/main/cdpInputDispatcher.ts`
  - 重写 iframe 坐标链构建：顶层坐标命中对应 iframe 宿主后，再进入内层页面校验最终目标。
  - `ELEMENT_OCCLUDED` 只用于确认命中祖先或其它节点；`hitTest=none` 记录 frame depth 后继续使用精确标记的 selector。
  - 日志继续输出 `hitTest/hitTag/hitClass/hitText`，新增命中 frame 位置诊断。
- `src/util/bossJobActionTarget.test.js`
  - 账号权益测试改为合法用户中心链接，并验证允许导航后能找到稳定入口。
  - 增加职位列表、用户中心、发布职位三组路由白名单断言。
- 同步更新需求、架构、ADR-004、路线图、变更日志和 AI 摘要索引。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：18/18 通过。
- `node --test src/util/*.test.js`：145/145 通过。
- 根目录 `npm run lint`：通过，0 error；仓库既有 `no-console` warning 仍存在。
- Electron `npm run typecheck`：通过。
- Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- 根目录 `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- Web `npm run build`：Build succeeded，存在仓库既有 CSS/chunk 警告。
- Electron `npm run build`：main、preload 和 renderer 构建通过。
- `git diff --check`：通过。

## 遗留

- 本次修改了 Electron 主进程，必须完整退出并重启客户端，不能只刷新 Web SPA。
- 真实 BOSS 账号需复测：账号权益点击后允许进入用户中心并成功等待 `/my/detail`；单职位权益应能看到“剩余权益”，只触发一次 `/paid/detail`，且不进入发布职位页。
- 如果仍失败，需要保留阶段错误码、实际 tab URL、iframe src 和 `found ... hitTest=... frame=.../...` 日志，以区分 BOSS 自身路由、后台页签合成状态和页面重绘。
