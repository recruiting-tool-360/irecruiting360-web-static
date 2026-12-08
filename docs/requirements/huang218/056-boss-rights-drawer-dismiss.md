# BOSS 权益抽屉左侧遮罩关闭

最后更新：2026-12-03

状态：已实现待真实 Electron/BOSS 复测

## 背景

账号权益和单个职位权益接口返回后，BOSS 会保留右侧 H5 抽屉。真实页面中抽屉由
`iframe[src*="/vip/privilege/boss"]` 或 `iframe[src*="/vip/paid_rights_use"]`
承载，抽屉左侧存在可见的 `.iframe-box-shade`。用户实际是通过点击左侧遮罩关闭抽屉。

旧采集流程只等待遮罩自然消失，或在收尾时重新进入职位列表。这样会让后续账号权益阶段被
残留遮罩阻塞，也不符合真实用户的关闭动作。

## 目标

- 账号权益和职位权益归一化成功后，分别关闭当前右侧抽屉。
- 只在抽屉左侧遮罩内部选择点击点，使用真实 CDP 鼠标事件关闭。
- 点击点必须位于抽屉左侧安全区，并由 `document.elementFromPoint` 精确命中
  `.iframe-box-shade`。
- 点击后同时确认权益 iframe 和遮罩均不可见。
- 找不到抽屉、遮罩或安全点击点时失败关闭当前权益阶段，不盲点页面内容。
- 不点击抽屉内部、顶部工具栏、职位卡片或遮罩下层元素。

## 非目标

- 不通过 Esc、URL 跳转、删除 DOM、修改样式或伪造 DOM click 关闭抽屉。
- 不修改权益接口、归一化字段、数据库表或后端契约。
- 不调整账号权益与职位权益的采集顺序。

## 实现

1. 新增 `src/util/automation/bossRightsDrawer.js`，统一识别账号权益和职位权益 iframe。
2. 读取视口、抽屉和遮罩矩形，将安全点击区限制在遮罩内部、抽屉左侧至少 12px，
   并避开遮罩边缘 8px。
3. 点击点优先靠近视口水平中心，但始终收敛到左侧安全区。
4. 使用 `automation.sendCdp` 发送 `mouseMoved -> mousePressed -> mouseReleased`
   三连，按下保持约 55ms。
5. 点击后 3 秒内轮询权益 iframe 和遮罩状态，两者都消失才算关闭成功。
6. `bossSnapshotCollector.js` 在 `purchased.normalize` 和
   `accountPrivileges.normalize` 后分别执行关闭步骤；关闭失败使对应阶段失败。

## 错误码

- `BOSS_RIGHTS_DRAWER_CLOSE_UNAVAILABLE`
- `BOSS_RIGHTS_DRAWER_PROBE_FAILED`
- `BOSS_RIGHTS_DRAWER_FRAME_NOT_FOUND`
- `BOSS_RIGHTS_DRAWER_SHADE_NOT_FOUND`
- `BOSS_RIGHTS_DRAWER_SAFE_POINT_NOT_FOUND`
- `BOSS_RIGHTS_DRAWER_REMAINS`

## 验收

- [x] 安全点始终位于抽屉左侧遮罩内部。
- [x] 没有安全区域时不发送任何 CDP 点击。
- [x] 两类权益 iframe 都纳入识别。
- [x] 使用 CDP 鼠标三连而非 DOM click。
- [x] 关闭成功必须同时确认 iframe 和遮罩消失。
- [x] 两类权益阶段在归一化后调用关闭步骤，失败时阶段失败。
- [x] 新增 5 个定向 Node 测试，全量 276 个 Node 测试通过。
- [x] 目标 ESLint、语法检查、根目录 lint 和 Web SPA build 通过。
- [ ] 在真实 Electron/BOSS 中确认账号权益和职位权益均能点击左侧遮罩关闭，后续采集不被阻塞。

## 风险与回滚

- BOSS 若调整遮罩类名、iframe URL 或抽屉布局，安全点探测会失败关闭，而不是继续盲点。
- CDP 在后台页签中的命中能力仍受 Chromium 合成状态影响；点击后必须以 DOM 消失为成功依据。
- 回滚可删除两处 `close_rights_drawer` 调用并恢复原有等待遮罩自然消失逻辑，不涉及数据迁移。

## 数据影响

不新增或修改后端接口、数据库表、字段、索引、唯一键和迁移。

## 2026-12-07 关闭超时恢复

账号和职位权益抽屉首次关闭超时后重新探测。仅在原页面仍能命中左侧遮罩时补点一次，记录两次探测和点击、轮询耗时。线上现场仍待复测。
