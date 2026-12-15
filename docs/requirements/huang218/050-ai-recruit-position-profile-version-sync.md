# AI 寻聘职位画像当前版本同步

最后更新：2026-12-02

状态：已实现待部署联调

## 背景

新创建的招聘职位可能在 `conversation_history` 中缺少或保留旧职位画像版本。后续 AI 搜索任务虽然冻结了职位画像主体 ID，但如果评分仍按历史版本或本地规则执行，就会与招聘侧当前生效画像不一致。

本次只处理当前版本同步和评分失败关闭，不改动既有 `searchConditionId` 兼容路径，也不单独回填历史 NULL 版本；后续职位列表同步时自然自愈。

## 目标

- `application/position` 返回职位画像主体 ID、当前生效版本 ID、版本编码和画像状态。
- i快招 `LeftMenu` 合并职位字段时同步当前生效版本，并写入 `conversation_history.harness_profile_version`。
- 列表响应省略画像字段时，前端和后端都保留已有有效值，不能把已同步版本清空。
- AI 搜索任务评分前按冻结 `positionHarnessProfileId` 重新查询招聘当前画像，使用当前版本和正文评分。
- 旧 AI 任务即使仍解析到数据库 `search_condition`，也必须在评分前刷新为无数据库主键的当前画像条件。
- 当前画像查询失败、画像不存在、版本缺失或序列化失败时终止 Harness 评分，禁止回退本地评分。

## 非目标

- 不修改既有非 AI 任务和历史兼容路径的 `searchConditionId` 解析规则。
- 不新增职位画像版本表、字段、索引或迁移。
- 不新增版本 ID 的 `conversation_history` 列；版本 ID 只用于前端变更检测和接口契约。
- 不执行一次性历史版本修复；后续同步会更新可执行职位。

## 实现

1. 招聘 `ApplicationHeadcountVo` 返回 `positionHarnessProfileId`、`positionHarnessProfileVersionId`、`positionHarnessProfileVersionCode` 和 `positionHarnessProfileStatus`。
2. 招聘职位列表通过 `HarnessEvaluationPositionProfileContextPort` 补全画像上下文；只有状态为 `EFFECTIVE` 时才返回版本 ID 和版本编码。
3. i快招职位合并按 `application/position > 现有 chat` 保留画像主体 ID、状态、版本 ID 和版本编码；入参缺失时不覆盖已有值。
4. `createChatPlus` 继续只持久化既有 `positionHarnessProfileId`、`harnessProfileVersion` 和 `positionHarnessProfileStatus`；列表同步省略画像字段时保留数据库已有值。
5. i快招评分上下文先保留原 `resolve()` 结果，再由 `refreshForAiTask()` 对 AI 搜索任务查询招聘当前画像；刷新后的条件清空数据库主键并覆盖当前版本和正文。

## 验收

- [x] 有效画像返回岗位画像主体 ID、版本 ID、版本编码和状态。
- [x] 非有效画像不暴露版本 ID 和版本编码。
- [x] 长整型版本 ID 在 JSON 中按字符串序列化，避免前端精度丢失。
- [x] 招聘画像查询异常时职位列表仍可返回，画像版本字段为空。
- [x] 前端画像字段变化会触发 chat 同步，响应缺失时保留已有画像字段。
- [x] AI 任务的旧数据库条件在评分前刷新为招聘当前版本。
- [x] 招聘画像查询失败或版本缺失时不进入本地评分。
- [x] 非 AI 任务继续使用原解析条件，不增加招聘查询。
- [ ] 部署后使用新职位和连续版本发布验证列表、chat 同步及 Harness 评分版本一致。

## 数据与接口影响

- `GET /candidate/AiManager/client/noauth/application/position` 增加兼容字段。
- `POST /ihire/chat/createChatPlus` 的既有 `harnessProfileVersion` 开始承载招聘当前生效版本编码。
- 不新增或修改数据库表、字段、索引、唯一键和迁移。

## 影响模块

- `src/layouts/menu/LeftMenu.vue`
- 招聘 `ApplicationHeadcountVo`、职位列表 enricher 和 Harness 职位画像上下文适配器
- i快招 `AiRecruitSearchScoringContextService`、`TaskResumeDetailServiceImpl` 和 `ChatServiceImpl`
