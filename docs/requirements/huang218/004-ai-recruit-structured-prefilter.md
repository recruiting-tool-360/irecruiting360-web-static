# 004 AI 寻聘结构化列表批量预筛

状态：已实现待联调

最后更新：2026-11-23

## 背景

BOSS 推荐牛人列表已经返回候选人的结构化卡片字段。旧流程逐候选人调用预筛接口，无法在一次 Harness 批量异步评分完成后可靠对应整批候选人，也会增加请求次数。新链路需要一次提交本批列表数据，并通过专用 SSE 获取逐候选人结果。

## 目标

- 桌面端收集当前推荐页面的候选人，按 `uniqSign` 生成批次。
- 先注册 SSE 等待，再提交 `POST /ai-recruit/task/{taskId}/prefilter-batch`。
- 只接受同时匹配 `taskId + taskChannelId + prefilterBatchNo` 的完成事件。
- 按 `uniqSign` 将 SSE 结果映射回本地候选人。
- `PASS/UNKNOWN` 进入后续详情截图评分，`REJECTED` 跳过。
- POST 失败后保留短暂观察窗口；确认没有匹配 SSE 或等待超时后停止当前爬取流程，不能把整批静默当作通过。

## 非目标

- 前端不直接调用 Harness，也不判断硬性条件或一票否决明细。
- 不新增预筛批次查询接口或轮询兜底。
- 不保存预筛淘汰候选人到后端结果表。
- 不修改详情评分、自动打招呼和回复任务协议。

## 实现流程

1. 推荐列表扫描候选人与本地已处理集合去重。
2. 读取渠道任务 `scanCursorJson.lastPrefilterBatchNo`，结合当前运行期批次号生成下一批。
3. 每个候选人携带 `uniqSign` 和原始 `candidate`，原始数据包含 `geekCard/listFields` 等列表字段。
4. `runAiRecruitPrefilterBatch` 先订阅 SSE `message`，再发起 HTTP 请求。
5. 批次完成后按 `uniqSign` 合并结果；事件中缺失的候选人在前端标记 `UNKNOWN`，原因码为 `PREFILTER_RESULT_MISSING`。
6. 当前批通过人数不足目标批次时继续扫描；没有更多候选人时结束当前职位任务。

## 兼容与错误语义

- SSE 场景固定为 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED`。
- 当前等待上限为 5 分钟。
- POST 先失败但匹配 SSE 已到达时，以 SSE 为准。
- POST 失败后继续等待匹配 SSE 30 秒；事件到达仍按批次完成处理，30 秒内没有事件时返回原请求错误，当前任务记录稳定错误并停止。
- 批次号不匹配、任务 ID 不匹配或渠道任务 ID 不匹配的 SSE 不结束当前等待。
- 旧的单候选人 `prefilterAiRecruitCandidate` API 暂留导出兼容，新链路不调用。

## 验收

- [x] 新链路从逐候选人请求改为一次批量请求。
- [x] 等待器先订阅再提交，覆盖 Harness 回调早于 POST 返回的竞态。
- [x] SSE 严格按任务、渠道任务和批次号匹配。
- [x] 结果按 `uniqSign` 合并，缺失项按 `UNKNOWN` 进入详情评分。
- [x] POST 失败或超时阻止当前爬取流程继续。
- [x] 专用 SSE 场景在日志中可识别。
- [ ] 真实 i快招后端、招聘网关、Harness 和 BOSS 页面联调。
- [ ] SSE 重连、回调丢失和批次长耗时场景验证。

## 验证结果

```bash
node --test src/util/aiRecruitPrefilter.test.js
```

结果：6 个测试通过，0 失败。

```bash
npx eslint \
  src/util/aiRecruitPrefilter.js \
  src/util/aiRecruitPrefilter.test.js \
  src/api/aiRecruit/SearchTaskApi.js \
  src/pages/IndexPage.vue \
  src/components/sse/SseManager.vue
```

结果：0 error。

```bash
npm run build
```

结果：Web SPA 构建成功；存在仓库既有 CSS 语法、未知 nesting 和包体积告警，无本轮编译错误。

## 遗留风险

- 本期按确认不做 SSE 查询兜底；完成事件丢失时只能由任务停止和后续人工重试处理，恢复策略尚未定义。
- 真实 BOSS 列表卡片字段是否完整满足 Harness 硬性条件仍需样本回归。
- 浏览器和 Electron 两种运行面的 SSE 连接时机仍需与后端联调确认。
