import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

import {
  buildBossPaginationProbeScript,
  buildBossPaginationScrollIntoViewScript,
  buildBossPageOverlayProbeScript,
  buildBossSnapshotLogPayload,
  buildFindBossJobOperationTriggerScript,
  buildFindJobActionNearTitleScript,
  buildFindTextTargetScript,
  findBossPurchasedJobTargets,
  findBossPurchasedJobTrigger,
  findBossRightsJobTargets,
  getBossPaginationScrollAction,
  hoverBossTabPoint,
  isBossChatPath,
  isBossChatPathIn,
  isBossJobListUrl,
  resolveBossPurchasedJobTriggerOnPage,
  shouldRetryBossPurchasedJobPrivileges,
} from "./automation/bossSnapshotCollector.js";

class FakeElement {
  constructor(tagName, text = "", options = {}) {
    this.tagName = tagName.toUpperCase();
    this.textContent = text;
    this.innerText = text;
    this.className = options.className || "";
    this.attributes = new Map(Object.entries(options.attributes || {}));
    this.rect = options.rect || { width: 100, height: 24 };
    this.children = [];
    this.parentElement = null;
  }

  append(...children) {
    for (const child of children) {
      child.parentElement = this;
      this.children.push(child);
    }
    return this;
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  getBoundingClientRect() {
    const left = Number(this.rect.left) || 0;
    const top = Number(this.rect.top) || 0;
    return {
      ...this.rect,
      x: left,
      y: top,
      left,
      top,
      right: left + this.rect.width,
      bottom: top + this.rect.height,
    };
  }

  scrollIntoView() {}

  querySelectorAll(selector) {
    const parts = selector.split(",").map((part) => part.trim());
    return descendantsOf(this).filter((element) =>
      parts.some((part) => matchesSelector(element, part))
    );
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

test("rights targets include open purchased and account-pool jobs only", () => {
  const jobs = [
    {
      externalJobId: "purchased-open",
      normalizedJobStatus: "OPEN",
      rightsSource: "PURCHASED",
    },
    {
      externalJobId: "account-pool-open",
      normalizedJobStatus: "OPEN",
      rightsSource: "ACCOUNT_POOL",
    },
    {
      externalJobId: "purchased-open-2",
      normalizedJobStatus: "OPEN",
      rightsSource: "PURCHASED",
    },
    {
      externalJobId: "purchased-closed",
      normalizedJobStatus: "NOT_OPEN",
      rightsSource: "PURCHASED",
    },
    {
      externalJobId: "unknown-open",
      normalizedJobStatus: "OPEN",
      rightsSource: "UNKNOWN",
    },
  ];

  assert.deepEqual(
    findBossRightsJobTargets(jobs).map((job) => job.externalJobId),
    ["purchased-open", "account-pool-open", "purchased-open-2"]
  );
  assert.deepEqual(
    findBossPurchasedJobTargets(jobs).map((job) => job.externalJobId),
    ["purchased-open", "purchased-open-2"]
  );
  assert.equal(
    findBossPurchasedJobTrigger(jobs)?.externalJobId,
    "purchased-open"
  );
});

test("purchased privileges trigger once across paginated job pages", () => {
  const pages = [
    [
      {
        externalJobId: "account-pool-page-1",
        normalizedJobStatus: "OPEN",
        rightsSource: "ACCOUNT_POOL",
      },
    ],
    [
      {
        externalJobId: "purchased-closed-page-2",
        normalizedJobStatus: "NOT_OPEN",
        rightsSource: "PURCHASED",
      },
    ],
    [
      {
        externalJobId: "purchased-page-3",
        normalizedJobStatus: "OPEN",
        rightsSource: "PURCHASED",
      },
      {
        externalJobId: "purchased-page-3-second",
        normalizedJobStatus: "OPEN",
        rightsSource: "PURCHASED",
      },
    ],
    [
      {
        externalJobId: "purchased-page-4",
        normalizedJobStatus: "OPEN",
        rightsSource: "PURCHASED",
      },
    ],
  ];
  const triggers = [];
  let purchasedCollected = false;
  for (const pageJobs of pages) {
    const trigger = resolveBossPurchasedJobTriggerOnPage(
      pageJobs,
      purchasedCollected
    );
    if (trigger) {
      triggers.push(trigger.externalJobId);
      purchasedCollected = true;
    }
  }

  assert.deepEqual(triggers, ["purchased-page-3"]);
});

test("purchased privileges retry only safe same-page UI and click failures", () => {
  for (const code of [
    "ELEMENT_NOT_STABLE",
    "ELEMENT_CHANGED_BEFORE_RELEASE",
    "ELEMENT_HIT_TEST_UNAVAILABLE",
    "ELEMENT_OCCLUDED",
    "ELEMENT_NOT_FOUND",
    "JOB_OPERATION_CLICK_FAILED",
    "JOB_ACTION_NOT_FOUND",
    "JOB_HOVER_FAILED",
  ]) {
    assert.equal(
      shouldRetryBossPurchasedJobPrivileges({ code }),
      true,
      `${code} should be retryable`
    );
  }
});

test("purchased privileges retry classifies normalized codes and rejects unsafe failures", () => {
  assert.equal(
    shouldRetryBossPurchasedJobPrivileges({
      code: " purchased-privileges-route-changed ",
    }),
    false
  );
  for (const code of [
    "PURCHASED_PRIVILEGES_TARGET_INVALID",
    "API_BODY_EMPTY",
    "API_HTTP_ERROR",
    "API_TIMEOUT",
    "MISSING_ZP_DATA",
    "COLLECTION_ABORTED",
  ]) {
    assert.equal(
      shouldRetryBossPurchasedJobPrivileges({ code }),
      false,
      `${code} should not be retryable`
    );
  }
  assert.equal(shouldRetryBossPurchasedJobPrivileges(null), false);
});

test("complete snapshot log keeps raw account jobs and privileges together", () => {
  const payload = buildBossSnapshotLogPayload({
    account: {
      externalUserId: "535435066",
      displayName: "黄佳豪",
      externalCompanyId: "company-123",
      externalCompanyName: "示例公司",
      brandId: "brand-123",
      brandName: "示例品牌",
      userTitle: "招聘负责人",
      capturedAt: 100,
    },
    jobs: [
      {
        externalJobId: "57eabc123",
        encryptJobId: "57eabc123",
        encryptId: "57eabc123",
        jobName: "后端开发工程师",
        rightsSource: "ACCOUNT_POOL",
        rightsH5Url: "https://www.zhipin.com/web/chat?token=secret",
      },
    ],
    accountPrivileges: {
      capturedAt: 200,
      items: [{ countType: 1, name: "今日查看权益消耗" }],
    },
    purchasedJobPrivileges: [
      {
        positionName: "前端开发工程师",
        jobDetailUrl: "https://www.zhipin.com/job/detail?token=secret",
      },
    ],
    jobsComplete: false,
    totalSize: 40,
    snapshotStatus: "PARTIAL",
    snapshotVersion: 1,
  });

  assert.equal(payload.account.externalUserId, "535435066");
  assert.equal(payload.account.displayName, "黄佳豪");
  assert.equal(payload.jobs[0].jobName, "后端开发工程师");
  assert.equal(payload.jobs[0].externalJobId, "57eabc123");
  assert.equal(
    payload.jobs[0].rightsH5Url,
    "https://www.zhipin.com/web/chat?token=secret"
  );
  assert.equal(payload.accountPrivileges.items[0].name, "今日查看权益消耗");
  assert.equal(
    payload.purchasedJobPrivileges[0].positionName,
    "前端开发工程师"
  );
  assert.equal(payload.totalSize, 40);
  assert.equal(payload.snapshotStatus, "PARTIAL");
});

function descendantsOf(element) {
  const result = [];
  for (const child of element.children) {
    result.push(child, ...descendantsOf(child));
  }
  return result;
}

function createBossPaginationDom({
  disabled = false,
  disabledClass = false,
  ariaDisabled = false,
  buttonTop = 50,
} = {}) {
  const attributes = new Map([["part", "next"]]);
  if (ariaDisabled) attributes.set("aria-disabled", "true");
  let currentTop = buttonTop;
  const nextButton = {
    className: disabledClass
      ? "pagination__arrow pagination__arrow--disabled"
      : "pagination__arrow",
    disabled,
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getBoundingClientRect() {
      return {
        left: 100,
        top: currentTop,
        width: 20,
        height: 20,
        right: 120,
        bottom: currentTop + 20,
      };
    },
    scrollIntoView() {
      currentTop = 50;
    },
  };
  const shadowRoot = {
    querySelectorAll(selector) {
      return selector === "button" ||
        selector === 'button[part~="next"]' ||
        selector.startsWith("[data-")
        ? [nextButton]
        : [];
    },
    querySelector(selector) {
      return selector === ".pagination__item--active"
        ? { textContent: "1", innerText: "1" }
        : null;
    },
  };
  const paginationHost = {
    shadowRoot,
    getAttribute(name) {
      return name === "page" ? "1" : null;
    },
  };
  const total = {
    textContent: "共 63 个职位 每页 20 个",
    innerText: "共 63 个职位 每页 20 个",
  };
  const frameDocument = {
    querySelectorAll(selector) {
      if (selector === "iframe") return [];
      if (selector === "bzl-pagination") return [paginationHost];
      return [];
    },
    querySelector(selector) {
      return selector === ".page-content .total-num" ||
        selector === ".total-num"
        ? total
        : null;
    },
  };
  const frameWindow = {
    frameElement: {
      getBoundingClientRect() {
        return { left: 240, top: 80, width: 1000, height: 700 };
      },
    },
    location: { href: "https://www.zhipin.com/web/chat/job/list-frame" },
  };
  const window = { innerWidth: 1280, innerHeight: 800 };
  frameWindow.parent = window;
  const iframe = {
    contentDocument: frameDocument,
    contentWindow: frameWindow,
  };
  const document = {
    querySelectorAll(selector) {
      return selector === "iframe" ? [iframe] : [];
    },
  };
  return { attributes, document, nextButton, window };
}

function matchesSelector(element, selector) {
  if (selector === "iframe") return false;
  if (selector.startsWith("#")) {
    return element.attributes.get("id") === selector.slice(1);
  }
  if (selector.startsWith(".")) {
    return element.className.split(/\s+/).includes(selector.slice(1));
  }
  if (selector.startsWith("[")) {
    const match = selector.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
    if (!match) return false;
    if (!element.attributes.has(match[1])) return false;
    return match[2] == null || element.attributes.get(match[1]) === match[2];
  }
  return selector === element.tagName.toLowerCase();
}

function createDocument(card) {
  return {
    querySelectorAll(selector) {
      if (selector === "iframe") return [];
      const descendants = descendantsOf(card);
      if (selector.startsWith("[")) {
        return descendants.filter((element) =>
          selector
            .slice(1, -1)
            .split("],[")
            .some((name) => element.attributes.has(name.replace(/^\\[|\\]$/g, "")))
        );
      }
      return descendants.filter((element) =>
        selector
          .split(",")
          .map((part) => part.trim())
          .some((part) => matchesSelector(element, part))
      );
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
  };
}

function createBossJobDom() {
  const title = new FakeElement("div", "产品经理", { className: "job-name" });
  const action = new FakeElement("li", "剩余权益");
  const popover = new FakeElement("bzl-popover", "", {
    className: "operate-popover",
    rect: { width: 10, height: 10 },
  }).append(action);
  const moreOperate = new FakeElement("div", "", {
    className: "more-operate",
    rect: { width: 20, height: 20 },
  }).append(popover);
  const wrapper = new FakeElement("div", "", {
    className: "job-operate-wrapper",
  }).append(moreOperate);
  const operation = new FakeElement("div", "", {
    className: "operation-container",
  }).append(wrapper);
  const card = new FakeElement("li", "", {
    className: "job-item-container",
  }).append(title, operation);
  return { card, action, trigger: moreOperate };
}

test("pagination probe finds enabled next button in same-origin iframe shadow root", () => {
  const { attributes, document, window } = createBossPaginationDom();
  const script = buildBossPaginationProbeScript({
    attr: "data-test-next-page",
    token: "next-token",
  });

  const result = vm.runInNewContext(script, { document, window });

  assert.equal(result.found, true);
  assert.equal(result.disabled, false);
  assert.equal(result.visible, true);
  assert.equal(result.page, 1);
  assert.equal(result.totalSize, 63);
  assert.equal(result.pageSize, 20);
  assert.equal(result.x, 350);
  assert.equal(result.y, 140);
  assert.equal(result.scrollX, 740);
  assert.equal(result.scrollY, 430);
  assert.equal(result.viewportHeight, 800);
  assert.equal(
    result.frameSrc,
    "https://www.zhipin.com/web/chat/job/list-frame"
  );
  assert.equal(attributes.get("data-test-next-page"), "next-token");
  assert.equal(
    result.selector,
    'bzl-pagination >>> [data-test-next-page="next-token"]'
  );
});

test("pagination probe identifies an offscreen button and calculates a downward scroll", () => {
  const { document, window } = createBossPaginationDom({ buttonTop: 2617 });
  const script = buildBossPaginationProbeScript({
    attr: "data-test-next-page",
    token: "offscreen-token",
  });

  const result = vm.runInNewContext(script, { document, window });
  const action = getBossPaginationScrollAction(result);

  assert.equal(result.found, true);
  assert.equal(result.visible, false);
  assert.equal(result.y, 2707);
  assert.deepEqual(action, { x: 740, y: 430, deltaY: 1200 });
});

test("pagination scrollIntoView moves an offscreen next button into view", () => {
  const { document, window } = createBossPaginationDom({ buttonTop: 2617 });
  const probe = vm.runInNewContext(
    buildBossPaginationProbeScript({
      attr: "data-test-next-page",
      token: "scroll-token",
    }),
    { document, window }
  );
  const scrollScript = buildBossPaginationScrollIntoViewScript({
    selector: probe.selector,
  });
  const result = vm.runInNewContext(scrollScript, { document, window });

  assert.equal(result.ok, true);
  assert.equal(result.before.top, 2617);
  assert.equal(result.after.top, 50);
  assert.equal(result.selector, probe.selector);
});

test("pagination probe recognizes every supported disabled state", () => {
  const script = buildBossPaginationProbeScript({
    attr: "data-test-next-page",
    token: "disabled-token",
  });

  for (const options of [
    { disabled: true },
    { disabledClass: true },
    { ariaDisabled: true },
  ]) {
    const { document, window } = createBossPaginationDom(options);
    const result = vm.runInNewContext(script, { document, window });

    assert.equal(result.found, true);
    assert.equal(result.disabled, true);
    assert.equal(result.visible, true);
  }
});

test("find job operation trigger targets the BOSS more menu", () => {
  const { card } = createBossJobDom();
  const document = createDocument(card);
  const script = buildFindBossJobOperationTriggerScript({
    jobName: "产品经理",
    cardAttr: "data-test-card",
    cardToken: "card-token",
    triggerAttr: "data-test-trigger",
    triggerToken: "trigger-token",
  });

  const window = { innerWidth: 1280, innerHeight: 800 };
  const result = vm.runInNewContext(script, { document, window });

  assert.equal(result.found, true);
  assert.equal(result.triggerClass, "more-operate");
  assert.equal(result.triggerSelector, '[data-test-trigger="trigger-token"]');
  assert.equal(result.cardSelector, '[data-test-card="card-token"]');
});

test("find job operation trigger does not fall back to the job card wrapper", () => {
  const title = new FakeElement("div", "产品经理", { className: "job-name" });
  const wrapper = new FakeElement("div", "", {
    className: "job-operate-wrapper",
  });
  const card = new FakeElement("li", "", {
    className: "job-item-container",
  }).append(title, wrapper);
  const document = createDocument(card);
  const script = buildFindBossJobOperationTriggerScript({
    jobName: "产品经理",
    cardAttr: "data-test-card",
    cardToken: "card-token",
    triggerAttr: "data-test-trigger",
    triggerToken: "trigger-token",
  });

  const result = vm.runInNewContext(script, {
    document,
    window: { innerWidth: 1280, innerHeight: 800 },
  });

  assert.equal(result.found, false);
  assert.equal(result.reason, "job-operation-trigger-not-found");
});

test("find job action accepts BOSS popover list items", () => {
  const { card, action } = createBossJobDom();
  const document = createDocument(card);
  const script = buildFindJobActionNearTitleScript({
    jobName: "产品经理",
    attr: "data-test-action",
    token: "action-token",
    cardAttr: "data-test-card",
    cardToken: "card-token",
  });

  const window = { innerWidth: 1280, innerHeight: 800 };
  const result = vm.runInNewContext(script, { document, window });

  assert.equal(result.found, true);
  assert.equal(result.actionText, "剩余权益");
  assert.equal(result.actionSelector, '[data-test-action="action-token"]');
  assert.equal(result.cardSelector, '[data-test-card="card-token"]');
  assert.equal(action.getAttribute("data-test-action"), "action-token");
});

test("find job action marks the clickable li instead of its text span", () => {
  const title = new FakeElement("div", "产品经理", { className: "job-name" });
  const actionSpan = new FakeElement("span", "剩余权益", {
    rect: { width: 20, height: 20 },
  });
  const action = new FakeElement("li", "剩余权益", {
    className: "job-operate-item",
  }).append(actionSpan);
  const popover = new FakeElement("bzl-popover", "剩余权益", {
    className: "operate-popover",
  }).append(action);
  const trigger = new FakeElement("div", "", {
    className: "more-operate",
  }).append(popover);
  const card = new FakeElement("li", "", {
    className: "job-item-container",
  }).append(title, trigger);
  const document = createDocument(card);
  const script = buildFindJobActionNearTitleScript({
    jobName: "产品经理",
    attr: "data-test-action",
    token: "action-token",
    cardAttr: "data-test-card",
    cardToken: "card-token",
  });

  const result = vm.runInNewContext(script, {
    document,
    window: { innerWidth: 1280, innerHeight: 800 },
  });

  assert.equal(result.found, true);
  assert.equal(action.getAttribute("data-test-action"), "action-token");
  assert.equal(actionSpan.getAttribute("data-test-action"), null);
});

test("find job action never treats a more trigger as remaining privileges", () => {
  const title = new FakeElement("div", "产品经理", { className: "job-name" });
  const more = new FakeElement("button", "更多");
  const card = new FakeElement("li", "", {
    className: "job-item-container",
  }).append(title, more);
  const document = createDocument(card);
  const script = buildFindJobActionNearTitleScript({
    jobName: "产品经理",
    attr: "data-test-action",
    token: "action-token",
    cardAttr: "data-test-card",
    cardToken: "card-token",
  });

  const result = vm.runInNewContext(script, {
    document,
    window: { innerWidth: 1280, innerHeight: 800 },
  });

  assert.equal(result.found, false);
  assert.equal(result.reason, "job-action-not-found");
  assert.equal(more.getAttribute("data-test-action"), null);
});

test("find job action ignores a non-interactive remaining privileges node", () => {
  const { card, action } = createBossJobDom();
  action.ownerDocument = {
    defaultView: {
      getComputedStyle() {
        return {
          display: "block",
          visibility: "visible",
          opacity: "1",
          pointerEvents: "none"
        };
      }
    }
  };
  const document = createDocument(card);
  const script = buildFindJobActionNearTitleScript({
    jobName: "产品经理",
    attr: "data-test-action",
    token: "action-token",
    cardAttr: "data-test-card",
    cardToken: "card-token"
  });

  const result = vm.runInNewContext(script, {
    document,
    window: { innerWidth: 1280, innerHeight: 800 }
  });

  assert.equal(result.found, false);
  assert.equal(result.reason, "job-action-not-found");
  assert.equal(action.getAttribute("data-test-action"), null);
});

test("find job action falls back from an empty trigger scope to the job card", () => {
  const title = new FakeElement("div", "产品经理", { className: "job-name" });
  const trigger = new FakeElement("div", "", {
    className: "more-operate",
    rect: { width: 20, height: 20 },
  });
  const action = new FakeElement("li", "剩余权益");
  const card = new FakeElement("li", "", {
    className: "job-item-container",
  }).append(title, trigger, action);
  const page = new FakeElement("main", "").append(card);
  const document = createDocument(page);
  const script = buildFindJobActionNearTitleScript({
    jobName: "产品经理",
    attr: "data-test-action",
    token: "action-token",
    cardAttr: "data-test-card",
    cardToken: "card-token",
    scopeSelectors: [".more-operate", ".job-item-container"],
    rejectNavigation: true,
  });

  const result = vm.runInNewContext(script, {
    document,
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      location: { href: "https://www.zhipin.com/web/chat/job/list" },
    },
    URL,
  });

  assert.equal(result.found, true);
  assert.equal(action.getAttribute("data-test-action"), "action-token");
  assert.equal(card.getAttribute("data-test-card"), "card-token");
});

test("find text target keeps the nested rights DIV instead of its same-text parent", () => {
  const other = new FakeElement("div", "账号权益", {
    className: "publish-entry",
  });
  const header = new FakeElement("div", "", {
    className: "top-nav",
    attributes: { id: "header" },
  });
  const target = new FakeElement("div", "账号权益", {
    className: "label-name",
    attributes: {
      ka: "header_nav_rights",
    },
  });
  const nav = new FakeElement("div", "账号权益", { className: "nav-item" }).append(target);
  const page = new FakeElement("main", "").append(header.append(nav), other);
  const document = createDocument(page);
  const script = buildFindTextTargetScript({
    text: "账号权益",
    attr: "data-test-target",
    token: "target-token",
    allowContains: false,
    rejectNavigation: true,
    allowedNavigationPaths: ["/web/chat/user-center"],
    preferredSelectors: ['[ka="header_nav_rights"]'],
    scopeSelectors: ["#header"],
  });

  let listener;
  target.addEventListener = (_, callback) => { listener = callback; };
  target.removeEventListener = () => { listener = null; };
  target.classList = { contains: name => name === target.className };
  const result = vm.runInNewContext(script, {
    setTimeout() {},
    document,
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      location: { href: "https://www.zhipin.com/web/chat/user-center" },
    },
    URL,
  });

  assert.equal(result.found, true);
  assert.equal(target.getAttribute("data-test-target"), "target-token");
  assert.equal(nav.getAttribute("data-test-target"), null);
  listener({ isTrusted: false, target });
  assert.equal(target.__ikzRightsHit, undefined);
  listener({ isTrusted: true, target });
  assert.equal(target.__ikzRightsHit, "LABEL_NAME_HEADER_NAV_RIGHTS");
  assert.equal(listener, null);
  target.removeAttribute("ka");
  assert.equal(vm.runInNewContext(script, {
    document, window: { innerWidth: 1280, innerHeight: 800 }, URL,
  }).found, false);
});

test("find text target prefers the known account privileges header entry", () => {
  const other = new FakeElement("div", "账号权益", {
    className: "publish-entry",
  });
  const header = new FakeElement("div", "", {
    className: "top-nav",
    attributes: { id: "header" },
  });
  const target = new FakeElement("a", "账号权益", {
    className: "label-name",
    attributes: {
      ka: "header_nav_rights",
      href: "/web/chat/user-center",
    },
  });
  const page = new FakeElement("main", "").append(header.append(target), other);
  const document = createDocument(page);
  const script = buildFindTextTargetScript({
    text: "账号权益",
    attr: "data-test-target",
    token: "target-token",
    allowContains: false,
    rejectNavigation: true,
    allowedNavigationPaths: ["/web/chat/user-center"],
    preferredSelectors: ['[ka="header_nav_rights"]'],
    scopeSelectors: ["#header"],
  });

  const result = vm.runInNewContext(script, {
    document,
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      location: { href: "https://www.zhipin.com/web/chat/user-center" },
    },
    URL,
  });

  assert.equal(result.found, true);
  assert.equal(target.getAttribute("data-test-target"), "target-token");
  assert.equal(other.getAttribute("data-test-target"), null);
});

test("find text target rejects a privileges label that navigates to job creation", () => {
  const anchor = new FakeElement("a", "账号权益", {
    attributes: { href: "/web/chat/job/creation" },
  });
  const header = new FakeElement("div", "", {
    className: "top-nav",
    attributes: { id: "header" },
  }).append(anchor);
  const page = new FakeElement("main", "").append(header);
  const document = createDocument(page);
  const script = buildFindTextTargetScript({
    text: "账号权益",
    attr: "data-test-target",
    token: "target-token",
    allowContains: false,
    rejectNavigation: true,
    scopeSelectors: ["#header"],
  });

  const result = vm.runInNewContext(script, {
    document,
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      location: { href: "https://www.zhipin.com/web/chat/user-center" },
    },
    URL,
  });

  assert.equal(result.found, false);
});

test("BOSS page overlay probe blocks a visible iframe shade", () => {
  const shade = new FakeElement("div", "", {
    className: "iframe-box-shade",
    rect: { left: 0, top: 0, width: 1280, height: 800 },
  });
  shade.ownerDocument = {
    defaultView: {
      getComputedStyle() {
        return {
          display: "block",
          visibility: "visible",
          opacity: "1",
          pointerEvents: "auto",
        };
      },
    },
  };
  const document = {
    querySelectorAll(selector) {
      if (selector === "iframe") return [];
      if (selector === ".iframe-box-shade") return [shade];
      return [];
    },
  };

  const result = vm.runInNewContext(buildBossPageOverlayProbeScript(), {
    document,
    window: {},
  });

  assert.equal(result.blocked, true);
  assert.equal(result.count, 1);
  assert.equal(result.overlays[0].className, "iframe-box-shade");
});

test("BOSS page overlay probe ignores hidden or non-interactive shades", () => {
  const hiddenShade = new FakeElement("div", "", {
    className: "iframe-box-shade",
    rect: { width: 0, height: 0 },
  });
  const passiveShade = new FakeElement("div", "", {
    className: "iframe-box-shade",
    rect: { left: 0, top: 0, width: 1280, height: 800 },
  });
  passiveShade.ownerDocument = {
    defaultView: {
      getComputedStyle() {
        return {
          display: "block",
          visibility: "visible",
          opacity: "1",
          pointerEvents: "none",
        };
      },
    },
  };
  const document = {
    querySelectorAll(selector) {
      if (selector === "iframe") return [];
      if (selector === ".iframe-box-shade") return [hiddenShade, passiveShade];
      return [];
    },
  };

  const result = vm.runInNewContext(buildBossPageOverlayProbeScript(), {
    document,
    window: {},
  });

  assert.equal(result.blocked, false);
  assert.equal(result.count, 0);
});

test("BOSS job list URL check rejects detail pages and non-BOSS hosts", () => {
  assert.equal(
    isBossJobListUrl("https://www.zhipin.com/web/chat/job/list?from=collect"),
    true
  );
  assert.equal(
    isBossJobListUrl("https://www.zhipin.com/web/chat/job/list/"),
    true
  );
  assert.equal(
    isBossJobListUrl("https://www.zhipin.com/job_detail/abc.html"),
    false
  );
  assert.equal(isBossJobListUrl("https://example.com/web/chat/job/list"), false);
});

test("BOSS chat path check matches only the expected BOSS route", () => {
  assert.equal(
    isBossChatPath(
      "https://www.zhipin.com/web/chat/user-center?from=collect",
      "/web/chat/user-center"
    ),
    true
  );
  assert.equal(
    isBossChatPath(
      "https://www.zhipin.com/web/chat/job/list/",
      "/web/chat/job/list"
    ),
    true
  );
  assert.equal(
    isBossChatPath(
      "https://www.zhipin.com/web/chat/job/creation",
      "/web/chat/user-center"
    ),
    false
  );
  assert.equal(
    isBossChatPath(
      "https://example.com/web/chat/user-center",
      "/web/chat/user-center"
    ),
    false
  );
  assert.equal(
    isBossChatPathIn(
      "https://www.zhipin.com/web/chat/job/list",
      ["/web/chat/job/list", "/web/chat/user-center"]
    ),
    true
  );
  assert.equal(
    isBossChatPathIn(
      "https://www.zhipin.com/web/chat/user-center",
      ["/web/chat/job/list", "/web/chat/user-center"]
    ),
    true
  );
  assert.equal(
    isBossChatPathIn(
      "https://www.zhipin.com/web/chat/job/creation",
      ["/web/chat/job/list", "/web/chat/user-center"]
    ),
    false
  );
});

test("find job operation trigger adds same-origin iframe offset", () => {
  const { card, trigger } = createBossJobDom();
  const document = createDocument(card);
  const topWindow = { innerWidth: 1440, innerHeight: 900 };
  const frameWindow = {
    frameElement: {
      getBoundingClientRect() {
        return { left: 240, top: 80 };
      },
    },
    parent: topWindow,
  };
  trigger.ownerDocument = { defaultView: frameWindow };
  trigger.rect = { left: 100, top: 50, width: 20, height: 20 };
  const script = buildFindBossJobOperationTriggerScript({
    jobName: "产品经理",
    cardAttr: "data-test-card",
    cardToken: "card-token",
    triggerAttr: "data-test-trigger",
    triggerToken: "trigger-token",
  });

  const result = vm.runInNewContext(script, { document, window: topWindow });

  assert.equal(result.found, true);
  assert.equal(result.x, 350);
  assert.equal(result.y, 140);
});

test("hover job operation trigger uses CDP mouse movement", async () => {
  const calls = [];
  const previousWindow = globalThis.window;
  globalThis.window = {
    api: {
      automation: {
        sendCdp(options) {
          calls.push(options);
          return Promise.resolve({ ok: true });
        },
        mouseWheel() {
          throw new Error("native input fallback should not run");
        },
      },
    },
  };

  try {
    const result = await hoverBossTabPoint("boss-tab", 320, 180);

    assert.deepEqual(result, { ok: true, via: "cdp" });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, "Input.dispatchMouseEvent");
    assert.equal(calls[0].params.type, "mouseMoved");
    assert.deepEqual(
      { x: calls[1].params.x, y: calls[1].params.y },
      { x: 320, y: 180 }
    );
  } finally {
    globalThis.window = previousWindow;
  }
});
