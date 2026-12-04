# AI 寻聘预筛批次生命周期恢复执行日志

日期：2026-11-30

维护者：huang218

需求：[021-ai-recruit-prefilter-batch-lifecycle-recovery.md](../../requirements/huang218/021-ai-recruit-prefilter-batch-lifecycle-recovery.md)

## 问题

任务 `#1774` 第一批预筛以 `prefilterBatchNo=1` 完成并通过 SSE 返回
`rec_626672187`。页面刷新后重新扫描到 `rec_613730031`，前端再次使用批次号 1，
后端正确返回 `PREFILTER_BATCH_CONFLICT`。

根因有两处：

1. 前端批次号只在本次 `doFetchRecommend` 运行期 Map 中维护，刷新后丢失。
2. 旧 SSE waiter 只匹配任务、渠道任务和批次号，没有校验本次提交候选人身份。

## 前端改动

- 新增按 `taskChannelId` 隔离的本地批次号高水位读写和单调分配函数。
- 每次预筛前同步 `/search/task/current` 的 `lastPrefilterBatchNo`，并兼容旧渠道游标字段。
- 分配后立即写入 `localStorage` 和 Vuex，再提交批次。
- SSE 结果必须与本次提交候选人的 `uniqSign` 有交集；空结果事件不接受。
- 统一 API 错误从外层 `USER_001` 中提取稳定错误码。
- 冲突和过期批次快速返回，重新读取服务端高水位后换号重试一次。
- `duplicate=true + COMPLETED` 不等待 SSE、不自动重跑新批次。

## 后端改动

- 在任务渠道摘要和响应 VO 中新增只读 `lastPrefilterBatchNo`。
- `SearchTaskChannelServiceImpl` 从 `scan_cursor_json.lastPrefilterBatchNo` 安全解析整数，非法 JSON 或缺失时返回 `null`。
- `/search/task/current` 继续不返回完整 `scan_cursor_json`，避免暴露活动批次候选人和请求指纹。

## 验证

```bash
node --test src/util/aiRecruitPrefilter.test.js src/util/aiRecruitApiError.test.js
```

结果：18 个测试通过，0 失败。

```bash
npx eslint \
  src/util/aiRecruitPrefilter.js \
  src/util/aiRecruitPrefilter.test.js \
  src/util/aiRecruitApiError.js \
  src/util/aiRecruitApiError.test.js \
  src/pages/IndexPage.vue
```

结果：0 error。

```bash
mvn -o -pl :ihire-solution-start -am \
  -Dtest=SearchTaskChannelPrefilterBatchSummaryTest \
  -Dsurefire.failIfNoSpecifiedTests=false test
```

结果：2 个测试通过，0 failure、0 error，Maven reactor `BUILD SUCCESS`。

## 未验证

- 尚未部署测试环境，未复验任务 `#1774` 刷新后自动使用新批次号。
- 尚未验证完整桌面端首轮长跑、SSE 重连和跨客户端恢复。
- 按当前约定未执行 Web/Electron build。
