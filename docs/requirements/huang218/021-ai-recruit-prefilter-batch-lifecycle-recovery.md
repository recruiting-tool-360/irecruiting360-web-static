# AI 寻聘预筛批次生命周期恢复

最后更新：2026-11-30

状态：已实现待部署联调

## 背景

任务 `#1774` 的第一次列表预筛已完成：

- `taskChannelId=2345`
- `prefilterBatchNo=1`
- 候选人 `uniqSign=rec_626672187`
- 结果 `PASS`

随后页面刷新并重新扫描 BOSS 推荐列表，第二次提交仍使用
`prefilterBatchNo=1`，但候选人为 `uniqSign=rec_613730031`。后端按既有幂等规则返回：

```text
PREFILTER_BATCH_CONFLICT: 同一 prefilterBatchNo 对应了不同候选人
```

后端拒绝是正确的，不能删除该保护。问题来自桌面端只把批次号保存在本次页面运行期内；页面刷新后本地没有恢复已提交批次号，重新从 1 开始。同时旧批次 SSE 只按任务、渠道任务和批次号匹配，没有校验本次提交候选人身份。

## 目标

- 同一渠道任务的预筛批次号在 SPA 刷新后继续单调递增。
- `/search/task/current` 返回渠道 `lastPrefilterBatchNo`，用于跨本地存储丢失后的服务端高水位恢复。
- SSE 完成事件除任务、渠道任务和批次号外，还必须与本次提交候选人至少有一个 `uniqSign` 交集。
- 后端明确拒绝 `PREFILTER_BATCH_CONFLICT/STALE_PREFILTER_BATCH` 时立即换新批次号重试一次，不等待 30 秒 SSE 观察窗口。
- 已完成同批次幂等响应不得自动换号重新提交，避免同一候选人产生重复预筛。

## 非目标

- 不删除或放宽后端“同批次号不同候选人”的冲突校验。
- 不新增预筛批次查询接口、批次表或完整游标查询兜底。
- 不把包含候选人、请求指纹和逐人状态的完整 `scan_cursor_json` 返回给桌面端。
- 不改变 `PASS/REJECTED/UNKNOWN` 判定、开批、详情评分、打招呼或结果落库协议。

## 实现规则

1. 前端按 `taskChannelId` 在 `localStorage` 保存 `lastPrefilterBatchNo` 高水位。
2. 每次预筛前读取运行期 Map、Vuex 游标、本地存储和 `/search/task/current` 的新字段，取最大值后分配下一批次号。
3. 批次号分配后先写本地存储和 Vuex，再提交 HTTP；页面刷新不会重新使用旧批次号。
4. 后端只从 `scan_cursor_json.lastPrefilterBatchNo` 派生整数 `lastPrefilterBatchNo` 返回，不暴露完整游标。
5. SSE waiter 只消费 `taskId + taskChannelId + prefilterBatchNo` 匹配，且非空结果与本次提交候选人至少一人相同的事件。
6. 冲突或过期批次由页面重新读取服务端高水位，换号后最多重试一次。`PREFILTER_BATCH_ACTIVE` 和普通网络错误仍按失败关闭处理。
7. POST 返回 `duplicate=true + status=COMPLETED` 时不再等待 SSE，也不自动创建新批次，并以 `PREFILTER_BATCH_DUPLICATE_COMPLETED` 明确失败；重复批次不允许依赖查询恢复。

## 验收

- [x] 页面刷新后预筛批次号仍从本地高水位继续递增。
- [x] `/search/task/current` 渠道摘要返回 `lastPrefilterBatchNo`，完整游标保持服务端内部。
- [x] 同批次号不同候选人的 SSE 不会结束当前等待。
- [x] 空 `results[]` 不会被视为当前批次完成事件。
- [x] 冲突和过期批次快速失败并换号重试一次。
- [x] 已完成同批次响应不换号重提。
- [x] 定向 Node 测试和前后端目标测试通过。
- [ ] 测试环境部署后用任务 `#1774` 同类场景复验刷新后自动提交 `prefilterBatchNo=2`。

## 风险与回滚

- 自动换号只允许发生在后端明确拒绝旧批次之后，不会在请求结果未知时重复提交。
- `DUPLICATE_COMPLETED` 保持失败关闭，不制造第二次预筛；SSE 丢失时只能等待总超时。
- 若前端或后端只发布一侧，旧侧仍可运行；本地高水位和冲突重试提供兼容兜底，但跨客户端恢复要等后端字段同时部署。
- 回滚可删除新增高水位恢复和 `lastPrefilterBatchNo` 响应字段，不涉及表结构或数据迁移。
