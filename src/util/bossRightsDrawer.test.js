import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBossRightsDrawerProbeScript,
  closeBossRightsDrawer,
  computeBossRightsDrawerDismissPoint,
} from "./automation/bossRightsDrawer.js";

test("BOSS rights drawer dismiss point stays left of the drawer and inside the shade", () => {
  const point = computeBossRightsDrawerDismissPoint({
    viewportWidth: 1420,
    viewportHeight: 900,
    drawerLeft: 1053,
    shadeLeft: 170,
    shadeTop: 45,
    shadeRight: 1420,
    shadeBottom: 900,
  });

  assert.deepEqual(point, { x: 710, y: 450 });
  assert.ok(point.x < 1053 - 12);
  assert.ok(point.x > 170);
});

test("BOSS rights drawer dismiss point fails closed without left-side shade space", () => {
  assert.equal(
    computeBossRightsDrawerDismissPoint({
      viewportWidth: 500,
      viewportHeight: 800,
      drawerLeft: 490,
      shadeLeft: 480,
      shadeTop: 0,
      shadeRight: 500,
      shadeBottom: 800,
    }),
    null
  );
});

test("BOSS rights drawer probe targets the two BOSS privilege H5 iframes", () => {
  const script = buildBossRightsDrawerProbeScript();

  assert.match(script, /vip\/paid_rights_use/);
  assert.match(script, /vip\/privilege\/boss/);
  assert.match(script, /iframe-box-shade/);
  assert.match(script, /candidate !== shade/);
});

test("BOSS rights drawer closes through trusted CDP click on the left shade", async () => {
  const probes = [
    {
      open: true,
      shadeVisible: true,
      point: { x: 720, y: 450 },
      hit: { tag: "div", className: "iframe-box-shade" },
    },
    { open: false, shadeVisible: false },
  ];
  const cdpCalls = [];
  globalThis.window = {
    api: {
      automation: {
        evalOnTab: async () => ({ ok: true, result: probes.shift() }),
        sendCdp: async (options) => {
          cdpCalls.push(options);
          return { ok: true };
        },
      },
    },
  };

  try {
    const result = await closeBossRightsDrawer("tab-boss", {
      openWaitMs: 10,
      closeTimeoutMs: 20,
      pollMs: 1,
      pressHoldMs: 1,
    });

    assert.deepEqual(result, { closed: true, point: { x: 720, y: 450 } });
    assert.deepEqual(
      cdpCalls.map((item) => item.params.type),
      ["mouseMoved", "mousePressed", "mouseReleased"]
    );
    assert.ok(cdpCalls.every((item) => item.tabId === "tab-boss"));
    assert.deepEqual(
      cdpCalls.map((item) => [item.params.x, item.params.y]),
      [
        [720, 450],
        [720, 450],
        [720, 450],
      ]
    );
  } finally {
    delete globalThis.window;
  }
});

test("BOSS rights drawer refuses to click when no safe shade point exists", async () => {
  let cdpCount = 0;
  globalThis.window = {
    api: {
      automation: {
        evalOnTab: async () => ({
          ok: true,
          result: {
            open: true,
            shadeVisible: true,
            point: null,
            hit: null,
          },
        }),
        sendCdp: async () => {
          cdpCount += 1;
          return { ok: true };
        },
      },
    },
  };

  try {
    const result = await closeBossRightsDrawer("tab-boss", {
      openWaitMs: 1,
      closeTimeoutMs: 5,
      pollMs: 1,
    });

    assert.equal(result.closed, false);
    assert.equal(result.errorCode, "BOSS_RIGHTS_DRAWER_SAFE_POINT_NOT_FOUND");
    assert.equal(cdpCount, 0);
  } finally {
    delete globalThis.window;
  }
});

for (const scenario of [
  "retry",
  "shade-only",
  "route-change",
  "cancel",
  "already-closed",
  "still-open",
]) {
  test("BOSS drawer close after timeout: " + scenario, async (t) => {
    const controller = new AbortController();
    const open = {
      open: true,
      shadeVisible: true,
      pathname: "/jobs",
      point: { x: 20, y: 30 },
      hit: { className: "iframe-box-shade" },
    };
    let probes = 0;
    const pressed = [];
    t.after(() => {
      delete globalThis.window;
    });
    globalThis.window = {
      api: {
        automation: {
          evalOnTab: async () => {
            probes++;
            let result = open;
            if (probes === 2 || probes === 4)
              await new Promise((resolve) => setTimeout(resolve, 5));
            if (probes >= 3) {
              result = { ...open, point: { x: 40, y: 30 } };
              if (scenario === "cancel") controller.abort();
              if (scenario === "route-change") result.pathname = "/elsewhere";
              if (scenario === "shade-only") result.open = false;
              if (
                scenario === "already-closed" ||
                (scenario === "retry" && probes >= 4)
              ) {
                result.open = result.shadeVisible = false;
              }
            }
            return { ok: true, result };
          },
          sendCdp: async ({ params }) => {
            if (params.type === "mousePressed") pressed.push(params.x);
            return { ok: true };
          },
        },
      },
    };
    const result = await closeBossRightsDrawer("tab", {
      pollMs: 1,
      closeTimeoutMs: 2,
      pressHoldMs: 1,
      allowedPaths: ["/jobs"],
      signal: controller.signal,
    });
    assert.equal(result.closed, ["retry", "already-closed"].includes(scenario));
    assert.deepEqual(
      pressed,
      ["retry", "still-open"].includes(scenario) ? [20, 40] : [20]
    );
  });
}
