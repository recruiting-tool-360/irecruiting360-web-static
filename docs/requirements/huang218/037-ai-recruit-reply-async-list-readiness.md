# AI 寻聘回复任务候选人列表异步就绪

最后更新：2026-12-02

状态：已实现待真机复测

## 背景

回复任务触发后，桌面端已经导航到 BOSS 消息页并完成职位和“未读”筛选，但仍可能以以下错误结束：

```text
BOSS_REPLY_CHAT_PAGE_NOT_READY
扫描前未找到 BOSS 候选人列表容器 .user-list
```

实际页面此时已经展示候选人列表。BOSS 在切换“未读”后会短暂卸载并重新挂载 `.user-list`，原逻辑固定等待 300ms 后只检查一次 DOM，正好落在列表重挂载窗口内，导致误判页面未就绪。

## 目标

- 激活“未读”后等待候选人列表真实挂载，不能因短暂重挂载立即失败。
- 同时识别 `.user-container .user-list` 和 `.user-list`，不依赖动态 `d-c` 属性。
- 就绪条件仍要求 BOSS 页签真实 URL、页面 URL、页签 loading、聊天壳层、“未读”激活状态和列表容器同时满足。
- 列表已挂载但没有候选人卡片时，继续按真实“无未读”处理。
- 等待预算结束后仍未就绪，继续失败关闭并以 `BOSS_REPLY_CHAT_PAGE_NOT_READY` 返回。
- 回复任务继续使用 `background: true`，不激活或切换到 BOSS 页签。

## 非目标

- 不修改回复扫描接口、候选人动作、附件截图、评分或导入协议。
- 不修改数据库表、字段、索引或迁移。
- 不把“页面未就绪”降级为空扫描完成。
- 不依赖候选人卡片数量判断列表是否挂载。

## 实现方案

1. 新增候选人列表综合就绪判断，输入页签 URL、页面 URL、loading、聊天壳层、列表容器和未读筛选状态。
2. `bossReplyScanner` 点击“未读”后在约 5 秒内等待筛选重新进入 active，再在约 10 秒内每 250ms 检查候选人列表是否挂载。
3. 页面脚本统一从 `.user-container .user-list` 或 `.user-list` 查找列表根节点，再从根节点查找 `.geek-item[data-id]`。
4. 扫描和候选人定位都使用同一列表根节点语义，不再硬编码 `.user-list .geek-item[data-id]`。
5. 等待期间捕获页面脚本瞬态错误、页签 loading、URL 不匹配、聊天壳层缺失、未读状态回退和列表重挂载诊断。
6. 超时日志和错误对象携带最后诊断，最终 `finish` 仍返回稳定的 `BOSS_REPLY_CHAT_PAGE_NOT_READY`。

## 验收

- [x] 未读筛选激活后列表短暂消失并重新挂载时，扫描继续等待。
- [x] `.user-container .user-list` 与 `.user-list` 均可作为候选人列表根节点。
- [x] 列表挂载但没有候选人卡片时，不被误判为页面未就绪。
- [x] 错误 URL、未读筛选未激活或列表等待超时仍失败关闭。
- [x] 扫描候选人时只依赖列表根节点和稳定 `data-id`，不使用动态 `d-c` 属性。
- [x] 回复任务仍使用 `background: true`，不自动切换 BOSS 页签。

## 验证

- `node --test --test-concurrency=1 src/util/aiRecruitReplyTask.test.js`：20 个用例通过。
- `node --test --test-concurrency=1 src/util/*.test.js`：246 个用例通过，0 fail。
- 目标文件 ESLint 通过。
- 根目录 `npm run lint -- --no-fix` 通过，保留仓库既有 warning。
- `npm run build` 成功，保留仓库既有 CSS、browserslist 和大 chunk warning。
- `cd electron && npm run typecheck` 通过。

## 未验证

- 尚未重启或部署桌面端，在真实 BOSS 消息页复测“未读”切换后的列表重挂载、弱网和列表挂载但无候选人的场景。

## 影响模块

- `src/util/aiRecruitReplyTask.js`
- `src/util/aiRecruitReplyTask.test.js`
- `src/util/automation/bossReplyScanner.js`

## 回滚

- 回滚前端自动化改动即可恢复固定 300ms 后单次检查的旧行为，不涉及数据迁移或后端协议回滚。
