import assert from "node:assert/strict";
import test from "node:test";
import { runtimeEvent } from "./runtimeLog.js";

test("空闲事件可无任务 ID；只把允许的元数据送入桌面桥", () => {
  const events = [];
  globalThis.window = { __IKUAIZHAO_NATIVE__: { runtimeLog: { record: async (e) => events.push(e) } } };
  try {
    runtimeEvent("collection", "snapshot", "START", { collectionId: 123, cookie: "private", account: { name: "private" } });
    runtimeEvent("reply", "candidate.action", "RESULT", { taskId: "1875", candidateIndex: 2, content: "private" });
    assert.deepEqual(events, [
      { group: "collection", step: "snapshot", phase: "START", collectionId: "123" },
      { group: "reply", step: "candidate.action", phase: "RESULT", taskId: "1875", candidateIndex: 2 }
    ]);
  } finally {
    delete globalThis.window;
  }
});

test("旧桌面壳或浏览器不影响任务", () => {
  assert.doesNotThrow(() => runtimeEvent("search", "execution", "START"));
});

test("异常仅记录类型、HTTP 状态和源码位置，剔除原始异常信息", async () => {
  const { runtimeFailure } = await import("./runtimeLog.js");
  let row;
  globalThis.window = { __IKUAIZHAO_NATIVE__: { runtimeLog: { record: async (event) => { row = event; } } } };
  try {
    const error = Object.assign(new TypeError("候选人信息"), {
      stack: "TypeError: 候选人信息\n    at fetch (https://private.example/?token=secret:42:9)",
      response: { status: 503, data: "private" }
    });
    runtimeFailure("search", "execution.aggregate", error, { taskId: "1875" });
    assert.deepEqual(row, { group: "search", step: "execution.aggregate", phase: "FAILED",
      taskId: "1875", line: 42, column: 9, httpStatus: 503, errorType: "TYPEERROR" });
  } finally {
    delete globalThis.window;
  }
});

test("任务和渠道切换后，旧操作的快照和迟到的结束事件均保持原归属", async () => {
  const { createTaskContext } = await import("../../shared/runtimeLog.mjs");
  const tasks = createTaskContext();
  tasks.update({ taskId: "10", taskChannelId: "11", step: "dispatch", phase: "ACCEPT" });
  const old = tasks.capture();
  tasks.update({ taskId: "20", taskChannelId: "21", step: "execution", phase: "START" });
  tasks.update({ ...old, step: "dispatch", phase: "END" });
  assert.deepEqual(old, { taskId: "10", taskChannelId: "11" });
  assert.deepEqual(tasks.capture(), { taskId: "20", taskChannelId: "21" });
  assert.deepEqual(tasks.capture(undefined, "11"), { taskChannelId: "11" });
  assert.ok(Object.isFrozen(old));
});

test("开发提示仅包含未注册名称，生产忽略未知字段", async (t) => {
  const { sanitizeEvent } = await import("../../shared/runtimeLog.mjs");
  const warn = t.mock.method(console, "warn", () => {});
  const event = { group: "reply", step: "test", phase: "START", unexpectedField: "private-value" };
  assert.deepEqual(sanitizeEvent(event, true), { group: "reply", step: "test", phase: "START" });
  assert.equal(sanitizeEvent({ ...event, group: "unregisteredTask" }, true), null);
  sanitizeEvent({ ...event, secondField: "private-value" });
  assert.equal(warn.mock.calls.length, 2);
  const warnings = warn.mock.calls.map(call => call.arguments.join(" ")).join(" ");
  assert.match(warnings, /unexpectedField/);
  assert.match(warnings, /unregisteredTask/);
  assert.doesNotMatch(warnings, /private-value|secondField/);
});
