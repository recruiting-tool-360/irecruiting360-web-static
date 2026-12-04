# 2026-11-23-005 AI 寻聘回复任务桌面执行

## 范围

- 消费 `AI_TASK/REPLY_SCAN_CONTEXT`，与旧聚合搜索队列隔离。
- BOSS 未读会话扫描、固定文案发送、求简历、换电话、换微信动作补做。
- 回复任务租约校验、失败回传和职位执行单元完成回传。
- 不包含附件简历识别、评分、招聘导入和回复结果 UI。

## 实现

- `AiRecruitClient.js` 保存当前任务 ID、租约 epoch、租约状态和回复任务状态；`SseManager.vue` 将 `REPLY_SCAN_CONTEXT` 交给专用执行器。
- `aiRecruitReplyTaskRunner.js` 串行消费回复任务，按指令 ID 去重，校验 `clientSessionId/sessionEpoch/taskLeaseEpoch`，扫描未读并按 500 条分片上报。
- `bossReplyScanner.js` 在后台复用 BOSS 沟通页，切换目标职位，生成脱敏会话标识，发送固定文案并点击三个工具动作。
- Electron 主进程新增受限 `automation:typeBossReplyMessage`，输入框 selector 固定在主进程，使用 CDP `Input.insertText`，不向 renderer 暴露任意 selector 输入能力。
- 固定文案使用永久业务幂等键；求简历、换电话、换微信使用 `runNonce + chunk/candidate/action` 生成跨轮次唯一尝试键，避免失败动作在后续轮次被旧键判重。
- `/search/task/queue` 和 `/search/task/current` 中的 REPLY 任务不进入旧搜索执行器；回复规则只执行后端返回的 `missingActions`。
- 最终通过现有 `/search/taskChannel/{taskChannelId}/finish` 携带客户端会话与租约上下文结束职位执行单元。

## 验证

- `node --test src/util/*.test.js`：37 个测试通过，0 失败。
- `npm run lint`：通过。
- `npm run build`：`Build succeeded`，仅保留仓库既有产物体积和 CSS warning。
- `cd electron && npm run typecheck`：通过。
- `cd electron && npm run build`：通过。
- i快招后端 `mvn test`：391 个测试通过，0 失败，3 跳过。
- `git diff --check`：通过。

## 未完成与风险

- 尚未用真实 BOSS 账号验证未读列表扫描、职位切换、发送确认和三个工具动作弹层；当前 DOM 选择器依赖稳定 class、`data-*`、unread badge 和语义节点兼容探测。
- 附件检测目前只回传 `hasAttachment`，附件下载、画像评分和招聘导入仍属于 IHF-24。
- Electron 全仓 lint 仍有既有问题；本次仅对修改文件执行定向格式/静态检查，没有改动无关代码。

## 证据

- `src/api/aiRecruit/ReplyTaskApi.js`
- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/automation/bossReplyScanner.js`
- `src/store/modules/AiRecruitClient.js`
- `src/components/sse/SseManager.vue`
- `electron/src/main/cdpInputDispatcher.ts`
- `electron/src/main/index.ts`
- `electron/src/preload/index.ts`
