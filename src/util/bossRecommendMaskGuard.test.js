import test from "node:test";
import assert from "node:assert/strict";

import {
  isBossRecommendVipMaskOcclusion,
  runBossRecommendClickWithVipMaskGuard,
  waitForBossRecommendVipMaskClear
} from "./automation/bossRecommendMaskGuard.js";

test("detects only vip-mask CDP occlusion errors", () => {
  assert.equal(
    isBossRecommendVipMaskOcclusion({
      code: "ELEMENT_OCCLUDED",
      message: "element is covered; hit=div.vip-mask"
    }),
    true
  );
  assert.equal(
    isBossRecommendVipMaskOcclusion({
      code: "ELEMENT_OCCLUDED",
      message: "element is covered; hit=div.loading-mask"
    }),
    false
  );
  assert.equal(
    isBossRecommendVipMaskOcclusion({
      code: "ELEMENT_NOT_STABLE",
      message: "div.vip-mask"
    }),
    false
  );
});

test("waits for a visible vip-mask to clear before allowing a click", async () => {
  const originalWindow = globalThis.window;
  let calls = 0;
  globalThis.window = {
    api: {
      automation: {
        async evalOnTab() {
          calls += 1;
          return calls === 1
            ? {
                ok: true,
                result: {
                  found: true,
                  className: "vip-mask",
                  foundIn: "mainFrame"
                }
              }
            : { ok: true, result: { found: false } };
        }
      }
    }
  };

  try {
    const result = await waitForBossRecommendVipMaskClear("tab-1", {
      timeoutMs: 50,
      pollMs: 20
    });
    assert.equal(result.ok, true);
    assert.equal(result.mask, null);
    assert.equal(calls >= 2, true);
  } finally {
    globalThis.window = originalWindow;
  }
});

test("retries once after CDP reports vip-mask occlusion", async () => {
  const originalWindow = globalThis.window;
  let clickCalls = 0;
  globalThis.window = {
    api: {
      automation: {
        async evalOnTab() {
          return { ok: true, result: { found: false } };
        }
      }
    }
  };

  try {
    const result = await runBossRecommendClickWithVipMaskGuard(
      "tab-1",
      async () => {
        clickCalls += 1;
        if (clickCalls === 1) {
          return {
            ok: false,
            error: {
              code: "ELEMENT_OCCLUDED",
              message: "element is covered; hit=div.vip-mask"
            }
          };
        }
        return { ok: true, data: { x: 10, y: 20 } };
      }
    );

    assert.equal(result.ok, true);
    assert.equal(clickCalls, 2);
  } finally {
    globalThis.window = originalWindow;
  }
});
