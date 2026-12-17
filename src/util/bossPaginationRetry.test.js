import test from "node:test";
import assert from "node:assert/strict";
import { triggerJobListNextPage } from "./automation/bossSnapshotCollector.js";
import { sanitizeEvent } from "../../shared/runtimeLog.mjs";

for (const persistent of [false, true]) {
  test(persistent ? "持续遮挡最多等待五秒" : "分页稳定后点击，遮挡解除后重新定位", async (t) => {
    let now = 0;
    let probes = 0;
    const clicks = [];
    const logs = [];
    t.mock.method(Date, "now", () => now);
    t.mock.method(globalThis, "setTimeout", (fn, ms) => {
      now += ms;
      fn();
    });
    const original = globalThis.window;
    t.after(() => { globalThis.window = original; });
    globalThis.window = {
      __IKUAIZHAO_NATIVE__: { runtimeLog: { record: row => logs.push(row) } },
      api: { automation: {
        evalOnTab: async () => ({
          ok: true,
          result: { found: true, visible: true, page: 5, x: Math.min(++probes, 2), selector: "#next" + probes },
        }),
        clickOnTab: async ({ selector }) => {
          clicks.push([now, selector]);
          if (!persistent && clicks.length === 2) return { ok: true };
          return { ok: false, error: {
            code: "ELEMENT_OCCLUDED",
            message: 'hit=div.boss-layer__wrapper text="加载中 13812345678"',
          } };
        },
      } },
    };
    const action = triggerJobListNextPage("tab");
    if (persistent) {
      await assert.rejects(action, { code: "ELEMENT_OCCLUDED" });
      assert.equal(now, 5300);
      assert.equal(clicks.length, 10);
    } else {
      await action;
      assert.deepEqual(clicks, [[300, "#next3"], [800, "#next4"]]);
    }
    const row = sanitizeEvent(logs.find(item => item.step === "jobs.next_page_occluded"));
    assert.equal(row.blockerClass, "boss-layer__wrapper");
    assert.equal(row.blockerText, "加载中");
    assert.equal(row.page, 5);
  });
}
