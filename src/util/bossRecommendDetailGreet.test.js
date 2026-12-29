import test from "node:test";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { createDetailGreetingBatch } from "./aiRecruitSearchGreetingRunner.js";
import { collectBossRecommendGeeks } from "./automation/bossRecommendCollect.js";
import { greetBossRecommendDetail } from "./automation/bossRecommendDetailGreet.js";

const person = { encryptGeekId: "one", candidateRef: "ref1" };
const item = { geekId: "one", status: "COLLECTED", dialogId: "resume1" };
function setup(t, overrides = {}) {
  const previous = globalThis.window;
  t.after(() => {
    globalThis.window = previous;
  });
  const events = [];
  const s = {
    events,
    probes: [{ greet: "#send" }, { contacted: true }],
    open: false,
    collected: false,
  };
  globalThis.window = {
    api: {
      tabs: {
        list: async () => [
          { id: "tab", url: "https://www.zhipin.com/web/chat/recommend" },
        ],
      },
      automation: {
        async evalOnTab({ tabId, code }) {
          assert.equal(tabId, "tab");
          let result;
          if (code.includes("detectBossEntitlementDialog"))
            result = { found: !!s.entitlement };
          else if (code.includes("probeDetailGreeting")) {
            assert.ok(code.includes('"resume1"'));
            result = s.document
              ? runInNewContext(code, {
                  document: s.document,
                  CSS: { escape: (id) => id },
                })
              : s.probes.length > 1
              ? s.probes.shift()
              : s.probes[0];
          } else if (code.includes("readBossRecommendDetailState")) {
            result = {
              detailOpen: s.open,
              ready: s.open,
              dialogId: "resume1",
              collected: s.collected,
              collectSelector: "#save",
              closeSelector: "#close",
            };
          } else if (code.includes("readBossRecommendDetailLoadingState"))
            result = { found: false };
          else if (code.includes("waitBossRecommendDetailClosed"))
            result = { closed: !s.open };
          else if (code.includes("scrollBossRecommendCard"))
            result = { ok: true, domGeekId: "one", matchBy: "id" };
          else throw new Error("unexpected probe");
          return { ok: true, result };
        },
        async clickOnTab({ selector, strictHitTest, tabId }) {
          assert.equal(tabId, "tab");
          if (selector.includes("data-geekid")) {
            s.open = true;
            events.push("open");
          } else {
            events.push(selector);
            if (selector === "#save") s.collected = true;
            if (selector === "#close") s.open = false;
            if (selector === "#ack" || selector === "#send")
              assert.equal(strictHitTest, true);
          }
          return { ok: selector !== s.failClick };
        },
      },
    },
  };
  const batch = createDetailGreetingBatch({
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: async (c) => {
      events.push("quota:" + c.candidateRef);
      return { allowed: true };
    },
    greetCandidate: (_, dialogId) =>
      greetBossRecommendDetail("tab", dialogId, () => !!s.stopped),
    reportResult: async ({ status }) => {
      events.push(status);
      return { ok: true };
    },
    onGreetingSuccess: () => {
      events.push("usage");
      return { remaining: 2 };
    },
    ...overrides,
  });
  return Object.assign(s, {
    batch,
    run: () => batch.onCollection(person, item),
  });
}

test("真实收藏编排先收藏、逐人校验、发送并上报，最后关闭，重复回调不再操作", async (t) => {
  const s = setup(t);
  const result = await collectBossRecommendGeeks("tab", [person], {
    onCollection: s.batch.onCollection,
    shouldStopCollection: s.batch.shouldStop,
  });
  assert.deepEqual(result.collectedGeekIds, ["one"]);
  await s.run();
  assert.deepEqual(s.events, [
    "open",
    "#save",
    "quota:ref1",
    "#send",
    "usage",
    "SUCCESS",
    "#close",
  ]);
});

test("仅筛选沿用原收藏关闭路径，不调用额度和打招呼", async (t) => {
  const s = setup(t, { executionContext: { filterMode: "FILTER_ONLY" } });
  await collectBossRecommendGeeks("tab", [person]);
  await s.run();
  assert.deepEqual(s.events, ["open", "#save", "#close"]);
});

test("已收藏也可发送，迟到提示只确认一次", async (t) => {
  const s = setup(t);
  const popup = { sent: true, confirm: "#ack" };
  s.probes = [
    { greet: "#send" },
    { contacted: true },
    popup,
    popup,
    { contacted: true },
  ];
  await s.batch.onCollection(person, { ...item, status: "ALREADY_COLLECTED" });
  assert.deepEqual(s.events, [
    "quota:ref1",
    "#send",
    "#ack",
    "usage",
    "SUCCESS",
  ]);
});

test("已显示继续沟通时不发、不扣、不报成功", async (t) => {
  const s = setup(t);
  s.probes = [{ contacted: true }];
  await s.run();
  assert.deepEqual(s.events, ["quota:ref1"]);
});

test("发送成功提示确认失败仍只上报一次成功并停止", async (t) => {
  const s = setup(t);
  s.probes = [{ greet: "#send" }, { sent: true, confirm: "#ack" }];
  s.failClick = "#ack";
  assert.equal((await s.run()).keepOpen, true);
  assert.equal(s.batch.stopReason.code, "GREETING_CONFIRM_FAILED");
  assert.deepEqual(s.events, [
    "quota:ref1",
    "#send",
    "#ack",
    "usage",
    "SUCCESS",
  ]);
});

test("确认超时不重发，不扣次数", async (t) => {
  const s = setup(t);
  const now = Date.now();
  let elapsed = 0;
  t.mock.method(Date, "now", () => now + (elapsed += 4000));
  s.probes = [{ greet: "#send" }];
  await s.run();
  await s.run();
  assert.deepEqual(s.events, ["quota:ref1", "#send", "FAILED"]);
});

test("额度用尽后保留本批剩余收藏，不再请求发送", async (t) => {
  const s = setup(t, { onGreetingSuccess: () => ({ remaining: 0 }) });
  await s.run();
  await s.batch.onCollection(
    { encryptGeekId: "two", candidateRef: "ref2" },
    { ...item, geekId: "two" }
  );
  assert.equal(s.batch.shouldStop(), false);
  assert.equal(s.batch.stopReason.code, "AI_COMMUNICATION_LIMIT_REACHED");
  assert.deepEqual(s.events, ["quota:ref1", "#send", "SUCCESS"]);
});

test("发送后回传失败停止批次，禁止补发", async (t) => {
  const s = setup(t, { reportResult: async () => ({ ok: false }) });
  await s.run();
  await s.run();
  assert.equal(s.batch.shouldStop(), true);
  assert.equal(s.batch.stopReason.code, "GREETING_RESULT_REPORT_FAILED");
  assert.deepEqual(s.events, ["quota:ref1", "#send", "usage"]);
});

for (const code of [
  "DETAIL_CHANGED",
  "LOGIN_EXPIRED",
  "BOSS_VERIFICATION_REQUIRED",
  "DIALOG_BLOCKED",
  "TASK_STOPPED",
  "BOSS_ENTITLEMENT_REQUIRED",
]) {
  test("发送前中断不点击 " + code, async (t) => {
    const s = setup(t);
    if (code === "TASK_STOPPED") s.stopped = true;
    else if (code === "BOSS_ENTITLEMENT_REQUIRED") s.entitlement = true;
    else s.probes = [{ code }];
    await s.run();
    assert.equal(s.batch.stopReason.code, code);
    assert.deepEqual(s.events, ["quota:ref1", "FAILED"]);
  });
}

test("收藏失败只上报失败，服务端已沟通时不发送", async (t) => {
  const s = setup(t, {
    checkGreetingQuota: async () => ({
      allowed: false,
      reasonCode: "ALREADY_COMMUNICATED",
    }),
  });
  await s.batch.onCollection(
    { encryptGeekId: "two" },
    { geekId: "two", errorCode: "COLLECT_FAILED" }
  );
  await s.run();
  assert.deepEqual(s.events, ["FAILED"]);
});

test("同一任务跨批次变更候选人引用但仍有相同卡片 ID 时不再次发送", async (t) => {
  const handledGreetingIds = new Set();
  const first = setup(t, { handledGreetingIds });
  await first.run();
  assert.deepEqual(first.events, ["quota:ref1", "#send", "usage", "SUCCESS"]);
  const second = createDetailGreetingBatch({
    handledGreetingIds,
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: async () => {
      first.events.push("duplicate");
      return { allowed: true };
    },
    greetCandidate: async () => ({ ok: true }),
    reportResult: async () => ({ ok: true }),
  });
  await second.onCollection(
    { candidateRef: "ref2", geekCard: { encryptGeekId: "rec_one~~" } },
    { ...item, geekId: "rec_one~~" }
  );
  assert.deepEqual(first.events, ["quota:ref1", "#send", "usage", "SUCCESS"]);
  assert.equal(second.stopReason, null);
});

test("额度闸门拒绝时不点击且不再为后续候选人申请额度", async (t) => {
  let checks = 0;
  const s = setup(t, {
    checkGreetingQuota: async () => {
      checks++;
      return { allowed: false, reasonCode: "AI_COMMUNICATION_LIMIT_REACHED" };
    },
  });
  await s.run();
  await s.batch.onCollection(
    { encryptGeekId: "two" },
    { ...item, geekId: "two" }
  );
  assert.equal(checks, 1);
  assert.equal(s.batch.shouldStop(), false);
  assert.deepEqual(s.events, []);
});

// 直接执行注入脚本，验证详情和新版提示位于不同文档时的选择器。
function mountDetail(s) {
  const active = '.dialog-wrap.active[data-type="boss-dialog"]';
  const resume =
    ".dialog-lib-resume.recommendV2 .lib-standard-resume.with-right-side";
  const side = resume + " .resume-right-side";
  const area = side + " .resumeGreet";
  const node = (textContent = "") => ({
    textContent,
    getBoundingClientRect: () => ({ width: 100, height: 50 }),
    ownerDocument: { defaultView: { getComputedStyle: () => ({}) } },
    getAttribute: () => null,
    querySelectorAll: () => [],
  });
  const like = {
    ...node(),
    querySelector: (sel) =>
      sel === ".like-icon-active" ? node() : node("已收藏"),
  };
  const detail = {
    ...node(),
    id: "resume1",
    querySelectorAll(selector) {
      if (selector === resume) return [node()];
      if (selector === side + " .like-icon-and-text") return [like];
      if (selector === area + " button.btn-greet" && !s.sent)
        return [node("打招呼")];
      if (selector === area + " .btn-continue-wrap button" && s.sent)
        return [node("继续沟通")];
      return [];
    },
  };
  const popup = {
    ...node(),
    id: "popup",
    querySelectorAll(selector) {
      if (selector === ":scope > .dialog-default-v2 .tip-title .title")
        return [node(s.title)];
      if (selector === ".dialog-default-v2 .buttons button.btn-v2.btn-sure-v2")
        return [node("知道了")];
      return [];
    },
  };
  const frame = {
    ...node(),
    contentDocument: {
      querySelectorAll: (sel) => (sel === active ? [detail] : []),
    },
  };
  s.document = {
    querySelectorAll(sel) {
      if (sel === "iframe") return [frame];
      if (sel === active && s.title) return [popup];
      return [];
    },
  };
  return { active, area };
}

test("在推荐 iframe 中限定已收藏的详情发送，仅确认主文档中的成功提示", async (t) => {
  const s = setup(t);
  const { active, area } = mountDetail(s);
  const clicked = [];
  window.api.automation.clickOnTab = async ({ selector, strictHitTest }) => {
    clicked.push([selector, strictHitTest]);
    if (!s.sent) {
      s.sent = true;
      s.title = "已向牛人发送招呼";
    } else s.title = "";
    return { ok: true };
  };
  await s.run();
  assert.deepEqual(clicked, [
    ["#resume1" + active + " " + area + " button.btn-greet", true],
    [
      "#popup" +
        active +
        " > .dialog-default-v2 .buttons button.btn-v2.btn-sure-v2",
      true,
    ],
  ]);
  assert.deepEqual(s.events, ["quota:ref1", "usage", "SUCCESS"]);
});
test("同样有知道了按钮的普通弹窗不能当作发送成功", async (t) => {
  const s = setup(t);
  mountDetail(s);
  s.title = "其他业务提示";
  await s.run();
  assert.equal(s.batch.stopReason.code, "DIALOG_BLOCKED");
  assert.deepEqual(s.events, ["quota:ref1", "FAILED"]);
});

test("服务端沟通权益不足时只停止发送，允许本批剩余收藏", async (t) => {
  const s = setup(t, {
    checkGreetingQuota: async () => ({
      allowed: false,
      reasonCode: "BOSS_ENTITLEMENT_REQUIRED",
    }),
  });
  await s.run();
  assert.equal(s.batch.stopReason.code, "BOSS_ENTITLEMENT_REQUIRED");
  assert.equal(s.batch.shouldStop(), false);
  assert.deepEqual(s.events, []);
});
