import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { nativeSelector } from "./automation/bossNativeSelector.js";
import { performBossReplyToolbarAction } from "./automation/bossReplyScanner.js";
import { closeBossEntitlementDialog } from "./automation/bossEntitlementDialog.js";

test("回复脚本和权益弹窗不再读写定位标记或直接点击 DOM", () => {
  for (const file of [
    "bossReplyScanner",
    "bossEntitlementDialog",
    "bossNativeSelector",
  ]) {
    const source = readFileSync(
      new URL("./automation/" + file + ".js", import.meta.url),
      "utf8"
    );
    assert.doesNotMatch(
      source,
      /data-ai-recruit-|domMarker|\.(?:setAttribute|removeAttribute|click)\s*\(/
    );
  }
});

test("优先使用唯一选择器，重复节点按实时位置收窄，跨文档冲突或节点脱离时拒绝定位", (t) => {
  const original = globalThis.CSS;
  globalThis.CSS = { escape: (value) => value };
  t.after(() => {
    if (original === undefined) delete globalThis.CSS;
    else globalThis.CSS = original;
  });
  const base = ".filters > span";
  const parent = { children: [] };
  const doc = {
    querySelectorAll(selector) {
      if (selector === base) return parent.children;
      const index = Number(selector.match(/:nth-child\((\d+)\)/)?.[1]);
      return [parent.children[index - 1]];
    },
  };
  const target = {
    localName: "span",
    isConnected: true,
    ownerDocument: doc,
    parentElement: parent,
    matches: (selector) => selector === base,
  };
  parent.children.push(target);
  assert.equal(nativeSelector(target, base), base);
  parent.children.unshift({});
  assert.equal(
    nativeSelector(target, base),
    "span:nth-child(2):is(.filters > span)"
  );
  parent.children.reverse();
  assert.equal(
    nativeSelector(target, base),
    "span:nth-child(1):is(.filters > span)"
  );
  const other = { querySelectorAll: () => [{}] };
  assert.equal(nativeSelector(target, base, [other, doc]), null);
  target.isConnected = false;
  assert.equal(nativeSelector(target, base), null);
});

function bridge(t, read) {
  const previous = globalThis.window;
  const clicks = [];
  globalThis.window = {
    api: {
      automation: {
        evalOnTab: async ({ code }) => ({ ok: true, result: read(code) }),
        clickOnTab: async ({ selector, requireVisible }) => {
          assert.equal(requireVisible, true);
          clicks.push(selector);
          return { ok: true };
        },
      },
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  t.mock.method(globalThis, "setTimeout", (done) => done());
  return clicks;
}

test("工具栏和确认气泡等待后发生重排，两次点击均使用最新位置", async (t) => {
  let triggerReads = 0;
  let confirmReads = 0;
  const clicks = bridge(t, (code) => {
    if (code.includes("detectBossEntitlementDialog")) return { found: false };
    if (code.includes('const phase = "settled"')) return { settled: true };
    if (code.includes('const phase = "confirm"')) {
      return {
        found: true,
        selector: ".item:nth-child(" + ++confirmReads + ") .confirm",
      };
    }
    return {
      found: true,
      state: "AVAILABLE",
      selector: ".item:nth-child(" + ++triggerReads + ") .trigger",
    };
  });
  const result = await performBossReplyToolbarAction({
    tabId: "test",
    actionType: "REQUEST_RESUME",
  });
  assert.equal(result.status, "SUCCESS");
  assert.deepEqual(clicks, [
    ".item:nth-child(2) .trigger",
    ".item:nth-child(2) .confirm",
  ]);
});

test("权益弹窗所在文档变化后不点击旧位置", async (t) => {
  const detected = {
    found: true,
    variant: "legacy",
    foundIn: "mainFrame",
    closeSelector: ".close",
  };
  const clicks = bridge(t, () => ({ ...detected, foundIn: "iframe[0]" }));
  const result = await closeBossEntitlementDialog("test", detected);
  assert.equal(result.closed, false);
  assert.deepEqual(clicks, []);
});
