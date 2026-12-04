# AI 回复任务跨轮待回访前端实现

日期：2026-12-01

## 依据

- `AGENTS.md`、`docs/README.md`、`docs/legacy-docs.md`。
- `docs/architecture/huang218/architecture.md`、`docs/adr/huang218/adr.md`、`docs/roadmap/huang218/roadmap.md`、`docs/data-model/huang218/data-model.md`。
- 回复任务需求 026、027 和后端需求 021。
- 当前 `aiRecruitReplyTaskRunner.js`、`bossReplyScanner.js`、`aiRecruitReplyTask.js`、`aiRecruitRuntimeState.js` 及 `TabManager.ts`。

## 实现

- 扫描候选人的稳定定位键改为 `externalJobId + "|" + dataId`，另带旧 `jobName + dataId` 哈希兼容升级前记录。
- 只扫描 BOSS“未读”，虚拟列表从顶部滚动到底部连续稳定 3 轮；候选人按完整 `data-id` 去重并保留 UID 供点击校验。
- 点击候选人前监听 `/wapi/zpjob/chat/geek/info`，UID 必须匹配 `data-id` 前缀，职位匹配当前数字职位或任务外部职位；监听能力不可用或身份不匹配作为职位级致命错误，响应超时或无法解析只跳过当前候选人。
- 后端扫描请求只发送脱敏会话、稳定定位哈希和旧哈希，不发送姓名、原始 UID 或 `data-id`。
- 历史成功记录中只要任一条已有附件或评分事实就永久关闭会话，后续仅发送成功的旧记录不能重新打开回访。
- 返回候选人按历史回访、新未读、关闭项排序。关闭项只更新运行态并跳过；回访项直接探测附件，并按后端 `missingActions` 补做缺失动作。
- 运行态保存 `candidateSource/locatorHash/followUpState/followUpExpiresAt/lastFollowUpAt/followUpCount`，关闭项展示“已结束回访”。

## 验证

```bash
node --check src/util/automation/bossReplyScanner.js
node --check src/util/automation/aiRecruitReplyTaskRunner.js
node --check src/util/aiRecruitReplyTask.js
node --check src/util/aiRecruitRuntimeState.js
node --test src/util/aiRecruitReplyTask.test.js src/util/aiRecruitRuntimeState.test.js
```

结果：语法检查通过；21 个 Node 测试通过，0 fail、0 cancelled、0 skipped。

## 未验证

- 未在真实 BOSS 账号执行连续多轮回复任务，未验证虚拟列表动态插入、弱网下 `geek/info` 响应和目标卡片重新挂载。
- 未执行 Web/Electron build，未部署测试环境。
- 无数据库迁移，无需更新项目长期记忆。
