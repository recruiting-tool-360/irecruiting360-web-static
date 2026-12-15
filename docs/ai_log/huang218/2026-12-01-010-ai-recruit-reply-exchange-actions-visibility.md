# 2026-12-01 AI 编码日志：回复任务交换动作默认隐藏

## 任务

让桌面端与后端“默认只做固定文案和求简历”的配置保持一致，避免运行状态面板继续显示换电话和换微信待执行。

## 依据

- `aiRecruitReplyTask.js` 的后端动作缺失兜底。
- `aiRecruitRuntimeState.js` 的动作状态归一化和运行面板定义。
- 后端 `missingActions` 与 `actionState` 是动作执行和展示的权威来源。

## 改动

- 后端动作数据缺失时，默认缺失动作改为 `REPLY_MESSAGE/REQUEST_RESUME`。
- 动作状态归一化不再自动为未返回的交换动作生成 `PENDING`。
- 运行状态面板按候选人实际 `missingActions/actions` 动态展示动作定义。
- 默认只展示固定文案和求简历；后端显式返回四动作时继续展示四项。
- 补充默认两动作和显式四动作回归测试。

## 验证

```text
node --test src/util/aiRecruitReplyTask.test.js src/util/aiRecruitRuntimeState.test.js
```

结果：24 个定向用例通过，0 失败。

## 遗留

- 未部署客户端。
- 需验证默认配置下真实回复任务 SSE 候选人只展示两个动作，以及服务端开启交换动作后恢复四项展示。
- 本次不修改后端接口字段、数据库结构、脚本执行逻辑或任务状态机。
