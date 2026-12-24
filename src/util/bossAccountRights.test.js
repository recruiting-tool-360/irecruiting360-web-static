import test from "node:test";
import assert from "node:assert/strict";
import { openBossAccountRights } from "./automation/bossSnapshotCollector.js";

const origin = "https://www.zhipin.com";
const pathname = "/web/chat/job/list";
const bodyJson = { code: 0, zpData: {} };

function setup(t, { afterClick, onMark, drawer } = {}) {
  const state = {
    clicks: 0,
    marks: 0,
    logs: [],
    controller: new AbortController(),
  };
  const wait = new Promise((resolve) => {
    state.respond = () =>
      resolve({ ok: true, data: { status: 200, bodyJson } });
  });
  const now = Date.now;
  let offset = 0;
  t.mock.method(Date, "now", () => now() + offset);
  const previous = globalThis.window;
  t.after(() => {
    globalThis.window = previous;
  });
  globalThis.window = {
    __IKUAIZHAO_NATIVE__: { runtimeLog: { record: (e) => state.logs.push(e) } },
    api: {
      tabs: {
        list() {
          // 模拟轮询时已经过 1.5 秒，避免每条测试真实等待重试窗口。
          offset += 2000;
          return [{ id: 1, url: origin + pathname }];
        },
      },
      automation: {
        async evalOnTab({ code }) {
          if (code.includes("var targetText")) {
            state.marks++;
            onMark?.(state);
            return {
              ok: true,
              result: { found: true, selector: "entry" + state.marks },
            };
          }
          if (code.includes("var rightsSelector")) {
            return {
              ok: true,
              result: {
                origin,
                pathname,
                open: false,
                shadeVisible: false,
                ...(state.clicks ? drawer?.(state) : {}),
              },
            };
          }
          assert.match(code, /__ikzRightsHit/);
          return { ok: true, result: "LABEL_NAME_HEADER_NAV_RIGHTS" };
        },
        async clickOnTab({ selector }) {
          assert.equal(selector, "entry" + ++state.clicks);
          return afterClick?.(state) || { ok: true };
        },
      },
    },
  };
  state.run = (ms = 850) =>
    openBossAccountRights(1, wait, ms, state.controller.signal);
  return state;
}

test("权益无响应只重新定位一次，第二次点击复用原响应监听", async (t) => {
  const s = setup(t, {
    afterClick(state) {
      if (state.clicks === 2) state.respond();
    },
  });
  assert.equal((await s.run()).bodyJson, bodyJson);
  assert.equal(s.clicks, 2);
  assert.ok(s.logs.some((e) => e.state === "LABEL_NAME_HEADER_NAV_RIGHTS"));
});

test("权益响应在补点定位期间到达，不发送第二次点击", async (t) => {
  const s = setup(t, {
    onMark(state) {
      if (state.marks === 2) state.respond();
    },
  });
  assert.equal((await s.run()).bodyJson, bodyJson);
  assert.equal(s.marks, 2);
  assert.equal(s.clicks, 1);
});

test("首次返回详情，直接使用响应", async (t) => {
  const s = setup(t, {
    afterClick(state) {
      state.respond();
    },
  });
  assert.equal((await s.run()).bodyJson, bodyJson);
  assert.equal(s.clicks, 1);
});

for (const [name, probe, code, clicks] of [
  ["两次无变化", {}, "ACCOUNT_PRIVILEGES_CLICK_INEFFECTIVE", 2],
  ["抽屉已开", { open: true, shadeVisible: true }, "API_TIMEOUT", 1],
  [
    "只出现遮罩",
    { shadeVisible: true },
    "ACCOUNT_PRIVILEGES_DRAWER_NOT_OPEN",
    1,
  ],
  [
    "正常导航",
    { pathname: "/web/chat/user-center" },
    "ACCOUNT_PRIVILEGES_DRAWER_NOT_OPEN",
    1,
  ],
  [
    "误导航",
    { pathname: "/web/chat/job/creation" },
    "ACCOUNT_PRIVILEGES_ROUTE_CHANGED",
    1,
  ],
]) {
  test("账号权益诊断 " + name, async (t) => {
    const s = setup(t, { drawer: () => probe });
    await assert.rejects(s.run(), { code });
    assert.equal(s.clicks, clicks);
  });
}

test("补点前出现遮罩则取消本次点击", async (t) => {
  const s = setup(t, {
    drawer: (state) => ({ shadeVisible: state.marks === 2 }),
  });
  await assert.rejects(s.run(), { code: "ACCOUNT_PRIVILEGES_DRAWER_NOT_OPEN" });
  assert.equal(s.marks, 2);
  assert.equal(s.clicks, 1);
});

test("取消后不再点击", async (t) => {
  const s = setup(t, {
    onMark(state) {
      if (state.marks === 2) state.controller.abort();
    },
  });
  await assert.rejects(s.run(), { name: "AbortError" });
  assert.equal(s.clicks, 1);
});

test("系统休眠保留原错误，禁止补点", async (t) => {
  const s = setup(t, {
    afterClick: () => ({ ok: false, error: { code: "SYSTEM_SUSPEND" } }),
  });
  await assert.rejects(s.run(), { code: "SYSTEM_SUSPEND" });
  assert.equal(s.clicks, 1);
});
