# AI 寻聘 V2.1 数据库执行顺序

## 迁移文件

| 后端 | 阶段 | 文件 | 执行时机 |
|---|---|---|---|
| i快招 | 第一阶段 | `ihire-solution-dao/src/main/resources/db/migration/V202611200001__ai_recruit_v21_schema_compatible.sql` | 可随版本提前执行 |
| 招聘 | 第一阶段 | `ihr360-recruit-parent/ihr360-recruit-application-parent/ihr360-recruit-migrate/src/main/resources/db/migration/mysql/prod/V166__ai_recruit_v21_tables.sql` | 可随版本提前执行 |
| i快招 | 第二阶段 | `ihire-solution-dao/src/main/resources/db/migration/V202611200002__ai_recruit_v21_task_uniqueness.sql` | 新代码全量发布且旧实例停止后执行 |

## 回退文件

| 后端 | 文件 |
|---|---|
| i快招第二阶段 | `ihire-solution-dao/src/main/resources/db/rollback/V202611200002__ai_recruit_v21_task_uniqueness_rollback.sql` |
| i快招第一阶段 | `ihire-solution-dao/src/main/resources/db/rollback/V202611200001__ai_recruit_v21_schema_compatible_rollback.sql` |
| 招聘 | `ihr360-recruit-parent/ihr360-recruit-application-parent/ihr360-recruit-migrate/src/main/resources/db/rollback/mysql/prod/V166__ai_recruit_v21_tables_rollback.sql` |

## 执行顺序

1. 备份两个数据库。
2. 执行 i快招 `V202611200001`。
3. 执行招聘 `V166`。
4. 两个第一阶段迁移没有互相依赖，可以并行。
5. 部署 i快招和招聘新版本代码。
6. 确认 i快招新实例全部完成发布，旧实例全部停止。
7. 最后单独执行 i快招 `V202611200002`。

## 特殊顺序

`V202611200002` 会修改以下约束：

- 将 `search_task.task_scope_key` 改为 `NOT NULL`。
- 新增 `uk_task_scope`。
- 新增 `uk_task_channel_scope(search_task_id, business_channel, channel_sub_type, external_job_id)`。
- 删除旧索引 `search_task_channel.uk_task_channel`。

旧代码仍依赖 `search_task_id + business_channel + channel_sub_type`，因此不能在旧实例运行时执行第二阶段。

执行第二阶段前，以下查询必须为空：

```sql
SELECT
  `search_task_id`,
  `business_channel`,
  `channel_sub_type`,
  `external_job_id`,
  COUNT(*) AS duplicate_count
FROM `search_task_channel`
WHERE `external_job_id` IS NOT NULL
  AND `external_job_id` <> ''
GROUP BY
  `search_task_id`,
  `business_channel`,
  `channel_sub_type`,
  `external_job_id`
HAVING COUNT(*) > 1;
```

唯一键必须保留渠道维度。同一个任务下不同 `business_channel/channel_sub_type` 使用相同 `external_job_id` 时不能判为重复。

## 回退顺序

1. 停止新版本应用。
2. 执行 i快招第二阶段回退。
3. 执行 i快招第一阶段回退。
4. 执行招聘回退。
5. 启动旧版本应用。

i快招第二阶段回退前必须确认没有空的 `search_condition_id`，并且同一任务下不存在重复的 `business_channel + channel_sub_type`。

## 执行边界

- 两个后端仓库中的迁移文件是 SQL 唯一源文件。
- 所有迁移按 MySQL 8.0 编写。
- 招聘后端本次没有现有表字段变更，只新增 4 张表。
- 已在临时 MySQL 实例验证建表、字段更新、第二阶段和回退流程。
