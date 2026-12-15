# 2026-11-28 BOSS 权益点击穿透保护

## 背景

用户手动采集 BOSS 权益时，产品经理卡片的“剩余权益”菜单消失后，BOSS 页面进入了机械工程师编辑页：

```text
https://www.zhipin.com/web/chat/job/edit?encryptId=9c8dd754b4f7beef0nx_2ty4F1pV&jobCreateSource=0&enterSource=6
```

截图中的菜单纵向覆盖机械工程师卡片，路由 ID 与机械工程师一致。阶段状态显示账号和完整职位成功，`purchasedJobPrivileges/accountPrivileges` 失败；旧逻辑会形成最新的账号、职位和上一轮权益混合的 `PARTIAL` 快照。

## 根因

1. “剩余权益”定位后固定等待 220ms，菜单可能在等待期间因 hover、滚动或 BOSS 重绘消失。
2. CDP 点击只在 `mousePressed` 前检查一次命中，`mouseReleased` 无条件发到同一坐标，形成点击穿透。
3. 购买阶段离开职位列表后仍继续账号权益阶段，产生连带失败。
4. 全量快照门禁没有要求 `snapshotStatus=SUCCESS`，`PARTIAL` 混合值存在上报风险。

## 实现

- `electron/src/main/cdpInputDispatcher.ts` 新增 `strictHitTest`。严格模式要求按下前等待目标稳定并命中，并在按住期间重新查询；目标仅发生动画位移时跟随新中心再次校验，目标消失、命中变化或持续无法稳定时返回 `ELEMENT_CHANGED_BEFORE_RELEASE`，不发送正常 mouseUp。
- `electron/src/main/index.ts`、`electron/src/preload/index.ts` 和 `electron/src/preload/index.d.ts` 贯通严格点击参数。
- `bossSnapshotCollector.js` 对“剩余权益”启用严格点击，移除固定 220ms 等待；动作节点增加连接状态、display、visibility、opacity、pointer-events 和 `checkVisibility` 判断。
- 购买权益点击后立即检查 `/web/chat/job/list`，离开该路由时失败并跳过账号权益阶段。
- `aiRecruitChannelSyncPolicy.js` 新增全量快照纯函数门禁，要求登录、账号、公司、完整职位、账号权益和 `snapshotStatus=SUCCESS` 同时满足；自动采集只在 `SUCCESS` 后建立可上报快照上下文。

## 验证

- `node --test src/util/bossJobActionTarget.test.js src/util/aiRecruitChannelSyncPolicy.test.js`：25/25 通过。
- `node --test src/util/*.test.js`：161/161 通过。
- 目标文件 ESLint：通过。
- Electron `npm run typecheck`：通过。
- 目标 JavaScript `node --check`：通过。
- `git diff --check`：通过。
- 按用户要求未执行 build。

## 真机复测修正

首批复测返回：

```text
ELEMENT_CHANGED_BEFORE_RELEASE
target moved from (1207.484375,388) to (1173.7061157226562,413.81507873535156)
```

路由仍停留在职位列表，证明安全取消生效，没有再次穿透。该位移来自同一个“剩余权益”节点的菜单动画，不是目标替换。严格点击因此调整为：

1. 鼠标移入后最多采样 4 次，等待目标在按下前稳定；持续不稳定返回 `ELEMENT_NOT_STABLE`。
2. 按住后如果同一标记节点移动，将按下状态的鼠标移动到新中心，等待 40ms 后用 `elementFromPoint` 再次校验。
3. 最多跟随 4 次；确认新中心仍精确命中该节点后才发送正常 mouseUp。
4. 目标消失、遮挡或持续移动仍安全取消，保持点击穿透保护。

## 边界

- Electron 主进程已修改，必须完整重启客户端才能加载严格点击协议。
- 严格模式在后台页签无法取得明确命中时会失败关闭；这是有意的安全取舍，不能直接回退为向原坐标无条件释放。
- 本地单测不能替代真实 BOSS 菜单的长时间复测，仍需确认点击正常时 `paid/detail` 成功、`snapshotStatus=SUCCESS`，异常时停留在职位列表或由收尾逻辑恢复。
