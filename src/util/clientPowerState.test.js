import test from "node:test";
import assert from "node:assert/strict";
import { beginPowerRecovery, finishPowerRecovery, powerBlocksTasks, powerGeneration, suspendTasks } from "./clientPowerState.js";

test("休眠阻止新任务，重复唤醒和上一轮恢复不能提前放行", () => {
  assert.equal(powerBlocksTasks(), false);
  assert.equal(beginPowerRecovery(), false);
  assert.equal(suspendTasks(), true);
  const first = powerGeneration();
  assert.equal(suspendTasks(), false);
  assert.equal(beginPowerRecovery(), true);
  assert.equal(powerBlocksTasks(), true);
  assert.equal(beginPowerRecovery(), false);
  assert.equal(suspendTasks(), true);
  finishPowerRecovery(first);
  assert.equal(powerBlocksTasks(), true);
  assert.equal(beginPowerRecovery(), true);
  finishPowerRecovery(powerGeneration());
  assert.equal(powerBlocksTasks(), false);
});

test("恢复窗口只暂存新会话的派发，二次休眠使暂存事件失效", async () => {
  const { expectPowerHeartbeat, pendingPowerHeartbeat } = await import("./clientPowerState.js");
  suspendTasks();
  beginPowerRecovery();
  expectPowerHeartbeat("new-session");
  assert.equal(pendingPowerHeartbeat("old-session"), null);
  const pending = pendingPowerHeartbeat("new-session");
  suspendTasks();
  assert.equal(await pending, false);
  beginPowerRecovery();
  expectPowerHeartbeat("next-session");
  const next = pendingPowerHeartbeat("next-session");
  finishPowerRecovery(powerGeneration());
  assert.equal(await next, true);
});
