# BOSS 权益抽屉左侧遮罩关闭日志

日期：2026-12-03

维护者：huang218

需求：[056-boss-rights-drawer-dismiss.md](../../requirements/huang218/056-boss-rights-drawer-dismiss.md)

## 背景

账号权益和职位权益接口返回后，右侧 H5 抽屉仍保持打开。用户提供的截图确认，关闭动作是
点击抽屉左侧的 `.iframe-box-shade` 遮罩，而不是抽屉内部关闭按钮或顶部工具栏。

## 实现

新增 `src/util/automation/bossRightsDrawer.js`：

- 同时识别 `iframe[src*="/vip/paid_rights_use"]` 和
  `iframe[src*="/vip/privilege/boss"]`。
- 只接受可见、非零尺寸、非隐藏且可交互的 iframe 和遮罩。
- 安全点必须位于遮罩内部、抽屉左侧至少 12px，并避开遮罩边缘。
- 用 `elementFromPoint` 精确确认命中遮罩后才通过现有 `automation.sendCdp`
  发送真实鼠标三连。
- 点击后轮询 iframe 与遮罩，两者全部消失才返回成功。
- 无安全点、状态探测失败或关闭超时均返回稳定错误码，不进行坐标回退。

`src/util/automation/bossSnapshotCollector.js`：

- `purchased.normalize` 后调用 `purchased.close_rights_drawer`。
- `accountPrivileges.normalize` 后调用
  `accountPrivileges.close_rights_drawer`。
- 关闭失败直接让当前权益阶段失败，由采集器执行既有页面恢复。

未修改 Electron 主进程。现有 `automation.sendCdp` 已允许受限的
`Input.dispatchMouseEvent`，本功能没有扩大 IPC 或 CDP 命令白名单。

## 验证

```bash
node --test src/util/*.test.js
npx eslint src/util/automation/bossRightsDrawer.js src/util/bossRightsDrawer.test.js src/util/automation/bossSnapshotCollector.js
node --check src/util/automation/bossRightsDrawer.js
node --check src/util/automation/bossSnapshotCollector.js
npm run lint
npm run build
git diff --check
```

结果：

- 全量 276 个 Node 测试通过，0 fail。
- 新增权益抽屉定向测试 5 个通过。
- 目标 ESLint 和三个文件语法检查通过。
- 根目录 lint 0 error，保留仓库既有 1558 个 warning。
- Web SPA build 成功，保留既有 CSS、browserslist 和大 chunk warning。
- `git diff --check` 在收尾验证中执行。

## 未验证

- 尚未在真实 Electron/BOSS 中分别打开账号权益和单个职位权益抽屉，确认左侧遮罩点击关闭。
- 尚未验证关闭后账号权益阶段不再遇到 `BOSS_PAGE_OCCLUDED`，以及完整采集链路继续成功。
- 本地测试不能替代真实 BOSS 遮罩层级、iframe URL 和后台页签 CDP 命中验证。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。
