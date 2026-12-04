# 2026-11-28 BOSS“剩余权益”首次失败自动重试

## 背景

严格点击保护上线后，真机复测返回：

```text
ELEMENT_CHANGED_BEFORE_RELEASE
target moved from (1207.484375,388) to (1173.7061157226562,413.8150787353516)
```

该次 `mouseReleased` 已在安全坐标释放，BOSS 仍停留在职位列表，没有再次穿透到下方职位。用户希望首次点击异常后自动重新进入职位列表、重新找到同一职位并再次点击“剩余权益”，而不是直接结束购买权益采集。

## 依据

- `AGENTS.md`：BOSS 自动化改动必须处理失败、超时、取消和清理路径；验证以代码、测试和真实运行为准。
- `docs/README.md`、`docs/legacy-docs.md`：BOSS 自动化与权益识别需阅读自动化协议、CDP 专题和权益字段文档。
- `docs/architecture/huang218/architecture.md`：购买权益复用 BOSS 主签，点击只允许 `.more-operate` 和精确“剩余权益”，严格命中失败必须失败关闭。
- `docs/adr/huang218/adr.md` ADR-012：敏感点击在按下和释放前双命中校验，不能向已变化节点发送正常 `mouseUp`。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md`：购买权益入口、路由守卫、页面恢复和分步日志契约。
- `docs/automation-protocol.md`、`docs/12-recommend-boss-cdp-automation.md`：CDP 输入使用 `isTrusted=true`，业务重试需有明确边界，不能用不可信 DOM click 绕过。
- `docs/boss-job-rights-classification.md`、`docs/boss-privilege-api-fields.md`：`/paid/detail` 一次返回全部购买职位权益，同一入口重复触发没有采集收益。

## 实现

- `bossSnapshotCollector.js` 将购买职位权益尝试拆为 `collectPurchasedJobPrivilegesAttempt()`，外层 `collectPurchasedJobPrivileges()` 最多执行两次。
- 第一次失败后记录 `purchased.collect_attempt`，可重试时等待 350ms，再通过 `ensureBossJobListPage()` 重新导航 `/web/chat/job/list` 并等待职位列表接口。
- 第二次重新调用 `markBossJobActionTarget()`，重新定位职位、`.more-operate`、菜单和“剩余权益”；不复用第一次任何 selector 或 DOM 标记。
- 可重试集合限定为点击完成前的 UI、菜单、严格命中、点击桥和职位列表路由错误，包括 `ELEMENT_NOT_STABLE`、`ELEMENT_CHANGED_BEFORE_RELEASE`、`ELEMENT_HIT_TEST_UNAVAILABLE`、`ELEMENT_OCCLUDED`、目标缺失、hover/click 失败和 `PURCHASED_PRIVILEGES_ROUTE_CHANGED`。
- `API_TIMEOUT` 不重试：进入接口等待说明点击可能已成功，再次点击可能重复触发 `/paid/detail`。`API_BODY_EMPTY`、`API_HTTP_ERROR`、归一化错误、目标文本非法和取消同样不重试。
- 新增 `shouldRetryBossPurchasedJobPrivileges()` 纯函数，统一大小写和连字符错误码，并在 `bossJobActionTarget.test.js` 覆盖安全重试与拒绝重试分类。

## 决策

新增 ADR-013：只重试点击完成前的可恢复失败，整阶段最多两次，重试必须重新进入职位列表并重新定位。接口等待和解析失败保持原错误，不把“点击可能已成功”的不确定状态转换成第二次请求。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossJobActionTarget.test.js`：23/23 通过。
- `node --test src/util/*.test.js`：163/163 通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- Electron `npm run typecheck`：通过。
- `git diff --check`：通过。
- 按用户此前要求未执行 build。

## 边界与未验证

- 单测覆盖重试分类和现有 DOM 定位，不覆盖真实 BOSS 菜单重绘后的第二次成功。
- 需要在完整重启 Electron 后验证：首轮 `ELEMENT_CHANGED_BEFORE_RELEASE` 后出现 `purchased.retry_reenter_job_list`，第二轮重新打开菜单并成功等待 `paid/detail`。
- 如果第二轮仍无法稳定命中，应保留第二次稳定错误并按现有失败收尾恢复职位列表，不能继续增加无上限重试。
