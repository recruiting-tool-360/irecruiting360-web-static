# 2026-11-23 AI 编码日志：结构化列表批量预筛

## 任务

按已确认的 Harness 评分口径，把 BOSS 推荐列表预筛从逐候选人请求改为批量提交结构化候选人，并通过专用 SSE 获取批次结果。

## 实现

- `SearchTaskApi` 新增 `prefilterAiRecruitCandidates`，调用 `POST /ai-recruit/task/{taskId}/prefilter-batch`。
- `aiRecruitPrefilter.js` 新增批次事件常量、消息归一化、SSE waiter 和批次结果合并。
- waiter 在 POST 前注册；只接受匹配 `taskId + taskChannelId + prefilterBatchNo` 的 `AI_RECRUIT_PREFILTER_BATCH_COMPLETED`。
- 结果按 `uniqSign` 回填；事件缺失的候选人标记 `UNKNOWN/PREFILTER_RESULT_MISSING` 并进入详情评分。
- POST 失败但匹配 SSE 已到达时以 SSE 为准；POST 失败后保留 30 秒观察窗口，仍无匹配 SSE 或 5 分钟总等待超时则停止当前爬取流程。
- `IndexPage.vue` 将本批候选人一次提交，批次号从 `scanCursorJson.lastPrefilterBatchNo` 和当前运行期计数生成。
- `SseManager.vue` 增加专用场景日志；旧单候选人 API 保留导出兼容，新链路不再调用。

## 验证

```bash
node --test src/util/aiRecruitPrefilter.test.js
```

结果：8 个测试通过，0 失败。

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

结果：Web SPA 构建成功。日志中存在仓库既有 CSS 注释、未知 nesting、CSS syntax 和包体积告警，无本轮编译错误。

## 未验证与边界

- 未连接真实 i快招后端、招聘网关、Harness、SSE 或 BOSS 推荐页面执行端到端联调。
- 本期按确认不增加批次查询兜底；SSE 重连和完成事件丢失后的恢复策略仍未定义。
- 5 分钟等待上限是客户端保护值，真实 Harness 批次耗时需用测试账号验证。
- 未执行 `git add`。
