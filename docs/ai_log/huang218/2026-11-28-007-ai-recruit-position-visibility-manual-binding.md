# 2026-11-28-007 AI 寻聘职位可见性与手动搜索关联

## 用户问题

1. 招聘侧只有四个职位同时开启职位画像和 AI 寻聘，但 i快招左侧仍展示仅开启职位画像的职位。
2. 招聘侧已把前端开发职位关联到 BOSS 产品经理职位，手动打开卡片时没有默认选中原关联；修改关联时也没有排除已被其他系统职位占用的 BOSS 职位。

## 根因

- 左侧列表只检查 `jobProfileEnabled`，没有使用招聘接口新增的 `aiRecruitEnabled`。
- 两个职位配置卡原先只在客户端会话 `READY/BUSY` 后读取 `manual-search-context`，因此 `SSO_AUTHENTICATED` 阶段拿不到原绑定。
- 招聘侧虽然有渠道职位唯一占用校验，但只会在保存时返回冲突，桌面端下拉没有提前过滤其他职位的有效绑定。
- 职位画像卡点击函数已有执行前校验，但底部搜索按钮的禁用状态尚未包含“选中项必须等于已保存绑定”。

## 实现

- `src/util/applicationPositions.js`、`src/layouts/menu/LeftMenu.vue` 统一使用“在招 + 职位画像开启 + AI 寻聘开启”的左侧职位过滤规则。
- `src/api/aiRecruit/ManualSearchApi.js` 增加 `displayOnly` 请求；严格和展示请求分别合并并发调用。
- `src/util/aiRecruitManualSearch.js` 增加展示请求判定、原关联账号校验和渠道职位占用过滤。
- `AIProfileActionPanel.vue`、`RetryConfigCard.vue` 在展示阶段回显原关联，过滤占用职位，并在用户选择后立即调用招聘绑定接口。
- 搜索按钮和点击处理同时要求上下文 `ready`、绑定 `ACTIVE`、选中职位等于招聘侧已接受职位。
- 后端由 `manual-search-context?displayOnly=true` 返回未就绪展示上下文和 `bindingLocks`；默认严格上下文和任务创建门禁保持不变。

## 验证

```bash
node --test src/util/applicationPositions.test.js src/util/aiRecruitManualSearch.test.js
npx eslint src/util/applicationPositions.js \
  src/util/applicationPositions.test.js \
  src/util/aiRecruitManualSearch.js \
  src/util/aiRecruitManualSearch.test.js \
  src/api/aiRecruit/ManualSearchApi.js \
  src/layouts/menu/LeftMenu.vue \
  src/components/clients/AIProfileActionPanel.vue \
  src/components/clients/RetryConfigCard.vue
git diff --check
```

结果：定向 Node 测试 19 个通过，0 失败；目标文件 ESLint 和差异检查通过。按用户约定未执行 build、未部署测试环境，真实 SSO 首次登录和双招聘职位改绑联调待验证。

## 决策边界

- 展示态只用于回显和下拉过滤，不能创建搜索任务。
- 改绑在选择后立即保存，搜索只确认已保存关联仍为 `ACTIVE`；不在点击搜索时静默修改招聘关联。
- 当前职位自己的绑定不进入占用集合；账号、公司不一致的原绑定只作为失效历史展示。
