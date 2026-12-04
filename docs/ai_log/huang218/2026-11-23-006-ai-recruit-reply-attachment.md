# 2026-11-23-006 AI 寻聘回复附件识别、评分与导入

## 范围

- 回复任务候选人在沟通页出现附件简历后，识别附件并上传招聘文件中心。
- 调用 i快招回复附件接口建立独立评分记录。
- 使用招聘当前最新职位画像和当前 BOSS 职位分数线判定是否通过。
- Harness 通过后执行招聘两阶段查重导入，并把结果回传 i快招。
- 不写 `condition_resume`、`task_resume_detail` 或搜索评分批次状态。

## 实现

- `bossReplyScanner.js` 增加候选人附件探测，排除自己发送的消息和“附件简历请求卡片”，读取同源附件 URL、文件名、MIME、大小和消息标识。
- `aiRecruitReplyAttachment.js` 生成稳定附件引用，构造上报和导入结果载荷，并定义附件终态与可导入判断。
- `aiRecruitReplyTaskRunner.js` 在回复动作后检查附件；同源下载后经 Electron `ihrBridge.uploadFile` 上传招聘文件中心。
- `ReplyTaskApi.js` 接入附件上报、附件状态查询和导入结果回传。
- `ihrPayloadAdapter.js` 接入回复附件评分报告查询，并使用 `isSelectPosition=false` 查重、`isSelectPosition=true` 正式导入。
- 附件引用由会话、消息、文件名、MIME、大小和去除 query 的 URL 组成稳定哈希；不保存或传输原始敏感下载 URL。

## 状态与边界

- 评分通过条件：Harness `SCORED`、`hardRulePass=true`、总分大于等于当前 BOSS 职位分数线。
- 低于分数线：`detailStatus=SCORED`、`resultStatus=SKIPPED`、`importStatus=SKIPPED`、`errorCode=SCORE_BELOW_LINE`。
- 当前职位快照缺少分数线或画像：`REPLY_SCORE_CONFIG_INVALID`，不得按 0 分线放行。
- Harness 受理结果未知：进入 `PENDING_CONFIRM`，客户端不自动重复导入。
- 导入状态：`IMPORTING/SUCCESS/REPEATED/FAILED/SKIPPED/PENDING_CONFIRM`；成功必须携带 `resumeInfoId`。
- 第二阶段超时或结果未知时回传 `PENDING_CONFIRM`，避免自动重试造成重复候选人。

## 验证

```bash
node --test src/util/aiRecruitReplyAttachment.test.js src/util/aiRecruitReplyTask.test.js
```

结果：14 个测试通过，0 失败。

```bash
npm run lint
```

结果：通过。

```bash
npm run build
```

结果：`Build succeeded`，仅保留仓库既有 CSS 和大 chunk warning。

后端定向测试：

```bash
mvn -o -pl :ihire-solution-start -am \
  -Dtest=HarnessResumeScoreCallbackServiceTest,AiRecruitReplyAttachmentServiceImplTest,ResumeControllerEvaluationReportTest \
  -Dsurefire.failIfNoSpecifiedTests=false \
  -Dmaven.test.failure.ignore=false test
```

结果：26 个测试通过，0 失败。

后端全量测试：

```bash
mvn -o -pl :ihire-solution-start -am test -Dmaven.test.failure.ignore=false
```

结果：398 个测试通过，0 失败、3 跳过。

## 未验证与风险

- BOSS 真实附件 DOM 和下载来源尚未验证；浏览器联调时 BOSS 显示“当前登录状态已失效”，随后已关闭浏览器会话。
- 当前附件选择器是保守适配，不能据此宣称真实附件链路已经端到端成功。
- Harness 当前按异步回调设计；如果同步直接返回 `SCORED`，客户端还不会立即完成状态轮询，需后续按真实响应补齐。
- 附件状态轮询期间只在导入前检查任务租约；如产品要求更长轮询，需要增加逐次租约校验。
- 测试库仅执行了 i快招第一批 SQL，代码不能依赖第二批唯一键或 NOT NULL 变更。

## 证据

- `src/util/aiRecruitReplyAttachment.js`
- `src/util/aiRecruitReplyAttachment.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/automation/bossReplyScanner.js`
- `src/util/ihrPayloadAdapter.js`
- `src/api/aiRecruit/ReplyTaskApi.js`
- `src/api/jobList/JobListApi.js`
