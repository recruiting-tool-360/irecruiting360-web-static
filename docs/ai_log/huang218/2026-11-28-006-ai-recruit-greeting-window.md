# AI 寻聘凌晨搜索时间窗

日期：2026-11-28

## 问题

后端已允许 `FILTER_ONLY` 搜索在凌晨执行，但桌面端执行守卫仍固定检查 `08:00-24:00`。即使任务从后端队列返回，前端也会以 `OUTSIDE_EXECUTION_WINDOW` 停止。另一个风险是任务上下文缺少 `filterMode` 时前端默认 `FILTER_ONLY`，与后端失败关闭策略不一致。

## 修改

- 上下文缺省筛选模式改为 `FILTER_AND_GREET`。
- 前端执行守卫增加 `filterMode`，仅筛选搜索使用 `00:00-24:00`，打招呼搜索和回复使用 `08:00-24:00`。
- `IndexPage.vue` 在守卫执行前从当前任务和渠道构建执行上下文。
- 手动搜索沿用后端的凌晨仅筛选许可和打招呼阻断原因，并在 08:00 边界自动刷新上下文。

## 验证

- `node --test src/util/aiRecruitTaskExecutionGuard.test.js src/util/aiRecruitTaskContext.test.js src/util/aiRecruitManualSearch.test.js`：21 个通过，0 失败。
- 目标文件 ESLint：0 error。
- `npm run lint`：0 error，保留仓库既有 1505 个 `no-console` warning。
- `npm run build`：通过；Vite 有既有 CSS/minify warning 和大 chunk warning。
- 未执行真实桌面客户端凌晨长跑和 08:00 边界联调。

## 边界

- 自动任务是否生成、跳过和永不恢复仍由 i快招后端负责。
- 前端守卫只防止客户端误执行，不能替代后端状态机。
