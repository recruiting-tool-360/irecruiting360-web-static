# BOSS 账号切换后的职位关联重选交互

最后更新：2026-11-27

状态：已实现待联调

## 背景

招聘职位原关联 BOSS A 的职位后，客户端切换到 BOSS B。原实现中，`manual-search-context` 遇到账号或公司不一致会直接返回 `JOB_NOT_EXECUTABLE`，前端拿不到原关联职位名称和当前 BOSS 会话账号，只能把旧 `externalJobId` 塞进下拉，表现为裸 ID，并且无法正常进入重新关联流程。

## 目标

- 保留并展示原关联职位名称；旧关联只作为失效历史，不作为当前可选项。
- 明确提示 BOSS 账号或公司已切换，要求用户从当前账号的开放职位中重新选择。
- 改绑时使用当前 BOSS 会话账号、公司和外部职位，不继续提交旧绑定身份。
- 未完成重新关联前保持手动搜索不可执行。

## 非目标

- 不自动按职位名称、顺序或相似度猜测新职位。
- 不在招聘侧清空或自动迁移原关联；招聘仍是关联权威源。
- 不调整 BOSS 页面 RPA、权益采集和任务执行协议。

## 实现

- `deriveManualSearchState()` 返回具体 `bindingStatus`、原关联职位名称、当前 BOSS 会话账号和是否需要重新选择。
- 职位画像卡和重试配置卡不再注入“当前关联职位 {id}”伪选项，只展示 `BossData.jobList` 中当前账号的开放职位。
- 下拉数据源还会与 `manual-search-context.currentAccount` 的 BOSS 用户和公司比对；切号快照尚未补齐时保持空选项，避免短暂展示旧账号职位。
- 账号不一致、公司不一致、职位不存在等状态使用独立提示；原关联职位名称只读展示。
- 保存新关联时从 `currentAccount` 读取 `channelAccountId/externalUserId/externalCompanyId`，同时提交原绑定 `bindingVersion` 作为乐观锁；保存成功后重新读取上下文，`ACTIVE` 后才允许搜索，失败时恢复原选中状态。
- 后端 `manual-search-context` 对账号或公司不一致返回失效上下文和 `CHANNEL_ACCOUNT_MISMATCH/EXTERNAL_COMPANY_MISMATCH`，不再直接抛错；任务创建继续严格要求 `bindingStatus=ACTIVE`。

## 验收

- [x] 账号切换后仍展示原 BOSS 职位名称，不展示裸 ID。
- [x] 下拉不包含旧账号职位，用户必须显式选择当前账号职位。
- [x] 公司和账号不一致状态可区分。
- [x] 失效关联不能创建手动搜索任务。
- [x] 改绑提交当前 BOSS 会话账号身份。
- [x] 改绑提交原绑定版本，切换后快照未就绪时不展示旧账号职位。
- [x] 前端 Node 测试和 ESLint 通过。
- [ ] 真实双 BOSS 账号和同账号切换公司联调。

