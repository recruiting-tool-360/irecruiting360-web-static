# AI 寻聘回复任务交换动作默认隐藏

最后更新：2026-12-01

状态：已实现待联调

## 背景

后端回复任务现在默认只要求固定文案和求简历，换电话、换微信通过系统配置关闭。桌面端原逻辑在没有动作状态时会回退生成四个 `PENDING` 动作，运行面板也固定展示四项，导致界面表现为仍等待交换动作，与服务端实际缺失动作不一致。

## 目标

- 无后端动作数据时，只默认展示固定文案和求简历。
- 后端返回几个动作就展示几个，不再为未返回的交换动作补 `PENDING`。
- 后端显式开启交换动作并返回四个状态时，仍完整展示四项。
- 不修改请求、任务状态机、BOSS RPA、附件、评分、导入和回访逻辑。
- 不新增前端持久化字段或后端表结构。

## 实现规则

1. `normalizeMissingActions` 的后端数据缺失兜底改为 `REPLY_MESSAGE/REQUEST_RESUME`。
2. `normalizeReplyActionState` 只为后端实际返回的动作生成状态，不再自动补交换动作。
3. `replyActionDefinitions(candidate)` 按当前候选人的 `missingActions` 和 `actions` 动态选择展示定义。
4. 没有动作数据时只返回固定文案和求简历两个定义，避免新任务首屏出现交换动作。
5. 后端返回旧四动作或通过环境变量开启四动作时，运行面板继续展示四个动作。

## 验收

- [x] 无后端动作时默认只有固定文案和求简历。
- [x] 后端只返回两个动作时不展示换电话、换微信。
- [x] 后端返回四个动作时仍展示四项。
- [x] 不改变动作执行顺序、附件优先、评分、导入和待回访。
- [x] 不修改后端接口字段和数据库结构。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitRuntimeState.js`
- `src/components/clients/AiRecruitRuntimePanel.vue`
- 对应 Node 测试

## 验证

- `aiRecruitReplyTask.test.js` 和 `aiRecruitRuntimeState.test.js` 共 24 个定向用例通过。
- 覆盖默认两动作、四动作动态展示和未返回动作不生成状态。
- 未部署客户端，未验证真实回复任务 SSE 和运行状态面板长跑。
