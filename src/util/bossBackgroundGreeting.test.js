import test from "node:test";
import assert from "node:assert/strict";
import { greetBossRecommendGeek } from "./automation/bossRecommendGreet.js";

test("搜索连续自动打招呼仅操作匹配的后台标签，成功和失败均不切换标签", async (t) => {
  const previous = globalThis.window;
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  const activate = t.mock.fn();
  const clicks = [];
  const tab = { id: "boss-bg", channel: "boss", url: "https://www.zhipin.com/web/chat/recommend" };
  const probes = [
    { cardFound: true, greetFound: true, selector: "#first" },
    {}, // 滚动
    { found: false }, // 权益弹窗
    { candidateFound: true, action: "continue", actionText: "继续沟通" },
    { cardFound: true, greetFound: true, selector: "#second" },
    {}
  ];
  globalThis.window = {
    api: {
      tabs: { list: async () => [{ id: "home", active: true }, tab], activate },
      automation: {
        evalOnTab: async ({ tabId }) => {
          assert.equal(tabId, tab.id);
          return { ok: true, result: probes.shift() };
        },
        clickOnTab: async ({ tabId, selector, requireVisible }) => {
          clicks.push([tabId, selector, requireVisible]);
          return { ok: selector === "#first" };
        }
      }
    }
  };
  const first = await greetBossRecommendGeek({ encryptGeekId: "first" });
  assert.equal(first.verificationReason, "CARD_ACTION_CHANGED_TO_CONTINUE");
  const second = await greetBossRecommendGeek({ encryptGeekId: "second" });
  assert.equal(second.code, "GREET_CLICK_FAILED");
  assert.deepEqual(clicks, [[tab.id, "#first", true], [tab.id, "#second", true]]);
  assert.equal(activate.mock.callCount(), 0);
});
