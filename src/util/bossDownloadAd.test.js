import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { dismissBossDownloadAd } from "./automation/bossDownloadAd.js";
import { navigateSnapshotMenu } from "./automation/bossSnapshotCollector.js";

function setup(t) {
  const s = {
    text: "BOSS直聘 Mac 客户端 内测名额限量发放中 快速启动，一键登录 消息通知，快人一步 保持在线，提高活跃 立即下载",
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
  const close = {
    getBoundingClientRect: () => rect(988, 150, 22, 22),
    closest: () => s.link,
    contains: (el) => el === close,
    setAttribute: (name, token) => {
      s.selector = "[" + name + '="' + token + '"]';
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
    parentElement: body,
    get innerText() {
      return s.text;
    },
    getBoundingClientRect: () => rect(264, 145, 752, 570),
    querySelectorAll: () => (s.noClose ? [] : [close]),
    matches: () => true,
  };
  const button = {
    getBoundingClientRect: () =>
      s.sidebar ? rect(20, 730, 110, 32) : rect(480, 637, 320, 48),
    parentElement: box,
  };
  const document = {
    body,
    querySelectorAll: () => [],
    elementFromPoint: () => (s.occluded ? null : close),
    createTreeWalker() {
      let node = { parentElement: button, nodeValue: "立即下载" };
      return {
        nextNode() {
          const current = node;
          node = null;
          return current;
        },
      };
    },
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
            getComputedStyle: () => ({}),
          });
          if (s.abort) s.controller.abort();
          return { ok: true, result };
        },
        async clickOnTab({ selector }) {
          if (selector === "menu") {
            s.actions.push("menu");
            if (s.text)
              return { ok: false, error: { code: "ELEMENT_OCCLUDED" } };
            s.url = "https://www.zhipin.com/web/chat/user-center";
            return { ok: true };
          }
          assert.equal(selector, s.selector);
          s.actions.push("close");
          if (!s.stuck) s.text = "";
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
      150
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

test("标题为图片时用多个功能文案识别", async (t) => {
  const s = setup(t);
  s.text = "快速启动，一键登录 消息通知，快人一步 立即下载";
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

test("侧栏、付费和普通下载不点击", async (t) => {
  const s = setup(t);
  s.sidebar = true;
  assert.equal(await s.dismiss(), false);
  s.sidebar = false;
  s.text += " 确认支付";
  assert.equal(await s.dismiss(), false);
  s.text = "文件已生成 立即下载";
  assert.equal(await s.dismiss(), false);
  assert.deepEqual(s.actions, []);
});

for (const flag of ["noClose", "occluded", "link"]) {
  test("无安全关闭点不点击 " + flag, async (t) => {
    const s = setup(t);
    s[flag] = true;
    await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_BLOCKED" });
    assert.deepEqual(s.actions, []);
  });
}
test("验证页和取消均不点击", async (t) => {
  const s = setup(t);
  s.text += " 安全验证 点击按钮进行验证";
  await assert.rejects(s.dismiss(), { code: "BOSS_VERIFICATION_REQUIRED" });
  s.abort = true;
  await assert.rejects(s.dismiss(), { name: "AbortError" });
  assert.deepEqual(s.actions, []);
});
test("点击无效不重复点击", async (t) => {
  const s = setup(t);
  s.stuck = true;
  await assert.rejects(s.dismiss(), { code: "BOSS_DOWNLOAD_AD_REMAINS" });
  assert.deepEqual(s.actions, ["close"]);
});
