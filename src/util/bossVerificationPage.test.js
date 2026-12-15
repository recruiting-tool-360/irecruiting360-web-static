import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { isBossVerificationDocument, monitorBossVerification } from "./automation/bossVerificationPage.js";

function detect(text, frames = []) {
  const document = { body: { innerText: text }, querySelectorAll: () => frames };
  return runInNewContext(`(${isBossVerificationDocument.toString()})()`, { document });
}

test("识别 BOSS 安全验证页并排除普通安全验证入口", () => {
  assert.equal(detect("安全验证\n为了您的帐户安全，请完成以下验证"), true);
  assert.equal(detect("安全验证 点击按钮进行验证"), true);
  assert.equal(detect("账号设置 安全验证"), false);
  const frame = { getBoundingClientRect: () => ({height: 400}), contentDocument: { body: {innerText: "安全验证 点击按钮进行验证"} } };
  assert.equal(detect("BOSS", [frame]), true);
});

test("采集开始后跳转验证页时只通知一次", async () => {
  let count = 0;
  let resolve;
  const detected = new Promise(done => { resolve = done; });
  const monitor = monitorBossVerification(async () => ++count === 2, resolve);
  await monitor.start();
  await detected;
  monitor.stop();
  assert.equal(count, 2);
});

test("停止检测后忽略在途探测结果", async () => {
  let resolve;
  const probe = new Promise(done => { resolve = done; });
  const monitor = monitorBossVerification(() => probe, () => assert.fail("采集已结束"));
  const pending = monitor.start();
  monitor.stop();
  resolve(true);
  await pending;
});

test("验证页上开始采集直接失败，保留验证页且后续自动触发不重复遮挡", async () => {
  const { ensureBossSnapshot } = await import("./automation/bossSnapshotCollector.js");
  const tab = { id: "boss", channel: "boss", role: "boss-main", url: "https://www.zhipin.com/" };
  const previous = globalThis.window;
  const state = { BossData: {} };
  const store = {
    state, getters: { getChannelConf: { BOSS: { login: true } } },
    commit(type, value) {
      if (type === "failBossSnapshotCollection") state.BossData.lastError = value;
    },
  };
  let probes = 0;
  let clicks = 0;
  let overlays = 0;
  globalThis.window = { api: {
    recruitBridge: { openSiteWindow() {} }, siteNetwork: { waitForResponse() {} },
    tabs: { list: async () => [tab] },
    automation: {
      evalOnTab: async () => { probes++; return { ok: true, result: true }; },
      mouseWheel() {}, clickOnTab() { clicks++; }, showOverlay() { overlays++; },
    },
  } };
  try {
    for (const reason of ["boss_login_auto", "boss_login_auto", "settings_manual_collection"]) {
      const result = await ensureBossSnapshot(store, { force: true, reason });
      assert.equal(result.error.code, "BOSS_VERIFICATION_REQUIRED");
    }
    assert.equal(probes, 2);
    assert.equal(clicks, 0);
    assert.equal(overlays, 0);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
