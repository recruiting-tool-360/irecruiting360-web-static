# 2026-11-27-004 BOSS 账号切换后的职位关联重选交互

## 需求

用户确认按推荐方案处理：招聘职位原关联 BOSS A 的职位后切换到 BOSS B，编辑时展示原关联职位名称和账号切换提示，只允许从当前 BOSS 账号职位中重新选择，不自动猜测。

## 代码核对

- `AIProfileActionPanel.vue` 和 `RetryConfigCard.vue` 会把旧绑定 ID 注入下拉，形成裸 ID。
- `deriveManualSearchState()` 只返回通用 `BINDING_INACTIVE`，无法区分账号和公司切换。
- i 快招 `manual-search-context` 在账号或公司不一致时直接抛出 `JOB_NOT_EXECUTABLE`，前端无法取得原职位名称和当前会话账号。
- 保存关联接口要求 `externalUserId`，原前端未提交，已改为从当前 BOSS 上下文读取。

## 实现

- 手搜状态增加具体绑定状态、原关联职位名称、`currentAccount` 和重新选择标记。
- 两个职位选择组件移除旧 ID 伪选项，失效提示组合展示“原关联职位”和重新选择原因。
- 保存改绑统一提交 `currentAccount.channelAccountId/externalUserId/externalCompanyId`，并携带原绑定 `bindingVersion` 让招聘按 `CHANGE` 和乐观锁处理；成功后重读 `manual-search-context`，失败时恢复原选中项。
- 下拉选项增加当前账号快照校验；`BossData.account` 与 `currentAccount` 的 BOSS 用户或公司不一致时暂不展示职位。
- 失效状态下不把旧绑定当作已选职位，搜索按钮保持不可用。

## 验证

- `node --test src/util/aiRecruitManualSearch.test.js`：6/6 通过。
- `node --test src/util/*.test.js`：134/134 通过。
- `npm run lint`：通过。
- 未执行 build、客户端重启或真实双 BOSS 账号联调。

