# AI 寻聘回复任务单职位扫描上限

最后更新：2026-12-02

## 需求

单次回复任务、单个 BOSS 职位最多扫描 100 名未读候选人，超过部分留到下一轮。

## 依据

- `src/util/automation/aiRecruitReplyTaskRunner.js` 主扫描和日志仍写死 500。
- `src/util/automation/bossReplyScanner.js` 脚本上限、默认参数和两次定位失败重扫仍写死 500。
- 后端 `AiRecruitReplyTaskServiceImpl` 共用扫描命令校验仍允许 500 条。
- 当前流程为全量只读分类后逐人调用 `scan-result`，本次只调整单职位扫描范围，不改变执行粒度。

## 改动

- 前端新增 `REPLY_SCAN_MAX_CANDIDATES=100` 和统一归一化函数。
- 主扫描、日志和两轮兜底重扫全部使用 100。
- 后端参数校验改为 100，并补充 101 条拒绝测试。
- 同步架构、路线图、ADR、变更日志、客户端 API 和回复任务需求说明。

## 验证

- `node --test src/util/aiRecruitReplyTask.test.js`：24 个用例通过。
- 后端 `AiRecruitReplyTaskServiceImplTest`：40 个用例通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：255 个用例通过。
- 后端 `mvn -pl :ihire-solution-start -am test`：605 个用例通过，0 失败，3 跳过。
- 根目录 `npm run lint -- --no-fix`、Web `npm run build`、Electron `npm run typecheck` 通过；lint 输出仓库既有 warning，构建输出既有 CSS 和大 chunk warning。

## 未验证

- 尚未在真实 BOSS 页面准备超过 100 名未读候选人，验证首轮扫描截断和下一轮继续处理。
