import test from "node:test";
import assert from "node:assert/strict";
import { bossReadinessRetryDelay, classifyBossCollectionPage, waitForBossCollectionPage } from "./automation/bossAutoCollectionReady.js";

const page = {href: "https://www.zhipin.com/web/chat/job/list", readyState: "complete", triggerVisible: true};

test("进入业务地址后仍需账号入口就绪，登录页和验证页终止等待", () => {
  assert.equal(classifyBossCollectionPage(page, false), "READY");
  assert.equal(classifyBossCollectionPage({...page, triggerVisible: false}, false), "WAITING");
  assert.equal(classifyBossCollectionPage({...page, readyState: "loading"}, false), "WAITING");
  for (const path of ["/", "/web/user/"]) {
    assert.equal(classifyBossCollectionPage({...page, href: new URL(path, page.href).href}, false), "LOGIN_REQUIRED");
  }
  assert.equal(classifyBossCollectionPage(page, true), "VERIFICATION");
});

test("迟到的页面结果不会在取消或超时后触发采集", async () => {
  for (const state of ["CANCELED", "TIMEOUT"]) {
    const controller = new AbortController();
    let deliver;
    let observed = false;
    const result = waitForBossCollectionPage(controller.signal, () => { observed = true; },
      () => new Promise(resolve => { deliver = resolve; }), 10);
    if (state === "CANCELED") controller.abort();
    assert.equal(await result, state);
    deliver({state: "READY"});
    await Promise.resolve();
    assert.equal(observed, false);
  }
});

test("页面渲染完成后才返回 READY", async () => {
  const states = ["WAITING", "READY"];
  const observed = [];
  const result = await waitForBossCollectionPage(new AbortController().signal,
    sample => observed.push(sample.state), async () => ({ state: states.shift() || "READY" }));
  assert.equal(result, "READY");
  assert.equal(observed[0], "WAITING");
  assert.ok(observed.filter(state => state === "READY").length >= 2);
});

test("启动时职位页短暂可见，重定向扫码页后不启动采集", async () => {
  const states = ["READY", "LOGIN_REQUIRED"];
  assert.equal(await waitForBossCollectionPage(new AbortController().signal, () => {},
    async () => ({ state: states.shift() })), "LOGIN_REQUIRED");
});

test("扫码页退出本次检查后继续观察；扫码后的招聘菜单可确认登录", () => {
  assert.equal(bossReadinessRetryDelay("LOGIN_REQUIRED"), 2000);
  assert.equal(bossReadinessRetryDelay("VERIFICATION"), null);
  const signedIn = { ...page, triggerVisible: false, signedInMenusVisible: true };
  assert.equal(classifyBossCollectionPage(signedIn, false), "READY");
  assert.equal(classifyBossCollectionPage(signedIn, true), "VERIFICATION");
  assert.equal(bossReadinessRetryDelay("READY"), null);
});
