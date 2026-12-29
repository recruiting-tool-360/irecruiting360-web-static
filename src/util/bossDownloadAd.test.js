import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { dismissBossDownloadAd } from "./automation/bossDownloadAd.js";
import { navigateSnapshotMenu } from "./automation/bossSnapshotCollector.js";

function setup(t) {
  const s = {
    text: "立即下载",
    image: true,
    checks: 0,
    delayClose: 0,
    maskStyle: {},
    actions: [],
    states: [],
    controller: new AbortController(),
    url: "https://www.zhipin.com/web/chat/index",
  };
  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });
  const mask = {
    matches: () => false,
    getBoundingClientRect: () =>
      rect(s.maskLeft ?? 0, s.maskTop ?? 0, 1280, 780),
  };
  const root = {
    setAttribute(name, token) {
      assert.equal(name, "data-ikz-download-root");
      s.rootToken = token;
      s.marked = true;
    },
    removeAttribute() {
      s.marked = false;
    },
    querySelectorAll(selector) {
      assert.match(selector, /boss-layer__wrapper/);
      s.checks++;
      return s.checks <= s.maskChecks ? [mask] : [];
    },
  };
  const close = {
    querySelector: (selector) => selector === "i.icon-close" && !s.noIcon,
    removeAttribute() {},
    getBoundingClientRect: () => rect(988, 150, 22, 22),
    closest: () => s.link,
    contains: (el) => el === close,
    setAttribute: (name, token) => {
      assert.equal(name, "data-ikz-download-close");
      s.closeToken = token;
    },
  };
  const body = {
    get textContent() {
      return s.text;
    },
    get innerText() {
      return s.text;
    },
  };
  const box = {
    parentElement: root,
    querySelector: (selector) =>
      ["img.bosszp-bg", "a.bosszp-btn"].includes(selector) && !s.incomplete,
    get innerText() {
      return s.text;
    },
    getBoundingClientRect: () => rect(264, 145, 752, 570),
    querySelectorAll(selector) {
      assert.equal(selector, ":scope > .boss-popup__close");
      if (s.noClose || s.delayClose-- > 0) return [];
      return s.twoButtons ? [close, close] : [close];
    },
  };
  const document = {
    body,
    querySelector: (selector) =>
      selector.includes("download-root") && s.marked ? root : null,
    querySelectorAll: (selector) => {
      if (selector === "iframe") return [];
      assert.equal(
        selector,
        '.dialog-wrap.active[data-type="boss-dialog"] > .dialog-bosszp-download'
      );
      if (!s.image) return [];
      return s.duplicate ? [box, box] : [box];
    },
    elementFromPoint: () => (s.occluded ? null : close),
  };
  const previous = globalThis.window;
  t.after(() => {
    globalThis.window = previous;
  });
  globalThis.window = {
    api: {
      tabs: { list: () => [{ id: 1, url: s.url }] },
      automation: {
        async evalOnTab({ code }) {
          if (code.includes("readySelectorResults")) {
            return {
              ok: true,
              result: {
                href: s.url,
                readyState: "complete",
                hasBody: true,
                targetFound: true,
                targetVisible: true,
                targetSelector: "menu",
                readySelectorResults: [true, true],
              },
            };
          }
          const result = runInNewContext(code, {
            document,
            location: new URL(s.url),
            innerWidth: 1280,
            innerHeight: 780,
            getComputedStyle: (el) => (el === mask ? s.maskStyle : {}),
          });
          if (s.abort) s.controller.abort();
          return { ok: true, result };
        },
        async clickOnTab({ selector, strictHitTest, requireVisible }) {
          if (selector === "menu") {
            s.actions.push("menu");
            if (s.image || s.otherDialog)
              return { ok: false, error: { code: "ELEMENT_OCCLUDED" } };
            s.url = "https://www.zhipin.com/web/chat/user-center";
            return { ok: true };
          }
          assert.ok(s.rootToken && s.marked);
          assert.equal(s.closeToken, s.rootToken);
          assert.equal(
            selector,
            `.dialog-wrap.active[data-type="boss-dialog"][data-ikz-download-root="${s.rootToken}"] > .dialog-bosszp-download > .boss-popup__close[data-ikz-download-close="${s.closeToken}"]`
          );
          assert.equal(strictHitTest, true);
          assert.equal(requireVisible, true);
          if (s.reuseClose) {
            s.actions.push("target-changed");
            return { ok: false, error: { code: "ELEMENT_NOT_FOUND" } };
          }
          s.actions.push("close");
          if (s.unstable)
            return { ok: false, error: { code: "ELEMENT_NOT_STABLE" } };
          if (!s.stuck) s.image = false;
          return { ok: true };
        },
      },
    },
  };
  s.dismiss = () =>
    dismissBossDownloadAd(
      1,
      s.controller.signal,
      (state) => s.states.push(state),
      s.timeout ?? 450
    );
  return s;
}

test("首登下载推广只点击右上角关闭并确认消失", async (t) => {
  const s = setup(t);
  assert.equal(await s.dismiss(), true);
  assert.equal(await s.dismiss(), false);
  assert.deepEqual(s.actions, ["close"]);
  assert.deepEqual(s.states, ["READY", "CLOSED"]);
});

test("旧广告标题和功能文案无专属 DOM 时不搜索任何关闭按钮", async (t) => {
  const s = setup(t);
  s.image = false;
  s.text =
    "BOSS直聘 Mac 客户端 快速启动，一键登录 消息通知，快人一步 保持在线，提高活跃 立即下载";
  assert.equal(await s.dismiss(), false);
  assert.deepEqual(s.actions, []);
  assert.deepEqual(s.states, []);
});

test("专属 DOM 不依赖下载按钮文案", async (t) => {
  const s = setup(t);
  s.text = "";
  assert.equal(await s.dismiss(), true);
});

test("导航期间弹出广告，关闭后重新进入个人中心", async (t) => {
  const s = setup(t);
  await navigateSnapshotMenu(1, "userCenter", {
    signal: s.controller.signal,
    timeoutMs: 600,
  });
  assert.deepEqual(s.actions, ["menu", "close", "menu"]);
});

test("下载广告内出现支付提示时不点击", async (t) => {
  const s = setup(t);
  s.text += " 确认支付";
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_BLOCKED" });
  assert.deepEqual(s.actions, []);
});

test("非广告业务弹窗遮挡菜单时保留原导航错误", async (t) => {
  const s = setup(t);
  s.image = false;
  s.otherDialog = true;
  await assert.rejects(
    navigateSnapshotMenu(1, "userCenter", {
      signal: s.controller.signal,
      timeoutMs: 600,
    }),
    { code: "ELEMENT_OCCLUDED" }
  );
  assert.deepEqual(s.actions, ["menu"]);
});

test("点击无效不重复点击", async (t) => {
  const s = setup(t);
  s.stuck = true;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_REMAINS" });
  assert.deepEqual(s.actions, ["close"]);
});

test("纯图片首登广告关闭后等待所属遮罩消失并连续确认两次", async (t) => {
  const s = setup(t);
  s.maskChecks = 1;
  assert.equal(await s.dismiss(), true);
  assert.deepEqual(s.actions, ["close"]);
  assert.equal(s.checks, 3);
  assert.equal(s.marked, false);
});

test("广告按钮延迟出现后只点击一次", async (t) => {
  const s = setup(t);
  s.delayClose = 1;
  assert.equal(await s.dismiss(), true);
  assert.deepEqual(s.actions, ["close"]);
});

for (const flag of [
  "twoButtons",
  "noClose",
  "occluded",
  "noIcon",
  "incomplete",
  "duplicate",
  "link",
]) {
  test("图片广告无法唯一安全定位时停止 " + flag, async (t) => {
    const s = setup(t);
    s[flag] = true;
    await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_BLOCKED" });
    assert.deepEqual(s.actions, []);
  });
}

test("图片消失但原遮罩未退场时超时停止", async (t) => {
  const s = setup(t);
  s.maskChecks = Infinity;
  s.timeout = 150;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_REMAINS" });
  assert.deepEqual(s.actions, ["close"]);
  assert.equal(s.marked, false);
});

test("图片广告遇到验证或取消时不点击并清理标记", async (t) => {
  const s = setup(t);
  s.text += " 安全验证 点击按钮进行验证";
  await assert.rejects(s.dismiss(), { code: "BOSS_VERIFICATION_REQUIRED" });
  s.text = "立即下载";
  s.abort = true;
  await assert.rejects(s.dismiss(), { name: "AbortError" });
  assert.equal(s.marked, false);
  assert.deepEqual(s.actions, []);
});

test("透明遮罩仍拦截点击时不放行", async (t) => {
  const s = setup(t);
  s.maskChecks = Infinity;
  s.maskStyle = { opacity: "0", pointerEvents: "auto" };
  s.timeout = 150;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_REMAINS" });
  assert.deepEqual(s.states, ["READY"]);
  assert.deepEqual(s.actions, ["close"]);
});

for (const style of [
  { opacity: "0", pointerEvents: "none" },
  { display: "none" },
  { visibility: "hidden" },
]) {
  test(
    "原遮罩不再拦截时连续两次确认后放行 " + JSON.stringify(style),
    async (t) => {
      const s = setup(t);
      s.maskChecks = Infinity;
      s.maskStyle = style;
      assert.equal(await s.dismiss(), true);
      assert.equal(s.checks, 2);
      assert.deepEqual(s.states, ["READY", "CLOSED"]);
    }
  );
}

test("透明遮罩重新拦截时重置连续确认次数", async (t) => {
  const s = setup(t);
  s.maskChecks = Infinity;
  s.timeout = 1500;
  s.maskStyle = {
    opacity: "0",
    get pointerEvents() {
      return s.checks === 2 ? "auto" : "none";
    },
  };
  assert.equal(await s.dismiss(), true);
  assert.equal(s.checks, 4);
  assert.deepEqual(s.actions, ["close"]);
});

test("广告关闭严格命中校验失败，清理标记且不补点或重试菜单", async (t) => {
  const s = setup(t);
  s.unstable = true;
  await assert.rejects(
    navigateSnapshotMenu(1, "userCenter", {
      signal: s.controller.signal,
      timeoutMs: 600,
    }),
    { code: "BOSS_DOWNLOAD_AD_CLICK_FAILED" }
  );
  assert.deepEqual(s.actions, ["menu", "close"]);
  assert.equal(s.marked, false);
  assert.equal(s.image, true);
});

for (const [left, top] of [
  [-1280, 0],
  [1280, 0],
  [0, -780],
  [0, 780],
]) {
  test("遮罩完全移出视口后连续两次确认放行 " + [left, top], async (t) => {
    const s = setup(t);
    s.maskChecks = Infinity;
    s.maskLeft = left;
    s.maskTop = top;
    assert.equal(await s.dismiss(), true);
    assert.equal(s.checks, 2);
    assert.deepEqual(s.actions, ["close"]);
  });
}

test("透明遮罩仍有一个像素在视口内时不提前放行", async (t) => {
  const s = setup(t);
  s.maskChecks = Infinity;
  s.maskLeft = 1279;
  s.maskStyle = { opacity: "0", pointerEvents: "auto" };
  s.timeout = 150;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_REMAINS" });
  assert.deepEqual(s.states, ["READY"]);
});

test("遮罩移出视口后仅补一次原菜单导航", async (t) => {
  const s = setup(t);
  s.maskChecks = Infinity;
  s.maskLeft = 1408;
  await navigateSnapshotMenu(1, "userCenter", {
    signal: s.controller.signal,
    timeoutMs: 600,
  });
  assert.deepEqual(s.actions, ["menu", "close", "menu"]);
  assert.equal(s.checks, 2);
});

test("其他弹窗复用关闭节点，专属选择器失效后不回退到单独标记", async (t) => {
  const s = setup(t);
  s.reuseClose = true;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_CLICK_FAILED" });
  assert.deepEqual(s.actions, ["target-changed"]);
  assert.deepEqual(s.states, ["READY"]);
  assert.equal(s.marked, false);
});
