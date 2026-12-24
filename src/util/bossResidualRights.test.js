import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import {
  clearResidualBossRights,
  ensureBossSnapshot,
  recoverBossRightsFailure,
} from "./automation/bossSnapshotCollector.js";
import { buildBossRightsDrawerProbeScript } from "./automation/bossRightsDrawer.js";

const account = "https://m.zhipin.com/mpa/v3/html/vip/privilege/boss?from=0";
const job = "https://m.zhipin.com/mpa/html/vip/paid_rights_use?business=9";
const page = "https://www.zhipin.com/web/chat/job/list";

function setup(t, src) {
  const state = {
    src,
    shade: Boolean(src),
    logs: [],
    mouse: [],
    probes: 0,
    controller: new AbortController(),
    location: new URL(page),
  };
  const store = {
    getters: { getChannelConf: { BOSS: { login: true } } },
    state: { BossData: {} },
    commit() {},
  };
  const element = (left) => ({
    getBoundingClientRect: () => ({
      top: 0,
      left,
      right: 1200,
      bottom: 800,
      width: 1200 - left,
      height: 800,
    }),
    contains: () => false,
  });
  const frame = { ...element(800), getAttribute: () => state.src };
  const shade = {
    ...element(0),
    tagName: "DIV",
    className: "iframe-box-shade",
  };
  const document = {
    body: { innerText: "" },
    querySelectorAll(selector) {
      if (selector.startsWith("iframe")) return state.src ? [frame] : [];
      if (selector === ".iframe-box-shade") {
        if (state.multi) return [shade, element(0)];
        return state.shade ? [shade] : [];
      }
      if (selector.includes("dialog") && state.dialog) return [element(200)];
      return [];
    },
    elementFromPoint: () => shade,
  };
  const evaluate = (code) =>
    runInNewContext(code, {
      document,
      location: state.location,
      URL,
      window: { innerWidth: 1200, innerHeight: 800 },
    });
  const previous = globalThis.window;
  t.after(() => {
    globalThis.window = previous;
  });
  globalThis.window = {
    __IKUAIZHAO_NATIVE__: {
      runtimeLog: { record: (event) => state.logs.push(event) },
    },
    api: {
      tabs: {
        list: () => [{ id: 1, channel: "boss", role: "boss-main", url: page }],
      },
      recruitBridge: { openSiteWindow() {} },
      siteNetwork: {
        waitForResponse() {
          state.listened = true;
        },
      },
      automation: {
        mouseWheel() {},
        clickOnTab() {
          state.navigated = true;
        },
        async evalOnTab({ code }) {
          state.probes++;
          return { ok: true, result: evaluate(code) };
        },
        async sendCdp({ params }) {
          state.mouse.push(params.type);
          if (params.type === "mouseMoved") state.onMove?.();
          if (params.type === "mouseReleased") {
            state.src = null;
            state.shade = false;
          }
          return { ok: true };
        },
      },
    },
  };
  state.store = store;
  state.doc = document;
  state.probe = () => evaluate(buildBossRightsDrawerProbeScript());
  state.clear = () =>
    clearResidualBossRights(
      1,
      { signal: state.controller.signal, store },
      "collection.clear_initial_rights"
    );
  return state;
}

test("无抽屉时只探测一次，立即继续", async (t) => {
  const s = setup(t, null);
  await s.clear();
  assert.equal(s.probes, 1);
  assert.deepEqual(s.mouse, []);
  assert.ok(s.logs.some((e) => e.status === "NO_DRAWER"));
});

for (const [type, src] of [
  ["ACCOUNT_RIGHTS", account],
  ["JOB_RIGHTS", job],
]) {
  test("清理并校验两类节点消失 " + type, async (t) => {
    const s = setup(t, src);
    await s.clear();
    assert.deepEqual(s.mouse, ["mouseMoved", "mousePressed", "mouseReleased"]);
    assert.ok(s.probes >= 3);
    assert.ok(s.logs.some((e) => e.phase === "CLICK" && e.state === type));
    assert.ok(s.logs.some((e) => e.status === "CLOSED"));
  });
}

test("付费链接、其他域名及查询参数中的权益路径不识别为权益", (t) => {
  const s = setup(t, null);
  s.shade = true;
  for (s.src of [
    "https://m.zhipin.com/pay?from=/vip/privilege/boss",
    "https://other.example/vip/paid_rights_use",
    account.replace("boss?", "boss-buy?"),
  ]) {
    const probe = s.probe();
    assert.equal(probe.open, false);
    assert.equal(probe.point, null);
  }
});

for (const flag of ["dialog", "multi", "verification"]) {
  test("其他弹窗或验证不点击 " + flag, async (t) => {
    const s = setup(t, job);
    if (flag === "verification")
      s.doc.body.innerText = "安全验证 点击按钮进行验证";
    else s[flag] = true;
    await assert.rejects(s.clear(), { code: "BOSS_RIGHTS_DRAWER_UNSAFE" });
    assert.deepEqual(s.mouse, []);
  });
}

for (const scenario of ["logout", "abort", "changed", "navigation"]) {
  test("移动到遮罩后环境变化不按下鼠标 " + scenario, async (t) => {
    const s = setup(t, account);
    s.onMove = () => {
      if (scenario === "abort") s.controller.abort();
      if (scenario === "logout")
        s.store.getters.getChannelConf.BOSS.login = false;
      if (scenario === "changed") s.src = job;
      if (scenario === "navigation") s.location = new URL(page + "/other");
    };
    await assert.rejects(s.clear());
    assert.deepEqual(s.mouse, ["mouseMoved"]);
  });
}

test("采集入口检测到多层遮罩时不进个人中心，也不尝试恢复职位列表", async (t) => {
  const s = setup(t, account);
  s.multi = true;
  const result = await ensureBossSnapshot(s.store, { force: true });
  assert.equal(result.error.code, "BOSS_RIGHTS_DRAWER_UNSAFE");
  assert.equal(s.listened, undefined);
  assert.equal(s.navigated, undefined);
  assert.deepEqual(s.mouse, []);
});

for (const [src, code] of [
  [account, "API_TIMEOUT"],
  [job, "API_BODY_EMPTY"],
]) {
  test("详情异常收尾清理 " + code, async (t) => {
    const s = setup(t, src);
    await recoverBossRightsFailure(
      1,
      { store: s.store },
      "purchased.clear_failed_rights",
      { code, message: "原始错误" },
      ["/web/chat/job/list"]
    );
    assert.deepEqual(s.mouse, ["mouseMoved", "mousePressed", "mouseReleased"]);
    assert.equal(s.shade, false);
    assert.equal(s.src, null);
  });
}

test("异常清理失败保留原始采集错误，不操作其他弹窗", async (t) => {
  const s = setup(t, account);
  s.dialog = true;
  const original = { code: "API_TIMEOUT", message: "原始错误" };
  await assert.rejects(
    recoverBossRightsFailure(
      1,
      { store: s.store },
      "accountPrivileges.clear_failed_rights",
      original,
      ["/web/chat/job/list"]
    ),
    original
  );
  assert.deepEqual(s.mouse, []);
  assert.ok(s.logs.some((e) => e.errorCode === "BOSS_RIGHTS_DRAWER_UNSAFE"));
});

test("仅有遮罩时不点击，也不允许进入采集", async (t) => {
  const s = setup(t, null);
  s.shade = true;
  await assert.rejects(s.clear(), {
    code: "BOSS_RIGHTS_DRAWER_FRAME_NOT_FOUND",
  });
  assert.deepEqual(s.mouse, []);
});
