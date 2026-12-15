# 2026-11-27-005 手动搜索上下文请求时机修复

## 用户问题

客户端已连接且 BOSS 已登录，但 `GET /ai-recruit/client/manual-search-context` 返回：

```json
{
  "data": null,
  "success": "fail",
  "errorCode": "USER_001",
  "errorMessage": "CLIENT_SESSION_NOT_READY: 客户端会话未就绪或 BOSS 尚未登录"
}
```

控制台一次出现十余次相同请求。

## 根因

- 后端接口只接受当前招聘用户、招聘企业和 BOSS 渠道下进入 `READY/BUSY` 的客户端会话，并要求会话已有渠道账号和 BOSS 公司身份。
- `READY` 由招聘侧 `EXECUTION_CONTEXT_PUBLISHED` 和日计划服务推进，不由 BOSS 页面登录、`session/open` 或心跳在线直接得到。
- 前端职位画像卡在 `MainLayout` 建立客户端会话期间立即请求上下文；聊天历史中的多张卡片形成请求扇出。
- `AIProfileActionPanel.vue` 未判断 `disabled`，已执行任务后的只读画像卡仍请求。
- `RetryConfigCard.vue` 未判断 `actionExecuted`，已启动的配置卡仍请求。
- 后端把“没有会话”“会话未到 READY/BUSY”和“渠道身份未同步”统一描述为“BOSS 尚未登录”，诊断信息失真。

## 实现

- `aiRecruitManualSearch.js` 新增 `isManualSearchClientSessionReady()` 和 `shouldLoadManualSearchContext()`，统一约束桌面模式、卡片可编辑、上下文 ID 和 `READY/BUSY` 状态。
- `AIProfileActionPanel.vue` 只在卡片可编辑且客户端可执行时读取上下文；历史只读卡跳过，并在状态或可编辑性恢复后自动读取。
- `RetryConfigCard.vue` 对 `actionExecuted=true` 的卡片跳过上下文读取。
- `ManualSearchApi.js` 对相同 `headcountId + chatId` 的并发请求执行 single-flight；改绑后的强制刷新仍可绕过。
- 会话未就绪时展示“客户端会话正在建立”，不先发请求制造错误。
- 上下文标识切换时递增请求序号并清空旧上下文，避免旧响应覆盖新职位。
- i快招后端保持 `READY/BUSY` 门禁，错误文案细分为未找到会话、具体生命周期状态和渠道身份未同步。

## 验证

```bash
node --test src/util/aiRecruitManualSearch.test.js
node --test src/util/*.test.js
npx eslint src/components/clients/AIProfileActionPanel.vue \
  src/components/clients/RetryConfigCard.vue \
  src/util/aiRecruitManualSearch.js \
  src/util/aiRecruitManualSearch.test.js
```

结果：定向 8/8、全量 136/136，ESLint 通过。

```bash
mvn -o -pl :ihire-solution-start -am \
  -Dtest=AiRecruitManualSearchContextServiceImplTest \
  -Dsurefire.failIfNoSpecifiedTests=false \
  -Dmaven.test.failure.ignore=false test
```

结果：10/10 通过，0 failure、0 error、0 skipped。

按用户约定未执行 build、未重启客户端，也未完成真实测试环境联调。
