# 2026-11-27 AI 编码日志：BOSS 购买职位权益点击安全

## 任务

根据用户提供的客户端日志和截图，修复 BOSS 权益采集在 `purchasedJobPrivileges` 阶段超时后，BOSS tab 内容跳转到职位详情页的问题。目标是让采集优先失败关闭，不能通过错误点击“尝试成功”，并在失败后恢复到职位列表。

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`：确认 Web SPA 与 Electron 边界、文档同步要求和 BOSS 自动化旧文档入口。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`：确认购买职位权益只由一个开放 `PURCHASED` 职位触发一次 `/wapi/zpblock/privilege/paid/detail`，且所有操作只作用于 BOSS `tabId`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`：确认 BOSS 单例主签、iframe + shadow DOM 分页、采集蒙层和失败快照边界。
- 用户截图日志：`accountPrivileges=SUCCESS`，`purchasedJobPrivileges=FAILED`，错误为 `no response matched "/wapi/zpblock/privilege/paid/detail" within 15000ms`；随后 BOSS tab 内容进入职位详情。
- `src/util/automation/bossSnapshotCollector.js`、`src/util/bossJobActionTarget.test.js`、`electron/src/main/cdpInputDispatcher.ts`：核对实际点击链路和 CDP 坐标分发逻辑。

## 根因

1. `buildFindBossJobOperationTriggerScript` 将 `.job-operate-wrapper`、`.operate-popover` 作为 `.more-operate` 的回退。它们可能是职位卡片容器或弹层，不一定具备“更多”按钮行为，点击中心可能落到职位区域。
2. `buildFindJobActionNearTitleScript` 在找不到“剩余权益”时会回退匹配“更多”。这样会把菜单触发器当成权益入口再次点击，不能产生 `paid/detail` 请求，还可能改变页面路由。
3. `collectPurchasedJobPrivileges` 在第一次点击“剩余权益”后，再次通过全文文本定位并点击“剩余权益”。页面重渲染、弹层关闭或坐标变化时，第二次点击没有安全意义，反而可能落错目标。
4. `cdpInputDispatcher.ts` 只校验元素可见性，没有校验点击坐标最终命中的 DOM 节点；透明层、弹层或卡片覆盖目标时仍会发送 CDP 点击。
5. 分阶段失败后原实现只关闭蒙层，没有强制复位 BOSS 主签；如果导航发生在 iframe 内，顶层 tab URL 可能仍显示职位列表，但内容已进入详情。

## 改动

- `src/util/automation/bossSnapshotCollector.js`
  - `.more-operate` 成为唯一操作触发器，删除 `.job-operate-wrapper` 和 `.operate-popover` 回退。
  - “剩余权益”成为唯一操作入口，删除“更多”回退；采集前校验返回动作文本必须精确为“剩余权益”。
  - 删除首次点击后的全文“剩余权益”二次点击路径。
  - 新增 `isBossJobListUrl` 和 `restoreBossJobListPage`；采集 `PARTIAL/FAILED/canceled` 时强制重新加载 `/web/chat/job/list`，成功时仅在主签偏离列表时恢复。
- `electron/src/main/cdpInputDispatcher.ts`
  - `findElement` 使用 `elementFromPoint` 返回命中节点诊断，包括目标、后代、祖先、shadow host、空节点或其它节点。
  - `dispatchClick` 对 `ancestor/other/none` 返回 `ELEMENT_OCCLUDED`，不发送鼠标事件；日志记录 `hitTest`、命中标签、class 和文本摘要。
- `src/util/bossJobActionTarget.test.js`
  - 增加职位操作容器不可作为触发器、只有“更多”不能被当成权益入口、BOSS 列表 URL 判断三个定向用例。
- 同步更新需求、架构、ADR-004、变更日志、路线图和 AI 摘要索引。

## 验证

- `node --test src/util/bossJobActionTarget.test.js`：14/14 通过。
- `node --test src/util/*.test.js`：141/141 通过。
- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- 根目录 `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- Web `npm run build`：Build succeeded；存在仓库既有 CSS/chunk 警告。
- Electron `npm run build`：main、preload 和 renderer 构建通过。
- `git diff --check`：通过。
- 构建成功不代表真实 BOSS 页面、登录态和客户端重启后的点击行为已通过，仍需重新采集验证。

## 遗留

- 尚未在真实 BOSS 页面确认 `.more-operate` 和“剩余权益”的当前 DOM 在所有账号、职位和 iframe 状态下保持一致。
- 需要重启 Electron 以加载 `cdpInputDispatcher.ts` 主进程改动，再手动采集确认：失败时停在职位列表、不进入详情，成功时只触发一次 `/paid/detail`。
- 真实高抖页面中如果 BOSS 自身路由或风控导致页面跳转，列表恢复只能消除采集器造成的错误落点，不能替代对 BOSS 页面结构的持续回归。
