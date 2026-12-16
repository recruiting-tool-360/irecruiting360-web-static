import {
  BOSS_NAVIGATION_TARGET, buildBossMenuProbeScript, findBossMainTab
} from "./bossMenuNavigation.js";
import { isBossVerificationDocument } from "./bossVerificationPage.js";

// 扫码页可能与已登录页共用一次 URL 登录通知，需要在登录布尔值未变化时重新检查。
export function bossReadinessRetryDelay(state) {
  if (state === "LOGIN_REQUIRED") return 2000;
  if (state === "TIMEOUT") return 30000;
  return null;
}

export function classifyBossCollectionPage(menu, verification) {
  const url = new URL(menu.href);
  if (verification) return "VERIFICATION";
  if (!/(^|\.)zhipin\.com$/i.test(url.hostname) ||
      !url.pathname.startsWith("/web/") || url.pathname.startsWith("/web/user")) return "LOGIN_REQUIRED";
  return menu.readyState === "complete" && (menu.triggerVisible || menu.signedInMenusVisible) ? "READY" : "WAITING";
}

// 同一次页面执行读取入口及验证页状态，避免导航期间混用两个页面的结果。
const probeCode = `(() => {
  const menu = ${buildBossMenuProbeScript(BOSS_NAVIGATION_TARGET.USER_CENTER)};
  const visible = selector => Array.from(document.querySelectorAll(selector)).some(el =>
    el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0 &&
    getComputedStyle(el).visibility === "visible" && getComputedStyle(el).opacity !== "0");
  menu.signedInMenusVisible = visible('a[ka="menu-manager-job"]') && visible('a[ka="menu-im"]');
  return {menu, documentId: performance.timeOrigin, loginPage: /BOSS直聘APP扫码登录|验证码登录[/]注册/.test((document.body?.innerText || "").replace(/\\s+/g, "")), verification: (${isBossVerificationDocument.toString()})()};
})()`;

export async function probeBossCollectionPage() {
  const api = window.api;
  const tab = findBossMainTab(await api.tabs.list());
  if (!tab || tab.loading) return { state: "WAITING" };
  const response = await api.automation.evalOnTab({ tabId: tab.id, code: probeCode });
  if (!response?.ok || !response.result?.menu) return { state: "WAITING" };
  const { menu, verification } = response.result;
  return {
    state: response.result.loginPage ? "LOGIN_REQUIRED" : classifyBossCollectionPage(menu, verification),
    documentId: response.result.documentId,
    path: new URL(menu.href).pathname,
    readyState: menu.readyState,
    menuVisible: menu.triggerVisible || menu.signedInMenusVisible
  };
}

export function waitForBossCollectionPage(signal, observe, probe = probeBossCollectionPage, timeout = 30000) {
  return new Promise((resolve) => {
    let finished = false;
    let next;
    let stablePage;
    let stableSince;
    const finish = (state) => {
      finished = true;
      clearTimeout(next);
      clearTimeout(deadline);
      signal.removeEventListener("abort", cancel);
      resolve(state);
    };
    const cancel = () => finish("CANCELED");
    const deadline = setTimeout(() => finish("TIMEOUT"), timeout);
    async function check() {
      let sample;
      try {
        sample = await probe();
      } catch {
        sample = { state: "WAITING" };
      }
      if (finished) return;
      observe(sample);
      if (sample.state === "READY") {
        const page = JSON.stringify([sample.documentId, sample.path]);
        if (stablePage !== page) {
          stablePage = page;
          stableSince = Date.now();
        }
        if (Date.now() - stableSince >= 5000) return finish("READY");
      } else {
        stablePage = undefined;
        if (sample.state !== "WAITING") return finish(sample.state);
      }
      next = setTimeout(check, 1000);
    }
    if (signal.aborted) return cancel();
    signal.addEventListener("abort", cancel, { once: true });
    void check();
  });
}
