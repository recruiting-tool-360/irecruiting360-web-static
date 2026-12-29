import { detectBossEntitlementDialog } from "./bossEntitlementDialog.js";
import { isBossVerificationDocument } from "./bossVerificationPage.js";
import { isBossLoginLocation } from "./bossRecommendGreetingConfirmation.js";

// 注入推荐页主文档执行。只返回状态和点击选择器，不回传简历或招呼语。
function probeDetailGreeting(dialogId, verification) {
  if (verification()) return { code: "BOSS_VERIFICATION_REQUIRED" };
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      style.opacity !== "0"
    );
  };
  const all = (root, selector) =>
    Array.from(root.querySelectorAll(selector)).filter(visible);
  const text = (el) => el?.textContent?.trim();
  const enabled = (el) =>
    !el.disabled && el.getAttribute("aria-disabled") !== "true";
  const docs = [document];
  for (const frame of all(document, "iframe")) {
    if (frame.contentDocument) docs.push(frame.contentDocument);
  }
  if (
    docs.some((doc) =>
      /请重新登录|请先登录|登录已失效|扫码登录/.test(doc.body?.innerText || "")
    )
  ) {
    return { code: "LOGIN_EXPIRED" };
  }
  const active = '.dialog-wrap.active[data-type="boss-dialog"]';
  const dialogs = docs.flatMap((doc) => all(doc, active));
  const resume =
    ".dialog-lib-resume.recommendV2 .lib-standard-resume.with-right-side";
  const details = dialogs.filter((el) => all(el, resume).length);
  if (details.length !== 1 || details[0].id !== dialogId)
    return { code: "DETAIL_CHANGED" };
  const detail = details[0];
  const others = dialogs.filter((el) => el !== detail);
  if (others.length) {
    const popup = others[0];
    const title = all(popup, ":scope > .dialog-default-v2 .tip-title .title");
    if (
      others.length !== 1 ||
      title.length !== 1 ||
      text(title[0]) !== "已向牛人发送招呼"
    ) {
      return { code: "DIALOG_BLOCKED" };
    }
    const button = ".dialog-default-v2 .buttons button.btn-v2.btn-sure-v2";
    const buttons = all(popup, button);
    const canConfirm =
      popup.id &&
      buttons.length === 1 &&
      enabled(buttons[0]) &&
      text(buttons[0]) === "知道了";
    return {
      sent: true,
      confirm: canConfirm
        ? "#" + CSS.escape(popup.id) + active + " > " + button
        : "",
    };
  }
  const area = resume + " .resume-right-side .resumeGreet";
  const next = all(detail, area + " .btn-continue-wrap button");
  const target = area + " button.btn-greet";
  const buttons = all(detail, target);
  if (next.length === 1 && text(next[0]) === "继续沟通" && !buttons.length) {
    return { contacted: true };
  }
  const collected = all(
    detail,
    resume + " .resume-right-side .like-icon-and-text"
  );
  if (
    collected.length !== 1 ||
    !collected[0].querySelector(".like-icon-active") ||
    text(collected[0].querySelector(".btn-text")) !== "已收藏"
  )
    return {};
  if (
    next.length ||
    buttons.length !== 1 ||
    !enabled(buttons[0]) ||
    text(buttons[0]) !== "打招呼"
  )
    return {};
  return { greet: "#" + CSS.escape(dialogId) + active + " " + target };
}

const errors = {
  LOGIN_EXPIRED: "BOSS 登录已失效",
  BOSS_VERIFICATION_REQUIRED: "BOSS 需要安全验证",
  BOSS_ENTITLEMENT_REQUIRED: "BOSS 沟通权益不足",
  DETAIL_CHANGED: "候选人详情已变化，已停止打招呼",
  DIALOG_BLOCKED: "候选人详情被其他弹窗遮挡",
  TASK_STOPPED: "任务已停止",
  GREETING_CONFIRM_FAILED: "已发送招呼，提示弹窗未能关闭",
  GREET_CONFIRM_READ_FAILED: "无法确认当前候选人沟通状态",
};

export async function greetBossRecommendDetail(
  tabId,
  dialogId,
  isStopped = () => false
) {
  const api = window.api;
  let sent = false;
  const stop = (code, variant) => {
    const reason = { code, message: errors[code] };
    return sent
      ? { ok: true, stopReason: reason }
      : { ok: false, ...reason, stop: true, variant };
  };
  if (!dialogId) return stop("DETAIL_CHANGED");
  const read = async () => {
    const tab = (await api.tabs.list()).find((item) => item.id === tabId);
    if (!tab || isBossLoginLocation(tab.url)) return { code: "LOGIN_EXPIRED" };
    const entitlement = await detectBossEntitlementDialog(tabId);
    if (entitlement.found)
      return {
        code: "BOSS_ENTITLEMENT_REQUIRED",
        variant: entitlement.variant,
      };
    const response = await api.automation.evalOnTab({
      tabId,
      code: `(${probeDetailGreeting.toString()})(${JSON.stringify(
        dialogId
      )}, ${isBossVerificationDocument.toString()})`,
    });
    if (!response?.ok || !response.result)
      return { code: "GREET_CONFIRM_READ_FAILED" };
    return response.result;
  };
  const click = (selector) =>
    api.automation.clickOnTab({
      tabId,
      selector,
      requireVisible: true,
      strictHitTest: true,
      pressHoldMs: 50,
    });
  try {
    const initial = await read();
    if (isStopped()) return stop("TASK_STOPPED");
    if (initial.code) return stop(initial.code, initial.variant);
    if (initial.sent) return stop("DIALOG_BLOCKED");
    if (initial.contacted) return { code: "ALREADY_COMMUNICATED" };
    if (!initial.greet)
      return {
        ok: false,
        code: "GREET_BTN_NOT_FOUND",
        message: "详情中没有可用的打招呼按钮",
      };

    // 只提交一次。即使释放前目标变化，也只观察结果，绝不补发。
    const clicked = await click(initial.greet);
    const end = Date.now() + 6000;
    let confirmed = false;
    let continued = false;
    let promptVisible = false;
    do {
      const state = await read();
      if (state.code) return stop(state.code, state.variant);
      promptVisible = Boolean(state.sent);
      if (promptVisible) {
        sent = true;
        if (isStopped()) return stop("TASK_STOPPED");
        if (!confirmed && state.confirm) {
          confirmed = true;
          const ack = await click(state.confirm);
          if (!ack?.ok) return stop("GREETING_CONFIRM_FAILED");
        }
      } else if (state.contacted) {
        // 给稍晚出现的提示一次检测机会，无提示账号不必等待整个超时。
        if (continued || confirmed) return { ok: true };
        sent = true;
        continued = true;
      }
      if (isStopped()) return stop("TASK_STOPPED");
      await new Promise((resolve) => setTimeout(resolve, 300));
    } while (Date.now() < end);
    if (promptVisible) return stop("GREETING_CONFIRM_FAILED");
    if (sent) return { ok: true };
    return {
      ok: false,
      code: clicked?.ok ? "GREET_ACTION_NOT_CONFIRMED" : "GREET_CLICK_FAILED",
      message: "未确认详情打招呼成功，不重复发送",
    };
  } catch {
    return stop("GREET_CONFIRM_READ_FAILED");
  }
}
