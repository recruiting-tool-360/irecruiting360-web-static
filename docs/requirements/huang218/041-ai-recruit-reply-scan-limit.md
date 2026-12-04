# AI 寻聘回复任务单职位扫描上限

最后更新：2026-12-02

状态：已实现待联调；100 人上限保留，当前发现方式见 [047](047-ai-recruit-reply-full-scan-hybrid-input.md)

## 背景

回复任务原先允许单个职位一次上报最多 500 名未读候选人。未读较多时，扫描、只读分类和后续逐人执行会形成很长时间窗口，异常重试和任务停止的边界也更难控制。当前产品要求把单次任务、单个职位的扫描范围收敛到最多 100 人，剩余未读由下一轮回复任务继续处理。

## 目标

- 单次回复任务、单个 BOSS 职位最多扫描 100 名未读候选人。
- 主扫描、候选人定位失败后的两轮重扫和扫描日志使用同一上限。
- 只读分类请求最多包含 100 名候选人，当前按单职位一次完整扫描后批量分类。
- 后端对超过 100 名的分类或扫描请求明确拒绝，不能只依赖前端截断。
- 不新增分页游标、批次号、恢复表或数据库迁移。

## 非目标

- 不在同一任务内继续扫描第 101 名及之后的候选人。
- 不改变 `FOLLOW_UP_RESPONSE > NEW_UNREAD > FOLLOW_UP_CLOSED` 全局排序。
- 不改变逐人 `scan-result`、附件优先、固定文案、求简历、截图评分和导入流程。
- 不改变单职位权益不足停止和用户停止语义。

## 实现

- `src/util/aiRecruitReplyTask.js` 新增 `REPLY_SCAN_MAX_CANDIDATES=100` 和 `normalizeReplyScanMaxCandidates()`，所有非法或超大参数都收敛到有效上限。
- `aiRecruitReplyTaskRunner.js` 使用公共上限控制本轮最多扫描 100 人，并对完整集合一次调用只读分类。
- `bossReplyScanner.js` 的脚本硬上限、函数默认值、候选人定位失败兜底扫描全部使用 100。
- 后端 `AiRecruitReplyTaskServiceImpl` 对 `classify` 和 `scan-result` 共用的候选人扫描命令执行 100 条校验；第 101 条返回参数错误。

## 验收

- [x] 扫描函数收到 500 时归一为 100，不再生成 500 的脚本上限。
- [x] 主扫描和两轮兜底重扫不再硬编码 500（当前单次扫描最多 100 人）。
- [x] 后端请求包含 101 名候选人时拒绝。
- [x] 前端定向 24 个、全量 255 个 Node 测试通过；后端定向 40 个、全量 605 个测试通过。
- [ ] 测试环境使用超过 100 名真实 BOSS 未读验证只处理前 100 名，剩余候选人下一轮继续。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/aiRecruitReplyTaskRunner.js`
- `src/util/automation/bossReplyScanner.js`
- `ihire-solution-service` 回复任务候选扫描校验
- `ihire-solution-start` 对应定向测试

## 数据库

不新增或修改表、字段、索引、唯一键和迁移。
