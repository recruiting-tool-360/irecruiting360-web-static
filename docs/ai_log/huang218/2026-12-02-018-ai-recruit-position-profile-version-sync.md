# AI 寻聘职位画像当前版本同步

最后更新：2026-12-02

## 范围

- 招聘 `application/position` 增加当前职位画像版本字段。
- i快招桌面端把当前版本同步到职位 chat。
- i快招 AI 搜索详情评分按冻结画像主体 ID 刷新招聘当前版本，并失败关闭。

## 依据

- `AGENTS.md`、`docs/README.md`、旧文档总索引和 huang218 架构/数据模型文档。
- 代码事实：`LeftMenu.vue`、`ChatServiceImpl`、`AiRecruitSearchScoringContextServiceImpl`、`TaskResumeDetailServiceImpl`、招聘职位列表 enricher 和 Harness 职位画像上下文适配器。
- 目标只包含用户确认的第 2、3、4 项；保持第 1 项现有 `searchConditionId` 兼容，不执行第 5 项专门数据修复。

## 实施

- 招聘职位画像上下文增加 `positionHarnessProfileId`，列表只对 `EFFECTIVE` 状态暴露版本 ID/编码。
- 前端合并画像 ID、状态、版本 ID 和版本编码，按字段变化触发 `createChatPlus`；响应缺字段时沿用已有值。
- 后端 `createChatPlus` 更新已有 chat 时，对缺失的画像 ID、版本和状态执行保留。
- AI 任务在数据库条件存在时，用冻结画像 ID 重新查询招聘当前画像，清空评分条件主键并覆盖版本正文；查询或版本异常时停止评分并触发批次终态。

## 验证

- 招聘使用 Corretto 8 和既有模块 classpath 编译改动源码，适配器测试 `OK (4 tests)`，provider enricher 与接口契约测试 `OK (6 tests)`，共 10 个通过。
- 标准 Maven 命令在 `ihr360-recruit-application-service` 依赖解析阶段被既有私有仓库 HTTP 镜像策略阻断，未把它作为代码通过依据。
- i快招执行评分上下文、任务详情、匹配和 chat 同步 4 个目标测试类，共 60 个用例通过，0 failure、0 error、0 skipped，Maven reactor `BUILD SUCCESS`。
- 前端全量 `src/util/*.test.js` 262 个用例通过，0 fail；根 lint、`LeftMenu.vue` 目标 ESLint 和 Web SPA build 通过。
- 三个仓库 `git diff --check` 通过。

## 未验证

- 尚未部署三端，也未使用新职位连续发布 V1/V2 验证真实列表响应、chat 同步和 Harness 请求版本。

## 数据影响

- 不新增或修改数据库表、字段、索引、唯一键和迁移。
