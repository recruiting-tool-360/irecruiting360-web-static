# AI 寻聘职位可见性与手动搜索职位关联

最后更新：2026-11-28

状态：已实现待联调

## 背景

招聘侧左侧职位列表原先只按职位画像开关过滤，导致开启了职位画像但未开启 AI 寻聘的职位也进入 i快招。职位画像卡读取 `manual-search-context` 时又必须等待客户端会话进入 `READY/BUSY`，因此在 `SSO_AUTHENTICATED/SYNCING_CHANNEL_DATA` 阶段无法回显招聘侧已保存的 BOSS 职位关联。同时，手动搜索下拉没有排除已被其他系统职位占用的 BOSS 职位，用户只能在保存后才发现冲突。

## 目标

- 左侧“招聘中职位”同时满足在招、职位画像开启和 AI 寻聘开启才展示，并为新增职位执行同一过滤。
- 卡片在客户端会话完全就绪前使用展示态读取招聘配置和原关联；只有与当前 BOSS 账号、公司一致的原关联才默认回显。
- BOSS 职位下拉只展示当前账号完整 RPA 快照中的开放职位，并排除已关联到其他系统职位的渠道职位；当前职位自己的有效绑定不能误排除。
- 用户选中新职位后立即更新招聘侧关联，成功后以招聘返回的 `ACTIVE` 绑定为准。
- 搜索执行继续要求客户端会话可执行、招聘上下文可执行、绑定为 `ACTIVE`，且当前选中职位等于已保存关联。

## 非目标

- 不放宽搜索任务创建门禁，不把 `displayOnly=true` 的展示响应当作执行授权。
- 不修改招聘侧渠道职位唯一占用规则。
- 不按职位名称、顺序或相似度自动猜测账号切换后的新职位。
- 不改数据库表结构，不新增前端持久化字段。

## 实现

- `applicationPositions.js` 新增职位画像与 AI 寻聘双开关判断；`LeftMenu.vue` 合并职位详情、`application/position` 和聊天列表中的 `jobProfileEnabled/aiRecruitEnabled`，展示和自动创建职位都使用同一规则。
- `ManualSearchApi.js` 支持 `displayOnly=true`，并与严格请求使用不同并发 key。
- `AIProfileActionPanel.vue` 和 `RetryConfigCard.vue` 在卡片可编辑时即可读取展示上下文；`CLIENT_SESSION_NOT_READY` 只阻止保存后的执行，不再阻止招聘配置和原关联回显。
- `resolveManualBindingEchoJobId()` 只回显当前 BOSS 用户和公司一致的原关联；`resolveManualBindingLockedJobIds()` 与 `filterManualBossJobOptions()` 共同过滤其他系统职位占用的渠道职位。
- 用户选择下拉职位后调用现有 `PUT /ai-recruit/client/positions/{headcountId}/bindings/BOSS` 立即保存；保存使用当前账号身份和原 `bindingVersion`，成功后重新读取上下文。
- 搜索按钮和点击函数同时校验 `manualSearchState.ready`、`bindingActive=true` 以及 `matchedBossJobId === acceptedBossJobId`，防止展示值或本地未保存值绕过执行门禁。

## 验收

- [x] 只开启职位画像、未开启 AI 寻聘的职位不出现在左侧列表。
- [x] 双开关都开启的在招职位正常展示，新建聊天也执行双开关过滤。
- [x] 客户端会话未就绪时仍可回显同账号原关联，账号或公司不一致时不回显旧职位。
- [x] 下拉排除其他系统职位占用的 BOSS 职位，同时保留当前职位自己的绑定。
- [x] 改绑选择后立即同步招聘侧，搜索前再次要求 `ACTIVE` 且选中项与已保存关联一致。
- [x] `applicationPositions` 与 `aiRecruitManualSearch` 定向 Node 测试 19 个通过。
- [ ] 测试环境部署后验证 SSO 首次登录默认回显、两位招聘人员并发占用和真实改绑联调。

## 风险与回滚

- 展示态仍返回招聘配置和绑定，不返回执行授权；任务创建接口必须继续执行严格上下文和 `ACTIVE` 绑定校验。
- 回滚前端会恢复旧的单开关职位过滤和延迟回显行为；回滚展示态接口会重新要求 `READY/BUSY`，不影响已保存关联数据。
