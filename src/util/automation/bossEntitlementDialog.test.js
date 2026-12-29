import assert from "node:assert/strict";
import test from "node:test";
import {
  BOSS_ENTITLEMENT_REQUIRED,
  classifyBossEntitlementDialog
} from "./bossEntitlementDialog.js";

test("classifies the current entitlement dialog layout", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      currentLayout: true,
      title: "查看权益不足",
      text: "当前账号今日查看权益已用完"
    }),
    "current"
  );
});

test("classifies the legacy VIP2 communication entitlement dialog", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      legacyLayout: true,
      title: "购买VIP账号",
      text: "每日沟通总量 3个 商品需付 ¥428 VIP账号"
    }),
    "legacy"
  );
});

test("does not classify ordinary attachment or publish dialogs as entitlement", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      currentLayout: true,
      title: "附件简历",
      text: "正在加载简历，请稍等"
    }),
    ""
  );
  assert.equal(
    classifyBossEntitlementDialog({
      legacyLayout: true,
      title: "发布职位",
      text: "填写职位信息"
    }),
    ""
  );
  assert.equal(BOSS_ENTITLEMENT_REQUIRED, "BOSS_ENTITLEMENT_REQUIRED");
});

test("识别查看人数和职位沟通数的付费上限提示", () => {
  assert.equal(classifyBossEntitlementDialog({
    text: "今日查看人数已达上限， 需付费购买 聊天加油包"
  }), "view-limit");
  assert.equal(classifyBossEntitlementDialog({
    text: "选择购买 该职位今日沟通数已达上限，付费解锁上限"
  }), "chat-limit");
  assert.equal(classifyBossEntitlementDialog({
    text: "选择购买 聊天加油包 商品需付"
  }), "");
});

test("权益对比表与结算文案同时出现时识别新版 VIP 购买窗", () => {
  assert.equal(classifyBossEntitlementDialog({
    text: "VIP账号 基础权益 每日主动查看 每日沟通总量 商品需付"
  }), "legacy");
  assert.equal(classifyBossEntitlementDialog({
    text: "VIP账号 基础权益 每日主动查看 每日沟通总量"
  }), "");
});

test("遮挡复查识别自身就是旧版弹窗的节点", async (t) => {
  const { probeOccludedEntitlement } = await import("./bossEntitlementDialog.js");
  const doc = {
    querySelectorAll: selector => selector === "iframe" ? [] : [dialog],
    defaultView: { getComputedStyle: () => ({ opacity: "1" }) }
  };
  const dialog = {
    ownerDocument: doc, innerText: "每日沟通总量 商品需付",
    matches: selector => selector.includes(".business-block-dialog"),
    querySelectorAll: () => [],
    querySelector: () => null, getBoundingClientRect: () => ({ width: 100, height: 80 })
  };
  let probes = 0;
  const previous = globalThis.window;
  globalThis.window = { api: { automation: { evalOnTab: ({ code }) => {
    probes++;
    return { ok: true, result: Function("document", "return " + code.trim())(doc) };
  } } } };
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  assert.equal(await probeOccludedEntitlement("tab", { code: "CARD_NOT_FOUND" }), null);
  assert.equal(probes, 0);
  assert.equal((await probeOccludedEntitlement("tab", { code: "ELEMENT_OCCLUDED" })).variant, "legacy");
});
