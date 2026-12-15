import test from "node:test";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

import {
  BOSS_NAVIGATION_TARGET,
  buildBossMenuProbeScript,
  enterBossInteraction,
  findBossMainTab,
  inspectBossMenuNavigationState,
  isBossNavigationTargetUrl,
  resolveBossNavigationFallback,
} from "./automation/bossMenuNavigation.js";

test("BOSS menu navigation recognizes supported paths on zhipin hosts", () => {
  assert.equal(
    isBossNavigationTargetUrl(
      "https://www.zhipin.com/web/chat/job/list?ka=menu-manager-job",
      BOSS_NAVIGATION_TARGET.JOBS
    ),
    true
  );
  assert.equal(
    isBossNavigationTargetUrl(
      "https://www.zhipin.com/web/chat/index",
      BOSS_NAVIGATION_TARGET.CHAT
    ),
    true
  );
  assert.equal(
    isBossNavigationTargetUrl(
      "https://www.zhipin.com/web/chat/user-center/",
      BOSS_NAVIGATION_TARGET.USER_CENTER
    ),
    true
  );
  assert.equal(
    isBossNavigationTargetUrl(
      "https://example.com/web/chat/index",
      BOSS_NAVIGATION_TARGET.CHAT
    ),
    false
  );
});

test("BOSS main tab excludes candidate detail tabs and prefers boss-main", () => {
  const selected = findBossMainTab([
    {
      id: "detail",
      channel: "boss",
      role: "boss-detail",
      url: "https://www.zhipin.com/web/chat/recommend",
    },
    {
      id: "legacy-main",
      channel: "boss",
      role: "site",
      url: "https://www.zhipin.com/web/chat/job/list",
    },
    {
      id: "resident-main",
      channel: "boss",
      role: "boss-main",
      url: "https://www.zhipin.com/web/chat/job/list",
    },
  ]);

  assert.equal(selected?.id, "resident-main");
});

test("BOSS navigation readiness requires both URLs, settled DOM and selectors", () => {
  const probe = {
    href: "https://www.zhipin.com/web/chat/index",
    readyState: "complete",
    hasBody: true,
    targetFound: true,
    targetVisible: true,
    triggerFound: true,
    triggerVisible: true,
    readySelectorResults: [true],
  };
  const ready = inspectBossMenuNavigationState({
    tabUrl: "https://www.zhipin.com/web/chat/index",
    target: BOSS_NAVIGATION_TARGET.CHAT,
    probe,
  });

  assert.equal(ready.ready, true);
  assert.equal(
    inspectBossMenuNavigationState({
      tabUrl: "https://www.zhipin.com/web/chat/job/list",
      target: BOSS_NAVIGATION_TARGET.CHAT,
      probe,
    }).ready,
    false
  );
  assert.equal(
    inspectBossMenuNavigationState({
      tabUrl: "https://www.zhipin.com/web/chat/index",
      target: BOSS_NAVIGATION_TARGET.CHAT,
      probe: { ...probe, readySelectorResults: [false] },
    }).ready,
    false
  );
});

test("BOSS menu navigation uses one intermediate page for forced refresh", () => {
  assert.equal(
    resolveBossNavigationFallback(BOSS_NAVIGATION_TARGET.JOBS),
    BOSS_NAVIGATION_TARGET.CHAT
  );
  assert.equal(
    resolveBossNavigationFallback(BOSS_NAVIGATION_TARGET.CHAT),
    BOSS_NAVIGATION_TARGET.JOBS
  );
  assert.equal(
    resolveBossNavigationFallback(BOSS_NAVIGATION_TARGET.USER_CENTER),
    BOSS_NAVIGATION_TARGET.JOBS
  );
});

test("BOSS user center probe uses the top profile dropdown selectors", () => {
  const script = buildBossMenuProbeScript(BOSS_NAVIGATION_TARGET.USER_CENTER);
  assert.match(script, /nav-item\.nav-logout/);
  assert.match(script, /menu_dropdown_usecenter/);
  assert.doesNotMatch(script, /tabs\.loadUrl/);
});

test("互动页先点击左侧消息，重试时按账号布局选择可见入口", () => {
  const menu = { getBoundingClientRect: () => ({ width: 100, height: 32 }) };
  const tab = { ...menu, textContent: " 消息 " };
  tab.parentElement = { children: [tab] };
  let tabs = [tab];
  const context = {
    window: { location: new URL("https://www.zhipin.com/web/chat/interaction") },
    document: {
      querySelector: () => menu,
      querySelectorAll: () => tabs,
    },
    getComputedStyle: () => ({}),
  };
  const probe = (preferMessageTab) => runInNewContext(
    buildBossMenuProbeScript(BOSS_NAVIGATION_TARGET.CHAT, { preferMessageTab }), context
  ).targetSelector;
  assert.equal(probe(false), 'a[ka="menu-im"]');
  assert.match(probe(true), /aisort-header-tabs.*:nth-child\(1\)/);
  tabs = [];
  assert.equal(probe(true), 'a[ka="menu-im"]');
});

test("立即沟通复用互动页，优先侧栏，否则经消息页切顶部互动标签", async () => {
  for (const [start, standalone, expected] of [
    ["interaction", true, []],
    ["recommend", true, ['[data-ikz-interaction-menu="1"]']],
    ["recommend", false, ['a[ka="menu-im"]', ".aisort-header-tabs > .tab-item.tab-interaction"]],
  ]) {
    let location = new URL("https://www.zhipin.com/web/chat/" + start);
    const clicks = [];
    const element = {
      getBoundingClientRect: () => ({ width: 80, height: 30 }),
      querySelector: () => ({ textContent: "互动" }),
      setAttribute() {},
      removeAttribute() {},
    };
    const document = {
      body: {}, readyState: "complete",
      querySelector: () => element,
      querySelectorAll: () => standalone ? [element] : [],
    };
    const previous = globalThis.window;
    globalThis.window = { api: {
      tabs: { list: async () => [{ id: "boss", url: location.href, loading: false }] },
      automation: {
        evalOnTab: async ({ code }) => ({
          ok: true, result: runInNewContext(code, {
            document, window: { location }, getComputedStyle: () => ({}),
          }),
        }),
        clickOnTab: async ({ selector }) => {
          clicks.push(selector);
          location = new URL(selector.includes("menu-im") ? "index" : "interaction", location);
          return { ok: true };
        },
      },
    } };
    try {
      await enterBossInteraction("boss");
      assert.deepEqual(clicks, expected);
    } finally {
      if (previous === undefined) delete globalThis.window;
      else globalThis.window = previous;
    }
  }
});
