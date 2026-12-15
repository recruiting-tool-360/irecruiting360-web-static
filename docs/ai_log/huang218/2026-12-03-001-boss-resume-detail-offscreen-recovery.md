# BOSS 简历详情离屏恢复执行日志

日期：2026-12-03

维护者：huang218

需求：[051-boss-resume-detail-offscreen-recovery.md](../../requirements/huang218/051-boss-resume-detail-offscreen-recovery.md)

## 问题

日计划任务 `#1788` 连续处理候选人时，第一位候选人正常完成长图上传，第二位候选人
`rec_719027815` 两次截图都失败。日志中已经存在：

- `div#resume canvas#resume` 和可用的 canvas bitmap；
- `/web/frame/c-resume/?source=recommend` iframe；
- `resume-detail-wrap` 和约 `1426px` 的滚动范围；
- `RESUME_NOT_VISIBLE`，裁剪后的截取矩形宽高为 `0`。

条件等待最终却把错误统一包装为 `RESUME_DETAIL_SCROLLER_NOT_READY`，页面层关闭详情并重开一次后仍
重新走同一路径。代码确认布局等待签名包含裁切矩形，且 `waitForResumeDetailScroller()` 在确认
布局后仍要求可截取状态，导致原 `RESUME_NOT_VISIBLE` 回顶分支不可达。

## 代码改动

- `src/util/automation/bossResumeScreenshot.js`
  - `measureResumeSlice()` 返回布局、视口和裁剪诊断。
  - 布局等待与视口等待分离，布局签名排除裁切尺寸。
  - 新增 `revealDetail`，对简历根节点、详情滚动器和 iframe 链执行原生 `scrollIntoView`。
  - 恢复后最多等待 5 秒重新确认可见性，成功后再回简历顶部。
  - 新增 `resolveBossResumeDetailReadiness()` 纯函数，区分布局就绪和可截图。
  - 截图版本更新为 `2026-12-03-offscreen-recovery-v22`，关键日志改为 JSON 字符串。
- `src/util/automation/bossRecommendCollect.js`
  - 详情打开仍以已渲染 canvas 为就绪；`screenReadyCanvases` 只用于诊断，不阻断已加载详情。
- `src/util/automation/bossRecommendDetailRecovery.test.js`
  - 新增布局就绪但视口不可见、布局与视口均就绪、旧状态兼容恢复 3 组断言。

## 验证

```bash
node --check src/util/automation/bossResumeScreenshot.js
node --check src/util/automation/bossRecommendCollect.js
```

结果：两个文件语法检查通过。

```bash
node --test src/util/automation/bossRecommendDetailRecovery.test.js
```

结果：7 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 src/util/*.test.js src/util/automation/*.test.js
```

结果：280 个测试通过，0 失败。

```bash
npx eslint \
  src/util/automation/bossResumeScreenshot.js \
  src/util/automation/bossRecommendCollect.js \
  src/util/automation/bossRecommendDetailRecovery.test.js
```

结果：0 error。

```bash
npm run lint
npm run build
```

结果：根 lint 通过；Web SPA build 成功。构建保留仓库既有 CSS、browserslist 和大 chunk warning。

```bash
git diff --check
```

结果：通过。

## 未验证

- 尚未重启 Electron 客户端并使用真实日计划连续处理至少两名候选人。
- 尚未确认 BOSS 第二位候选人的详情面板在 `scrollIntoView` 后可稳定完成长图拼接、上传、`/detail`、
  Harness 评分和后续导入。
- 未执行生产 BOSS 账号、Windows 安装包或发版验证。
