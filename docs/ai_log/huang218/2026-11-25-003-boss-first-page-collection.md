# BOSS 职位第一页采集调整

日期：2026-11-25

## 背景

BOSS 手动采集日志显示职位第一页成功返回 20 条，`totalSize=40`、`hasMore=true`；后续第二页接口 `/wapi/zpjob/job/data/list` 等待 15 秒超时，导致职位阶段失败，第一页数据未提交，购买职位权益也因没有可用职位目标而跳过。

用户要求在翻页链路继续验证前先保留第一页结果，暂停后续翻页。

## 依据

- `AGENTS.md` 的模块边界、BOSS 自动化风控、验证和文档同步要求。
- `docs/architecture/huang218/architecture.md` 中 BOSS 快照使用后台主签、被动监听和失败关闭边界。
- `docs/adr/huang218/adr.md` 的 ADR-003/004：不主动请求 BOSS 接口，采集只作用于 BOSS 页签。
- `docs/requirements/huang218/003-boss-local-snapshot-collection.md` 的完整职位、分阶段失败和渠道状态门禁。
- `docs/plans/huang218/001-ai-recruit-v2.1-frontend-delivery.md` 的 `IHF-07` 职位列表采集状态。
- `docs/boss-job-rights-classification.md`、`docs/boss-privilege-api-fields.md` 的职位和权益字段边界。
- `docs/automation-protocol.md` 的取消、超时、站点隔离和自然请求约束。

## 实施

- 在 `src/util/automation/bossSnapshotCollector.js` 增加 `JOB_LIST_PAGE_LIMIT = 1`。
- 职位循环采集第一页后结束，不执行第二页滚轮和 `directScrollJobListToBottom`。
- 第一页仍有更多职位时输出 `[BOSS采集] jobs pagination paused ...`，返回 `complete=false`，不再抛出 `JOB_PAGE_LIMIT` 或 `JOB_LIST_INCOMPLETE`。
- 第一页职位正常提交到 `BossData`，整体快照按 `PARTIAL` 收敛；完整快照门禁保持有效，不会把第一页当作完整职位列表上报。
- 控制台职位摘要新增 `totalSize`，便于直接核对已采集条数和 BOSS 总数。
- 保留原翻页实现，后续恢复完整采集时只调整页数上限并完成真实滚动容器验证。

## 权益日志诊断增强

用户反馈第一页 3 个开放职位均为 `ACCOUNT_POOL`、`purchasedJobPrivileges.itemCount=0`，控制台没有显示具体职位和权益，无法判断数据是否可用。

- 账号权益从折叠对象改为独立表格，展示 `countType`、名称、已用、总量、剩余和原始展示。
- 职位表增加职位名称、城市、薪资、标准化权益来源和原始权益来源。
- `PURCHASED` 职位匹配职位级查看/沟通权益；`ACCOUNT_POOL` 职位明确显示账号共享查看/沟通权益及剩余额度。
- 购买职位权益摘要增加 `accountPoolOpenJobCount`、`purchasedOpenJobCount` 和未触发原因，明确 `itemCount=0` 表示第一页没有 `PURCHASED` 职位，而不是账号没有权益。

## 权益目标职位修正

用户明确业务口径：BOSS 有效权益职位为 `OPEN && (PURCHASED || ACCOUNT_POOL)`。`ACCOUNT_POOL` 是账号 VIP 创建的职位，必须保留并与账号级查看/沟通权益关联；只有 `PURCHASED` 职位需要额外打开“剩余权益”，且一次接口响应会返回全部购买职位权益。

- 新增统一筛选 `findBossRightsJobTargets`，同时返回开放购买职位和开放账号池职位。
- 新增 `findBossPurchasedJobTargets`，只从有效目标中选出需要执行“剩余权益”的购买职位。
- 只要存在开放 `PURCHASED` 职位，只选第一个作为入口触发一次 `/paid/detail`，保存响应中的全部购买职位权益，避免逐职位重复打开。
- `ACCOUNT_POOL` 职位不触发“更多”或“剩余权益”，继续读取账号权益。
- 输出 `[BOSS采集] rights targets total=... accountPool=... purchased=...`，便于核对实际目标集合。

## 控制台字段名修正

用户反馈职位表格属性名显示为中文，怀疑采集字段契约被修改。快照 `jobs` 始终使用 `jobName/experienceName/rightsSource/viewPrivilege` 等英文字段，中文仅来自为提升可读性新增的 `console.table` 展示映射。

- 账号权益、购买职位权益和职位与权益表格的属性名统一改为模型英文字段。
- 日志标题、权益来源枚举值和格式化权益值继续保留中文，便于业务核对。
- 本地快照结构及渠道状态 payload 不变。

## 完整快照集合日志

用户反馈采集完成后看不到此前账号、职位和权益合并在一起的完整结果。排查确认 `getBossSnapshot()` 仍包含完整集合，但日志增强拆分表格后没有单独输出该对象。

- 采集分组末尾新增 `[BOSS采集] 完整快照集合`，输出 `account/jobs/accountPrivileges/purchasedJobPrivileges` 及完整性和版本字段。
- 用户明确要求 BOSS 采集日志不要脱敏；账号、公司、职位 ID、权益、URL、错误和阶段信息均按归一化快照原值输出。
- 日志仍只使用本地快照白名单字段，不从页面额外读取 Cookie、Token 或未归一化响应。

## channel-state 职位裁剪

用户查看实际请求后发现 `snapshot.jobs` 同时携带多个已关闭职位，确认关闭职位没有任务执行和职位绑定价值。

- 本地 `BossData` 和控制台完整快照继续保留全部职位，便于核对 BOSS 返回结果。
- `channel-state.snapshot.jobs` 仅保留 `normalizedJobStatus=OPEN` 且有 `externalJobId` 的职位。
- `NOT_OPEN/UNKNOWN` 不再传给后端，避免生成不可执行的职位投影和绑定候选。

## 验证

- `node --check src/util/automation/bossSnapshotCollector.js`：通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js`：通过。
- `node --test src/util/bossSnapshotNormalizer.test.js src/util/bossJobActionTarget.test.js`：12/12 通过。
- `node --test src/util/*.test.js`：122/122 通过。
- `git diff --check`：通过。
- 未执行构建，符合本轮“不需要 build”的要求。

## 边界

- 第一页以 BOSS 当前默认排序返回，无法覆盖第二页及之后的职位。
- `jobsComplete=false` 时渠道状态完整快照门禁继续阻止 `LOGGED_IN` 全量身份上报。
- 购买职位权益只在第一页出现开放且 `PURCHASED` 的职位时采集。
- 真实 Electron 客户端和 BOSS iframe 页面尚未在本次自动验证中运行，需要用户手动触发采集确认日志。
