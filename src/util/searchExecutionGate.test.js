import test from "node:test";
import assert from "node:assert/strict";
import { canFinishRecommendation, createSearchExecutionGate, executeSearchWhenFree } from "./searchExecutionGate.js";

test("停止后重搜等旧执行和停止清理都退出，重复唤醒合并", async () => {
  const gate = createSearchExecutionGate();
  const events = [];
  let finish, cleaned;
  const wake = () => events.push("wake");
  const running = gate.run(() => new Promise(resolve => { finish = resolve; }), wake);
  const stopping = gate.stop(() => new Promise(resolve => { cleaned = resolve; }), wake);
  await gate.run(() => events.push("duplicate"), wake);
  await gate.run(() => events.push("duplicate"), wake);
  finish();
  await running;
  assert.deepEqual(events, []);
  cleaned();
  await stopping;
  assert.deepEqual(events, ["wake"]);
  await gate.run(() => events.push("next"), wake);
  assert.deepEqual(events, ["wake", "next"]);
});

test("跳过执行必须重试并等待实际执行完成", async () => {
  let calls = 0;
  const result = await executeSearchWhenFree(
    async () => ++calls === 1 ? { status: "SKIPPED" } : { status: "SUCCESS" },
    () => false, async () => {}
  );
  assert.equal(result.status, "SUCCESS");
  assert.equal(calls, 2);
});

test("停止后不重试，持续冲突不能返回成功", async () => {
  const skip = async () => ({ status: "SKIPPED" });
  assert.equal((await executeSearchWhenFree(skip, () => true)).status, "FAILED");
  assert.equal((await executeSearchWhenFree(skip, () => false, async () => {}, 1)).status, "FAILED");
});

test("预筛和抓取未完成时，空闲时间不能触发普通成功", () => {
  for (const phase of [undefined, "FETCHING", "FETCHED", "SCORING", "FAILED"]) {
    assert.equal(canFinishRecommendation({ status: "COMPLETED" }, phase), false);
  }
  assert.equal(canFinishRecommendation({ status: "COMPLETED" }, "DONE"), true);
  assert.equal(canFinishRecommendation({ status: "STOPPED" }, "FETCHED"), true);
  assert.equal(canFinishRecommendation({ status: "FAILED" }, "FETCHED"), true);
  assert.equal(canFinishRecommendation({ status: "COMPLETED", errorCode: "RIGHTS_EXHAUSTED" }, "FAILED"), true);
});
