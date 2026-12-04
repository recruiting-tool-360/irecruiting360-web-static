# AI 寻聘回复任务手动触发可见性与可恢复中断

最后更新：2026-12-02

状态：已实现待联调

## 背景

回复任务正式运行时应由后端自动生成和调度，桌面端不需要用户手动创建。但测试环境仍需要一个稳定的手动入口，用于跳过等待窗口验证回复扫描、附件、评分和导入链路。

改动前设置弹窗在所有构建中都会展示手动触发按钮，同时后端自动物化默认关闭。正式环境隐藏按钮后会失去回复任务入口，测试环境也无法通过配置明确区分自动与手动触发。

2026-12-02 又发现：回复任务因 `TASK_LEASE_LOST` 被收口为 `STOPPED` 后，前后端都只允许 `CLIENT_CLOSED` 恢复，导致“手动触发回复任务”长期置灰。租约丢失属于执行中断，不代表账号级永久停止；如果当前客户端会话、BOSS 登录态和当日自动搜索仍然有效，应允许重新排队验证和恢复。

## 目标

- 开发、测试和 QA 构建继续展示“手动触发回复任务”按钮。
- 正式构建隐藏手动触发按钮，正式回复任务由后端自动生成。
- 测试环境在回复任务已进入 `REPLY_WAITING` 自动等待时，仍可手动立即执行，不必等待随机时间。
- `STOPPED/CLIENT_CLOSED`、`STOPPED/TASK_LEASE_LOST` 以及历史 `STOPPED/SESSION_SUPERSEDED` 属于可恢复中断，允许在当前会话有效时手动重新排队。
- 手动触发仅作为测试入口，不改变回复任务执行器、租约、权益、附件和停止规则。
- 正式构建只隐藏入口，不改变自动回复状态展示。

## 非目标

- 不在正式构建中禁用后端手动触发接口。
- 不改变回复任务 `08:00-24:00` 执行窗口。
- 不改变搜索任务时间窗、职位筛选、附件优先、沟通权益停止或 30 天回访规则。
- 不把登录失效、账号替换、权益耗尽、用户主动停止等账号级或业务终态原因自动恢复。
- 不新增表、字段、索引或数据库迁移。

## 实现规则

1. 前端通过 `VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE` 显式覆盖可见性。
2. 未显式配置时，`NODE_ENV=production` 的正式构建隐藏按钮；开发和测试环境默认显示。
3. `VUE_APP_ENV=test/qa/sit/staging` 的测试部署即使使用生产构建模式也默认显示。
4. 手动按钮继续要求客户端会话可执行、BOSS 已登录、当日自动搜索完成且日计划处于可触发状态。
5. 手动入口在日计划为 `COMPLETED`、`REPLY_WAITING`，或 `STOPPED` 且错误码为 `CLIENT_CLOSED/TASK_LEASE_LOST/SESSION_SUPERSEDED` 时可用；`REPLY_RUNNING` 不重复触发。
6. `TASK_LEASE_LOST` 在前端显示“任务执行中断，可手动重试”，`CLIENT_CLOSED` 保持“客户端已关闭，可手动恢复”，历史 `SESSION_SUPERSEDED` 显示“客户端会话已重连，可手动重试”。
7. 前后端必须使用同一恢复白名单；只放开前端按钮但后端拒绝，或只放开后端但按钮仍置灰，都不算完成。
8. 正式构建只隐藏入口，不改变日计划、自动回复任务和运行状态展示。

## 验收

- [x] 开发环境展示手动触发按钮。
- [x] 正式环境默认隐藏手动触发按钮。
- [x] 测试环境可通过环境变量恢复或关闭手动触发按钮。
- [x] `COMPLETED` 和 `REPLY_WAITING` 均可手动立即触发，`REPLY_RUNNING` 不重复触发。
- [x] `STOPPED/CLIENT_CLOSED`、`STOPPED/TASK_LEASE_LOST` 和 `STOPPED/SESSION_SUPERSEDED` 均可手动触发，其他 `STOPPED` 原因继续禁用。
- [x] 租约丢失状态在设置弹窗展示中文恢复提示，不直接暴露内部错误码。
- [x] 手动按钮调用路径和校验保持原接口。
- [x] 不改变自动回复任务在正式环境的生成与调度。

## 实施结果

- 新增构建期开关解析：开发环境和非生产测试环境默认显示按钮，正式构建默认隐藏。
- `VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE` 可显式覆盖默认值，便于 QA 构建临时恢复或关闭入口。
- 自动物化开启后日计划通常停在 `REPLY_WAITING`；手动入口扩展为可在该状态立即排队，同时仍禁止在 `REPLY_RUNNING` 重复启动。
- 正式构建在日计划完成时显示“今日回复已结束”，不再展示“可手动执行”。
- 新增 `isReplyPlanRecoverableStopCode()`，统一维护 `CLIENT_CLOSED/TASK_LEASE_LOST/SESSION_SUPERSEDED` 恢复白名单。
- 设置弹窗按恢复原因展示“客户端已关闭，可手动恢复”或“任务执行中断，可手动重试”，按钮门禁与后端保持一致。
- `aiRecruitReplyTask.test.js` 24 个 Node 用例通过，目标 ESLint 和 Web build 通过。

## 影响模块

- `src/components/clients/SettingsModal.vue`
- `src/util/aiRecruitFeatureFlags.js`
- `src/util/aiRecruitReplyTask.js`
- `quasar.config.js`
- `src/util/aiRecruitFeatureFlags.test.js`
- `src/util/aiRecruitReplyTask.test.js`
