/**
 * BOSS 主业务页菜单导航。
 *
 * BOSS 任务只复用登录监视创建的 BOSS 主签，并通过真实菜单点击进入：
 *   - 职位管理：左侧 a[ka="menu-manager-job"]
 *   - 消息：左侧 a[ka="menu-im"]
 *   - 用户中心：顶部个人菜单 > a[ka="menu_dropdown_usecenter"]
 *
 * 这里不调用 tabs.loadUrl，也不通过 openOrActivate 直达业务页。
 */

const BOSS_HOST = "zhipin.com";
const BOSS_JOBS_PATH = "/web/chat/job/list";
const BOSS_CHAT_PATH = "/web/chat/index";
const BOSS_USER_CENTER_PATH = "/web/chat/user-center";

const BOSS_JOBS_MENU_SELECTOR = 'a[ka="menu-manager-job"]';
const BOSS_CHAT_MENU_SELECTOR = 'a[ka="menu-im"]';
const BOSS_PROFILE_TRIGGER_SELECTOR = ".nav-item.nav-logout .ui-dropmenu-label";
const BOSS_USER_CENTER_MENU_SELECTOR = '[ka="menu_dropdown_usecenter"]';

const DEFAULT_NAVIGATION_TIMEOUT_MS = 25_000;
const NAVIGATION_POLL_INTERVAL_MS = 150;

export const BOSS_NAVIGATION_TARGET = Object.freeze({
  JOBS: "jobs",
  CHAT: "chat",
  INTERACTION: "interaction",
  USER_CENTER: "userCenter",
});

export const BOSS_NAVIGATION_CONFIG = Object.freeze({
  [BOSS_NAVIGATION_TARGET.JOBS]: Object.freeze({
    path: BOSS_JOBS_PATH,
    selector: BOSS_JOBS_MENU_SELECTOR,
    readySelectors: ["#header", BOSS_JOBS_MENU_SELECTOR],
    entryErrorCode: "BOSS_JOB_LIST_ENTRY_NOT_READY",
  }),
  [BOSS_NAVIGATION_TARGET.CHAT]: Object.freeze({
    path: BOSS_CHAT_PATH,
    selector: BOSS_CHAT_MENU_SELECTOR,
    readySelectors: [
      ".chat-message-list,.user-container,.user-list,.conversation-editor",
    ],
    entryErrorCode: "BOSS_CHAT_ENTRY_NOT_READY",
  }),
  [BOSS_NAVIGATION_TARGET.INTERACTION]: Object.freeze({
    path: "/web/chat/interaction",
    selector: ".aisort-header-tabs > .tab-item.tab-interaction",
    readySelectors: ["#interactionContent"],
    entryErrorCode: "BOSS_INTERACTION_TAB_NOT_READY",
  }),
  [BOSS_NAVIGATION_TARGET.USER_CENTER]: Object.freeze({
    path: BOSS_USER_CENTER_PATH,
    selector: BOSS_USER_CENTER_MENU_SELECTOR,
    triggerSelector: BOSS_PROFILE_TRIGGER_SELECTOR,
    readySelectors: ["#header", ".top-nav"],
    entryErrorCode: "BOSS_USER_CENTER_ENTRY_NOT_READY",
  }),
});

function createBossNavigationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  const error = createBossNavigationError(
    "BOSS_NAVIGATION_ABORTED",
    "BOSS 菜单导航已取消"
  );
  error.cause = signal.reason;
  throw error;
}

function getNavigationConfig(target) {
  const config = BOSS_NAVIGATION_CONFIG[target];
  if (!config) {
    throw createBossNavigationError(
      "BOSS_NAVIGATION_TARGET_INVALID",
      `未知 BOSS 导航目标: ${target}`
    );
  }
  return config;
}

function isBossHost(hostname) {
  const normalized = String(hostname || "").toLowerCase();
  return normalized === BOSS_HOST || normalized.endsWith(`.${BOSS_HOST}`);
}

function normalizeBossPath(pathname) {
  const normalized = String(pathname || "").replace(/\/+$/, "");
  return normalized || "/";
}

export function isBossNavigationTargetUrl(url, target) {
  try {
    const config = getNavigationConfig(target);
    const parsed = new URL(String(url || ""));
    return (
      isBossHost(parsed.hostname) &&
      normalizeBossPath(parsed.pathname) === config.path
    );
  } catch (_error) {
    return false;
  }
}

export function findBossMainTab(tabs) {
  const bossTabs = (Array.isArray(tabs) ? tabs : []).filter(
    (tab) =>
      tab?.channel === "boss" &&
      tab?.role !== "boss-detail" &&
      String(tab?.url || "") !== "about:blank"
  );
  return (
    bossTabs.find((tab) => tab?.role === "boss-main") || bossTabs[0] || null
  );
}

export function resolveBossNavigationFallback(target) {
  if (target === BOSS_NAVIGATION_TARGET.JOBS) {
    return BOSS_NAVIGATION_TARGET.CHAT;
  }
  if (
    target === BOSS_NAVIGATION_TARGET.CHAT ||
    target === BOSS_NAVIGATION_TARGET.USER_CENTER
  ) {
    return BOSS_NAVIGATION_TARGET.JOBS;
  }
  return null;
}

export function buildBossMenuProbeScript(target, { preferMessageTab = false } = {}) {
  const config = getNavigationConfig(target);
  return `(() => {
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0';
    };
    let targetSelector = ${JSON.stringify(config.selector)};
    let target = document.querySelector(targetSelector);
    if (${preferMessageTab && target === BOSS_NAVIGATION_TARGET.CHAT} && window.location.pathname.replace(/\\/+$/, '') === '/web/chat/interaction') {
      const selector = '#interactionContent .aisort-header-tabs > .tab-item';
      const tabs = Array.from(document.querySelectorAll(selector));
      const messageTab = tabs.find(tab => isVisible(tab) && tab.textContent.trim() === '消息');
      if (messageTab) {
        target = messageTab;
        const index = Array.from(target.parentElement.children).indexOf(target) + 1;
        targetSelector = selector + ':nth-child(' + index + ')';
      }
    }
    const trigger = ${JSON.stringify(config.triggerSelector || "")}
      ? document.querySelector(${JSON.stringify(config.triggerSelector || "")})
      : null;
    const readySelectorResults = ${JSON.stringify(config.readySelectors)}.map(
      (selector) => Boolean(document.querySelector(selector))
    );
    return {
      href: String(window.location && window.location.href || ''),
      readyState: String(document.readyState || ''),
      hasBody: Boolean(document.body),
      targetSelector,
      targetFound: Boolean(target),
      targetVisible: isVisible(target),
      triggerFound: ${config.triggerSelector ? "Boolean(trigger)" : "true"},
      triggerVisible: ${config.triggerSelector ? "isVisible(trigger)" : "true"},
      readySelectorResults,
      title: String(document.title || '').slice(0, 120)
    };
  })()`;
}

/** 结果页沟通复用 BOSS 主签；灰度账号可能有独立的侧栏互动入口。 */
export async function enterBossInteraction(tabId) {
  const tab = await readTabState(tabId);
  if (isBossNavigationTargetUrl(tab.url, BOSS_NAVIGATION_TARGET.INTERACTION)) return;

  const selector = await evalOnTab(tabId, `(() => {
    const marker = 'data-ikz-interaction-menu';
    const links = Array.from(document.querySelectorAll('.menu-list a'));
    const entry = links.find(link => {
      const rect = link.getBoundingClientRect();
      const style = getComputedStyle(link);
      const label = link.querySelector('.menu-item-content span');
      return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' &&
        style.opacity !== '0' && (link.pathname === '/web/chat/interaction' ||
          (label || link).textContent.trim() === '互动');
    });
    if (!entry) return null;
    for (const link of links) link.removeAttribute(marker);
    entry.setAttribute(marker, '1');
    return '[' + marker + '="1"]';
  })()`);
  if (selector) {
    await clickOnTab(tabId, selector, { pressHoldMs: 55 });
    return;
  }

  await navigateBossMenuTarget(tabId, BOSS_NAVIGATION_TARGET.CHAT);
  await navigateBossMenuTarget(tabId, BOSS_NAVIGATION_TARGET.INTERACTION);
}

export function inspectBossMenuNavigationState({
  tabUrl = "",
  tabLoading = false,
  target,
  probe = null,
} = {}) {
  const config = getNavigationConfig(target);
  const targetUrlMatched = isBossNavigationTargetUrl(tabUrl, target);
  const documentUrlMatched = isBossNavigationTargetUrl(probe?.href, target);
  const readyStateMatched = ["interactive", "complete"].includes(
    String(probe?.readyState || "")
  );
  const readySelectorsMatched = (
    Array.isArray(probe?.readySelectorResults) ? probe.readySelectorResults : []
  ).every(Boolean);
  return {
    targetPath: config.path,
    targetUrlMatched,
    documentUrlMatched,
    loading: tabLoading === true,
    readyStateMatched,
    readySelectorsMatched,
    hasBody: probe?.hasBody === true,
    targetFound: probe?.targetFound === true,
    targetVisible: probe?.targetVisible === true,
    triggerFound: probe?.triggerFound === true,
    triggerVisible: probe?.triggerVisible === true,
    ready:
      targetUrlMatched &&
      documentUrlMatched &&
      tabLoading !== true &&
      readyStateMatched &&
      readySelectorsMatched &&
      probe?.hasBody === true,
  };
}

function getBridge() {
  if (typeof window === "undefined") {
    throw createBossNavigationError(
      "BOSS_AUTOMATION_BRIDGE_REQUIRED",
      "当前不是桌面客户端，无法执行 BOSS 菜单导航"
    );
  }
  const tabs = window.api?.tabs;
  const automation = window.api?.automation;
  if (!tabs?.list || !automation?.evalOnTab || !automation?.clickOnTab) {
    throw createBossNavigationError(
      "BOSS_AUTOMATION_BRIDGE_REQUIRED",
      "BOSS 菜单导航所需客户端能力未就绪"
    );
  }
  return { tabs, automation };
}

async function evalOnTab(tabId, code) {
  const result = await window.api.automation.evalOnTab({ tabId, code });
  if (!result?.ok) {
    throw createBossNavigationError(
      result?.error?.code || "BOSS_NAVIGATION_EVAL_FAILED",
      result?.error?.message || "BOSS 页面状态读取失败"
    );
  }
  return result.result;
}

async function clickOnTab(tabId, selector, options = {}) {
  const result = await window.api.automation.clickOnTab({
    tabId,
    selector,
    requireVisible: true,
    ...options,
  });
  if (!result?.ok) {
    throw createBossNavigationError(
      result?.error?.code || "BOSS_NAVIGATION_CLICK_FAILED",
      result?.error?.message || `BOSS 菜单点击失败: ${selector}`
    );
  }
  return result;
}

async function readTabState(tabId) {
  const tabs = await window.api.tabs.list();
  const tab = (Array.isArray(tabs) ? tabs : []).find(
    (item) => item?.id === tabId
  );
  if (!tab) {
    throw createBossNavigationError(
      "BOSS_MAIN_TAB_NOT_FOUND",
      `BOSS 主签不存在: ${tabId}`
    );
  }
  return tab;
}

export async function ensureBossMainTab() {
  const { tabs } = getBridge();
  let list = await tabs.list();
  let tab = findBossMainTab(list);
  if (tab) return { tabId: tab.id, tab, reused: true };

  const watcher = window.api?.bossWatcher;
  if (typeof watcher?.start === "function") {
    await watcher.start();
    for (let attempt = 0; attempt < 20 && !tab; attempt += 1) {
      await sleep(150);
      list = await tabs.list();
      tab = findBossMainTab(list);
    }
  }

  if (!tab) {
    throw createBossNavigationError(
      "BOSS_MAIN_TAB_NOT_FOUND",
      "BOSS 常驻主签尚未创建，无法通过菜单进入业务页面"
    );
  }
  return { tabId: tab.id, tab, reused: true };
}

async function openBossMenuTarget(
  tabId,
  target,
  { timeoutMs = DEFAULT_NAVIGATION_TIMEOUT_MS, signal } = {}
) {
  const config = getNavigationConfig(target);
  let probe = null;
  let lastError = null;
  let triggerClicked = false;
  const startedAt = Date.now();
  const menuTimeoutMs = Math.min(Math.max(timeoutMs, 5000), 15_000);

  while (Date.now() - startedAt < menuTimeoutMs) {
    throwIfAborted(signal);
    try {
      probe = await evalOnTab(tabId, buildBossMenuProbeScript(target));
      lastError = null;
    } catch (error) {
      probe = null;
      lastError = error;
    }
    if (probe?.targetVisible === true) {
      await clickOnTab(tabId, probe.targetSelector, {
        pressHoldMs: 55,
      });
      return;
    }
    if (config.triggerSelector && !triggerClicked) {
      if (probe?.triggerFound === true && probe?.triggerVisible === true) {
        await clickOnTab(tabId, config.triggerSelector, {
          pressHoldMs: 45,
        });
        triggerClicked = true;
      }
    }
    await sleep(NAVIGATION_POLL_INTERVAL_MS);
  }

  if (probe?.targetVisible === true) {
    await clickOnTab(tabId, probe.targetSelector, {
      pressHoldMs: 55,
    });
    return;
  }

  if (probe?.targetVisible !== true) {
    if (config.triggerSelector) {
      try {
        await clickOnTab(tabId, config.selector, {
          pressHoldMs: 45,
          hoverSelector: config.triggerSelector,
          hoverWaitMs: 350,
        });
        return;
      } catch (_error) {
        // 统一收敛为入口未就绪，避免把下拉菜单动画失败误判为页面导航失败。
      }
    }
    if (config.triggerSelector && probe?.triggerFound !== true) {
      throw createBossNavigationError(
        "BOSS_PROFILE_MENU_NOT_READY",
        `BOSS 顶部个人菜单入口不可见${
          lastError?.message ? `; ${lastError.message}` : ""
        }`
      );
    }
    throw createBossNavigationError(
      config.entryErrorCode,
      `BOSS 菜单入口不可见: ${config.selector}${
        lastError?.message ? `; ${lastError.message}` : ""
      }`
    );
  }
}

export async function waitForBossMenuNavigation(
  tabId,
  target,
  { timeoutMs = DEFAULT_NAVIGATION_TIMEOUT_MS, signal, retryClickAfterMs } = {}
) {
  const startedAt = Date.now();
  let retried = false;
  let lastTab = null;
  let lastProbe = null;
  let lastError = null;

  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    try {
      lastTab = await readTabState(tabId);
      lastProbe = await evalOnTab(tabId, buildBossMenuProbeScript(target, { preferMessageTab: true }));
      lastError = null;
      const state = inspectBossMenuNavigationState({
        tabUrl: lastTab?.url,
        tabLoading: lastTab?.loading,
        target,
        probe: lastProbe,
      });
      if (state.ready) {
        return {
          ...state,
          tabId,
          tabUrl: lastTab?.url || "",
          documentUrl: lastProbe?.href || "",
          durationMs: Date.now() - startedAt,
        };
      }
      const hasMessageTab = target === BOSS_NAVIGATION_TARGET.CHAT &&
        lastProbe.targetSelector !== BOSS_CHAT_MENU_SELECTOR;
      const retryDelay = retryClickAfterMs ?? (hasMessageTab ? 5_000 : 0);
      if (
        retryDelay && !retried && Date.now() - startedAt >= retryDelay &&
        !state.targetUrlMatched && !state.documentUrlMatched && !state.loading &&
        state.readyStateMatched && state.targetVisible && lastTab.url === lastProbe.href
      ) {
        throwIfAborted(signal);
        retried = true;
        await clickOnTab(tabId, lastProbe.targetSelector, { pressHoldMs: 55 });
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(NAVIGATION_POLL_INTERVAL_MS);
  }

  throwIfAborted(signal);
  const config = getNavigationConfig(target);
  const suffix = lastError?.message ? `; ${lastError.message}` : "";
  throw createBossNavigationError(
    "BOSS_NAVIGATION_TIMEOUT",
    `BOSS 菜单导航未到达 ${config.path}; actual=${
      lastTab?.url || lastProbe?.href || "unknown"
    }${suffix}`
  );
}

async function clickAndWaitForBossMenuTarget(
  tabId,
  target,
  { timeoutMs, signal, retryClickAfterMs } = {}
) {
  await openBossMenuTarget(tabId, target, { timeoutMs, signal });
  return waitForBossMenuNavigation(tabId, target, { timeoutMs, signal, retryClickAfterMs });
}

/**
 * 通过 BOSS 菜单进入目标页。
 *
 * force=true 时，即使当前已在目标页，也先点击另一个业务菜单再进入目标页，
 * 用于需要触发新一轮页面接口的流程。调用方仍应在调用前建立接口监听。
 */
export async function navigateBossMenuTarget(
  tabId,
  target,
  { force = false, timeoutMs = DEFAULT_NAVIGATION_TIMEOUT_MS, signal, retryClickAfterMs } = {}
) {
  throwIfAborted(signal);
  const config = getNavigationConfig(target);
  const currentTab = await readTabState(tabId);
  const currentMatches = isBossNavigationTargetUrl(currentTab?.url, target);

  if (currentMatches && !force) {
    return waitForBossMenuNavigation(tabId, target, { timeoutMs, signal });
  }

  if (currentMatches && force) {
    const fallback = resolveBossNavigationFallback(target);
    if (fallback) {
      try {
        await clickAndWaitForBossMenuTarget(tabId, fallback, {
          timeoutMs,
          signal,
        });
      } catch (error) {
        console.warn(
          `[BOSS菜单导航] 刷新前切换 ${config.path} 失败，继续尝试目标菜单`,
          { code: error?.code || "UNKNOWN", message: error?.message || "" }
        );
      }
    }
  }

  return clickAndWaitForBossMenuTarget(tabId, target, {
    timeoutMs,
    retryClickAfterMs,
    signal,
  });
}
