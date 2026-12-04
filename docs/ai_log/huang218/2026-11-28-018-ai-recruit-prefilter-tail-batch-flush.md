# AI 寻聘预筛尾批冲刷执行日志

日期：2026-11-28

## 问题

用户确认开批人数只是上限，不应为了凑满 `batchSize` 无限预筛。推荐列表扫描结束后，如果 `PASS/UNKNOWN` 少于开批人数，必须使用现有候选人开尾批。现有流程还存在一个空页边界：上一轮已累计少量通过候选人，下一轮 `runBossRecommend` 返回 `geekList=[]` 时直接结束，尾批不会进入 `/results`。

## 定位

- `prefilterBatchNo` 只标识列表预筛请求，`scoreBatchNo` 才表示开批、封批和评分批次。
- 原循环在 `src/pages/IndexPage.vue` 中对空 `scannedGeekList` 无条件 `break`。
- 正常最后一次扫描仍返回候选人时，现有逻辑已经能在 `hasMore=false` 后开不足额批次。
- 全页候选人被 `REJECTED` 且仍可翻页时，原逻辑会继续扫描，该行为必须保留。

## 修改

- 新增 `src/util/aiRecruitScoreBatchFlow.js`，统一输出 `CONTINUE_SCAN / OPEN_BATCH / STOP`。
- 决策优先打开已满批次，其次在仍有扫描结果和更多列表页时继续扫描，最后在存在累计候选人时开不足额尾批。
- 扫描结果为空时不再次提交预筛请求；存在累计候选人时直接进入现有开批、截图上传和封批流程。
- 扫描结果为空且没有累计候选人时才结束，避免空页 `hasMore` 导致无限循环。
- 保留权益中途耗尽时的当前批次收尾和停止逻辑。

## 验证

- `node --test src/util/aiRecruitScoreBatchFlow.test.js`：8 个用例通过。
- `node --test src/util/*.test.js`：196 个用例通过，0 失败、0 取消、0 跳过。
- 目标文件 ESLint 通过，0 error。
- 根目录 `npm run lint` 通过，0 error；输出 1515 个既有 `no-console` warning。
- `npm run build` 成功，`IndexPage` 编译完成；仅出现既有 CSS 压缩、chunk 体积和 browserslist warning。
- `git diff --check` 通过。

## 未覆盖

- 尚未在真实 BOSS 账号验证“最后一次翻页返回空数组”和“评分批次大于剩余通过人数”的完整端到端流程。
