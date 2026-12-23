import test from "node:test";
import assert from "node:assert/strict";
import { resolveWeightSearch } from "./portrait/weightSearchChoice.js";

function scenario(overrides = {}) {
  const calls = [];
  const profile = { subjectId: "900", versionCode: "V1", versionStatus: "PUBLISHED" };
  const options = {
    confirmation: { id: "plan", summary: "权重合计100/90分，超出10分" },
    profile,
    current: () => true,
    choose: async () => { calls.push("choose"); return true; },
    discard: async (id) => { calls.push(id); return { weightPending: "false" }; },
    onDiscard: () => calls.push("notice"),
    refresh: async () => { calls.push("refresh"); return { profile }; },
    ...overrides
  };
  return { calls, run: () => resolveWeightSearch(options) };
}

test("继续调整或关闭弹窗不写入、不启动搜索", async () => {
  const { calls, run } = scenario({ choose: async () => false });
  assert.equal(await run(), null);
  assert.deepEqual(calls, []);
});

test("放弃只撤销指定方案并重新核对正式画像", async () => {
  const { calls, run } = scenario();
  assert.equal((await run()).versionCode, "V1");
  assert.deepEqual(calls, ["choose", "plan", "notice", "refresh"]);
});

test("方案过期、撤销失败、出现新方案及画像版本变化均中止搜索", async () => {
  for (const overrides of [
    { discard: async () => ({}) },
    { discard: async () => { throw new Error("断网"); } },
    { refresh: async () => ({ confirmation: { id: "another" } }) },
    { refresh: async () => ({ profile: { subjectId: "900", versionCode: "V2", versionStatus: "PUBLISHED" } }) }
  ]) {
    await assert.rejects(scenario(overrides).run());
  }
});

test("弹窗期间切换会话不会取消原会话方案", async () => {
  let active = true;
  const { calls, run } = scenario({ current: () => active, choose: async () => { active = false; return true; } });
  assert.equal(await run(), null);
  assert.deepEqual(calls, []);
});

test("过期方案已被后端清除，仅确认新版后复查，不再请求撤销", async () => {
  const { run, calls } = scenario({ expired: true });
  assert.equal((await run()).versionCode, "V1");
  assert.deepEqual(calls, ["choose", "refresh"]);
  const cancel = scenario({ expired: true, choose: async () => false });
  assert.equal(await cancel.run(), null);
  assert.deepEqual(cancel.calls, []);
});

test("过期后的再次确认不接受新方案、校验失败或版本变化", async () => {
  for (const next of [{ error: true }, { expired: true }, { confirmation: {} }, { profile: null }]) {
    const profile = { subjectId: "900", versionCode: "V1", versionStatus: "PUBLISHED" };
    const { run } = scenario({ expired: true, refresh: async () => ({ profile, ...next }) });
    await assert.rejects(run(), /PROFILE_CHANGED/);
  }
});
