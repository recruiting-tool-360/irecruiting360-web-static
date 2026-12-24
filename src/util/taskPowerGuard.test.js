import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "vuex";
import { nextTick } from "vue";
import { watchTaskPower } from "./taskPowerGuard.js";
import { sanitizeEvent } from "../../shared/runtimeLog.mjs";

test("只保护本地执行，停止、租约丢失、退出均释放，旧壳可跳过", async () => {
  const store = createStore({ state: {
    AiRecruitClient: { clientSessionId: "session", sessionEpoch: 1, currentTaskId: "1", taskLeaseState: "ACTIVE" },
    SearchTasks: { runningTaskId: null, userStoppedTaskIds: {} }
  } });
  const { AiRecruitClient: client, SearchTasks: search } = store.state;
  const calls = [];
  assert.equal(watchTaskPower(store, {}), null);
  const guard = watchTaskPower(store, { syncTaskActive: value => calls.push(value) });
  search.runningTaskId = 1;
  await nextTick();
  guard.refresh();
  search.userStoppedTaskIds["1"] = true;
  await nextTick();
  client.currentTaskId = "2";
  client.replyRun = { state: "RUNNING", taskId: "2" };
  await nextTick();
  client.taskLeaseState = "LOST";
  await nextTick();
  client.taskLeaseState = "ACTIVE";
  await nextTick();
  client.recruitAuthFailure = { code: "INVALID" };
  await nextTick();
  assert.deepEqual(calls, [false, true, true, false, true, false, true, false]);
  guard.stop();
  client.recruitAuthFailure = null;
  await nextTick();
  assert.equal(calls.at(-1), false);
});

test("诊断字段仅允许对应事件的非负整数和布尔值", () => {
  const power = { group: "client", step: "power.guard", phase: "CHECK", mainLagMs: 32, onBattery: true, homeThrottled: false };
  const health = { group: "session", step: "heartbeat.health", phase: "CHECK", webLagMs: 20, heartbeatPending: true, healthyAgeMs: 10000 };
  assert.deepEqual(sanitizeEvent({ ...power, windowFocused: "true", webLagMs: 1 }), power);
  assert.deepEqual(sanitizeEvent({ ...health, tokenReadMs: -3, onBattery: true }), health);
});
