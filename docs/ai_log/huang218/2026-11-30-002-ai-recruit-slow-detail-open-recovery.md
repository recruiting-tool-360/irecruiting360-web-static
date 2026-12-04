# AI 寻聘 BOSS 详情慢加载恢复执行日志

日期：2026-11-30

维护者：huang218

需求：[022-ai-recruit-slow-detail-open-recovery.md](../../requirements/huang218/022-ai-recruit-slow-detail-open-recovery.md)

## 问题

任务 `#1774` 的候选人 `rec_626672187` 已通过列表预筛，但桌面端打开详情时 BOSS 页面加载较慢。
用户看到详情最终出现时，自动化蒙层已经关闭，没有继续执行截图和后续动作。

任务 `#1775` 再次失败时，首次点击 4 秒后 BOSS 已显示“正在加载中”弹层。原逻辑立即重试点击，
被 `div.dialog-wrap` 以 `ELEMENT_OCCLUDED` 拦截；该错误当时不在可恢复集合中，导致约 5.6 秒后
就把仍在加载的详情判为失败，并影响后续候选人和评分批次完成。

代码确认 `openBossRecommendDetail` 原先把详情容器和 `div#resume canvas#resume` 放在同一个
12 秒等待窗口。详情容器出现但 canvas 尚未加载时会返回 `DETAIL_CANVAS_TIMEOUT`；
`IndexPage` 的原有重试只覆盖截图调用，不覆盖详情打开调用，因此超时后直接退出当前候选人。

## 前端改动

- 新增 `bossRecommendDetailRecovery` 纯函数，统一详情阶段、失败码和可恢复错误分类。
- 详情容器等待改为 25 秒，容器出现后 canvas 单独等待 35 秒。
- 详情容器或新详情页签出现后不重复点击同一候选人卡片。
- 页面层覆盖详情打开失败：仅对慢加载、canvas 缺失、元素不稳定类错误关闭并重开一次。
- `BOSS_ENTITLEMENT_REQUIRED`、`TASK_STOPPED`、`TAB_NOT_FOUND` 不重试。
- 点击流程现在保留 CDP 错误码和命中元素信息，能够区分 `vip-mask` 与详情“正在加载中”遮罩。
- 首次点击 4 秒后若加载层仍存在，不再重复点击；重试点击被加载层或临时 iframe 遮挡时继续等待当前详情。
- 下一位候选人开始前，若已有残留加载层，先等待其落定；如果加载成旧详情则先关闭，避免串用候选人。
- 新增 `detail.open.detected`、`detail.canvas.waiting`、`detail.canvas.ready`、
  `detail.open.timeout`、`detail.canvas.timeout` 阶段日志。

## 验证

```bash
node --test src/util/automation/bossRecommendDetailRecovery.test.js
```

结果：5 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 \
  src/util/*.test.js src/util/automation/*.test.js
```

结果：219 个测试通过，0 失败。

```bash
npx eslint \
  src/util/automation/bossRecommendDetailRecovery.js \
  src/util/automation/bossRecommendDetailRecovery.test.js \
  src/util/automation/bossRecommendCollect.js \
  src/util/automation/bossResumeScreenshot.js \
  src/pages/IndexPage.vue
```

结果：0 error。

```bash
npm run lint
```

结果：通过，0 error。

```bash
git diff --check -- \
  src/util/automation/bossRecommendDetailRecovery.js \
  src/util/automation/bossRecommendDetailRecovery.test.js \
  src/util/automation/bossRecommendCollect.js \
  src/util/automation/bossResumeScreenshot.js \
  src/pages/IndexPage.vue
```

结果：通过。

## 未验证

- 尚未重启本地 Electron 客户端复测慢详情首轮场景。
- 尚未验证恢复后能继续完成截图、上传、`/detail`、收藏和打招呼。
- 按当前约定未执行 Web/Electron build。
