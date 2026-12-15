# AI 寻聘回复任务沟通权益弹窗停止执行日志

日期：2026-12-01

维护者：huang218

需求：[027-ai-recruit-reply-entitlement-dialog-stop.md](../../requirements/huang218/027-ai-recruit-reply-entitlement-dialog-stop.md)

## 依据

- 用户提供的真实 BOSS DOM：`.business-block-dialog`、`.vip2-layout`、`.payment-layout-v2`、`购买VIP账号`、`每日沟通总量`、`VIP账号` 和 `商品需付`。
- 当前代码：`src/util/automation/bossEntitlementDialog.js`、`src/util/automation/bossReplyScanner.js`、`src/util/automation/aiRecruitReplyTaskRunner.js`、`src/util/aiRecruitReplyTask.js`。
- 后端：`ihire-solution-service/src/main/java/ihire/solution/service/airecruit/AiRecruitReplyTaskServiceImpl.java` 的 `afterReplyChannelFinished()` 和 `isAccountLevelStop()`。

## 改动

- `bossEntitlementDialog.js` 抽出可单测的 `classifyBossEntitlementDialog()`，同时识别当前和旧 `vip2` 权益弹窗。
- 检测逻辑只读取可见业务弹窗，不依赖动态弹窗 ID；真实 DOM 中的 `boss-dynamic-dialog-*` 不进入选择器。
- 识别到弹窗时标记 `.boss-popup__close`，新增 `closeBossEntitlementDialog()`，只点击关闭并复查弹窗是否消失。
- `bossReplyScanner.js` 在未读扫描、职位/会话切换、附件检查、附件预览、固定文案发送、求简历/换电话/换微信触发和确认节点增加权益检查。
- 普通点击失败后再次检查权益弹窗，覆盖权益弹窗在点击后才出现的场景。
- `BOSS_ENTITLEMENT_REQUIRED` 加入回复任务致命错误集合；执行器把当前职位结束为 `FAILED`，不再继续该职位的候选人循环。
- 后端不再修改：`afterReplyChannelFinished()` 对职位级失败继续查找下一个 `WAITING` 职位；`isAccountLevelStop()` 不匹配该错误码，因此不会停止整个日计划。

## 验证

```bash
node --test src/util/aiRecruitReplyTask.test.js \
  src/util/automation/bossEntitlementDialog.test.js
```

结果：14 个测试通过，0 失败。

```bash
node --test --test-concurrency=1 \
  src/util/*.test.js \
  src/util/automation/*.test.js
```

结果：234 个测试通过，0 失败、0 取消、0 跳过。

```bash
npm run lint
npm run typecheck --prefix electron
node --check src/util/automation/bossEntitlementDialog.js
node --check src/util/automation/bossReplyScanner.js
node --check src/util/automation/aiRecruitReplyTaskRunner.js
node --check src/util/aiRecruitReplyTask.js
git diff --check -- <本次修改文件>
```

结果：lint、Electron typecheck、语法检查和差异检查通过。

## 未验证

- 尚未在真实 BOSS 账号复现沟通权益耗尽，并确认弹窗出现、关闭和下一个职位继续执行。
- 尚未验证当前皮肤和旧 `vip2` 皮肤之外的后续 BOSS 灰度结构。
- 按当前约定未执行 Web/Electron build，也未部署测试环境。
