import test from "node:test";
import assert from "node:assert/strict";
import { createBossCollectionAuthorization } from "./bossCollectionAuthorization.js";

const valid = { hasToken: true, expired: false };
const expired = { hasToken: true, expired: true };

test("授权未完成、接口异常、缺少令牌、过期或无会话时均不可自动采集", async () => {
  let eligible = false;
  let status = valid;
  const gate = createBossCollectionAuthorization({
    eligible: () => eligible,
    readStatus: () => {
      if (status === null) throw new Error("ipc");
      return status;
    },
    onChange: assert.fail
  });
  assert.equal(await gate.verify(), false);
  eligible = true;
  for (status of [null, undefined, expired, { hasToken: false, expired: false },
    { ...valid, expireAt: Date.now() + 1000 }]) {
    const pending = gate.verify();
    assert.equal(gate.ready(), false);
    assert.equal(await pending, false);
  }
  gate.stop();
});

test("授权恢复后多个并发校验只触发一次，失败后旧令牌返回无效", async () => {
  const events = [];
  let finish;
  const gate = createBossCollectionAuthorization({
    eligible: () => true,
    readStatus: () => new Promise(resolve => { finish = resolve; }),
    onChange: value => events.push(value)
  });
  const old = gate.verify();
  await Promise.resolve();
  const late = finish;
  gate.invalidate();
  const renewed = gate.verify();
  assert.equal(gate.verify(), renewed);
  await Promise.resolve();
  finish(valid);
  assert.equal(await renewed, true);
  late(expired);
  assert.equal(await old, false);
  assert.equal(gate.ready(), true);
  const next = gate.verify();
  await Promise.resolve();
  finish(valid);
  await next;
  assert.deepEqual(events, [true]);
  gate.stop();
  assert.equal(await gate.verify(), false);
});

test("采集中令牌到期立即失效，恢复后重新开放，卸载后忽略迟到校验", async t => {
  let now = 1000;
  let callback;
  let status = { ...valid, expireAt: 32000 };
  const events = [];
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "setTimeout", (fn, ms) => {
    assert.equal(ms, 1000);
    callback = fn;
  });
  const gate = createBossCollectionAuthorization({
    eligible: () => true, readStatus: () => status, onChange: value => events.push(value)
  });
  await gate.verify();
  now = 2000;
  status = expired;
  callback();
  assert.equal(gate.ready(), false);
  await gate.verify();
  status = valid;
  await gate.verify();
  const last = gate.verify();
  gate.stop();
  assert.equal(await last, false);
  assert.deepEqual(events, [true, false, true, false]);
});
