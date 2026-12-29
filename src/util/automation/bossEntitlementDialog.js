import { nativeSelector } from "./bossNativeSelector.js";

/**
 * BOSS 升级权益弹窗检测。
 *
 * 推荐牛人打开详情（查看权益）与互动页发起沟通（沟通权益）会弹出商业付费窗。
 * BOSS 目前至少两套灰度皮肤，查看 / 沟通共用同一套骨架，只是标题或顶栏文案不同。
 *
 * 新皮肤（v4）：
 *   .business-block-content + .title-text「查看权益不足 / 开聊权益不足」
 *   支付区 .prop-pay-order / .pay-qrcode-v1
 *
 * 旧皮肤（vip2）：
 *   .business-block-dialog + .vip2-layout + .payment-layout-v2
 *   对比表文案「每日沟通总量」+「VIP账号 / 商品需付」
 *   没有「权益不足」标题
 *
 * 不使用动态 id="boss-dynamic-dialog-*"。
 */

export const BOSS_ENTITLEMENT_REQUIRED = "BOSS_ENTITLEMENT_REQUIRED";

const DIALOG_SELECTORS = [
  '.dialog-wrap.active[data-type="boss-dialog"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  ".boss-popup",
  ".business-block-dialog",
  ".business-block-content",
];

/** 新皮肤独有结构：标题区 / 新支付区。两边都有的 .business-block-wrap 不当判别条件。 */
const CURRENT_LAYOUT_SELECTOR = [
  ".business-block-content",
  ".business-block-header",
  ".title-text",
  ".prop-pay-order",
  ".pay-qrcode-v1",
].join(", ");

/** 旧皮肤独有结构：vip2 对比表 / 旧支付区。 */
const LEGACY_LAYOUT_SELECTOR = [
  ".business-block-dialog",
  ".vip2-layout",
  ".payment-layout-v2",
  ".rights-table-vip",
].join(", ");

const TITLE_SELECTOR =
  ".title-text, .business-block-header .header, .business-block-header h3";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function classifyBossEntitlementDialog({
  currentLayout = false,
  legacyLayout = false,
  title = "",
  text = ""
} = {}) {
  const compactTitle = String(title || "").replace(/\s+/g, "");
  const compactText = String(text || "").replace(/\s+/g, "");
  if (/今日查看人数已达上限[，,。]?需付费购买/.test(compactText)) return "view-limit";
  if (/该职位今日沟通数已达上限[，,。]?付费解锁上限/.test(compactText)) return "chat-limit";

  const hasCurrentCopy =
    compactTitle.includes("权益不足") || compactText.includes("权益不足");
  if (currentLayout && hasCurrentCopy) return "current";

  const hasLegacyCopy =
    compactText.includes("每日沟通总量") &&
    (compactText.includes("VIP账号") || compactText.includes("商品需付"));
  const hasRightsCheckout = ["每日主动查看", "每日沟通总量", "商品需付", "VIP账号"]
    .every(label => compactText.includes(label));
  if (hasRightsCheckout || (legacyLayout && hasLegacyCopy)) return "legacy";
  return "";
}

function buildDetectBossEntitlementDialogScript() {
  return `
(function detectBossEntitlementDialog() {
  var classifyBossEntitlementDialog = ${classifyBossEntitlementDialog.toString()};
  function isVisible(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    var win = el.ownerDocument.defaultView || window;
    var style = win.getComputedStyle(el);
    return style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      parseFloat(style.opacity || '1') > 0;
  }

  function documents() {
    var result = [{ doc: document, label: 'mainFrame', frameIndex: -1 }];
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) {
      try {
        if (iframes[i].contentDocument) {
          result.push({
            doc: iframes[i].contentDocument,
            frameIndex: i,
            label: iframes[i].src || ('iframe[' + i + ']')
          });
        }
      } catch (error) {}
    }
    return result;
  }

  function normalize(text) {
    return String(text || '').replace(/\\s+/g, '');
  }

  function findCloseSelector(dialog) {
    var locate = ${nativeSelector};
    var candidates = Array.from(dialog.querySelectorAll('.boss-popup__close')).map(function (node) {
      return isVisible(node) ? node : node.querySelector('.icon-close');
    }).filter(isVisible);
    if (candidates.length !== 1) return null;
    var closeTarget = candidates[0];
    var frames = docs.map(function (entry) { return entry.doc; });
    var base = ${JSON.stringify(DIALOG_SELECTORS)}
      .filter(function (selector) { return dialog.matches(selector); })
      .join('');
    var scope = locate(dialog, base, frames);
    if (!scope) return null;
    var button = closeTarget.matches('.boss-popup__close')
      ? '.boss-popup__close' : '.boss-popup__close .icon-close';
    return locate(closeTarget, scope + ' ' + button, frames);
  }

  var docs = documents();
  for (var di = 0; di < docs.length; di++) {
    var dialogs = docs[di].doc.querySelectorAll(${JSON.stringify(DIALOG_SELECTORS.join(", "))});
    for (var i = 0; i < dialogs.length; i++) {
      var dialog = dialogs[i];
      if (!isVisible(dialog)) continue;

      var titleEl = dialog.querySelector(${JSON.stringify(TITLE_SELECTOR)});
      var title = normalize(titleEl && titleEl.textContent);
      var rawText = String(dialog.innerText || '').replace(/\\s+/g, ' ').trim();
      var variant = classifyBossEntitlementDialog({
        currentLayout: dialog.matches(${JSON.stringify(CURRENT_LAYOUT_SELECTOR)}) || !!dialog.querySelector(${JSON.stringify(CURRENT_LAYOUT_SELECTOR)}),
        legacyLayout: dialog.matches(${JSON.stringify(LEGACY_LAYOUT_SELECTOR)}) || !!dialog.querySelector(${JSON.stringify(LEGACY_LAYOUT_SELECTOR)}),
        title: title,
        text: rawText
      });
      if (variant) {
        return {
          found: true,
          variant: variant,
          foundIn: docs[di].label,
          frameIndex: docs[di].frameIndex,
          text: rawText.slice(0, 500),
          closeSelector: findCloseSelector(dialog)
        };
      }
    }
  }
  return { found: false };
})();
`;
}

/**
 * 检测 BOSS 升级权益弹窗。timeoutMs > 0 时按 pollMs 轮询，适合放在真实点击之后。
 */
export async function detectBossEntitlementDialog(
  tabId,
  { timeoutMs = 0, pollMs = 180 } = {}
) {
  if (
    !tabId ||
    typeof window === "undefined" ||
    typeof window.api?.automation?.evalOnTab !== "function"
  ) {
    return { found: false };
  }

  const startedAt = Date.now();
  let last = { found: false };
  do {
    const result = await window.api.automation.evalOnTab({
      tabId,
      code: buildDetectBossEntitlementDialogScript(),
    });
    if (!result?.ok) {
      throw new Error(
        result?.error?.message ||
          result?.error?.code ||
          "读取 BOSS 升级权益弹窗失败"
      );
    }
    last = result.result || { found: false };
    if (last.found) {
      return { ...last, elapsedMs: Date.now() - startedAt };
    }
    if (Date.now() - startedAt >= timeoutMs) break;
    await sleep(Math.min(pollMs, Math.max(0, timeoutMs - (Date.now() - startedAt))));
  } while (Date.now() - startedAt <= timeoutMs);

  return { ...last, found: false, elapsedMs: Date.now() - startedAt };
}

/** 点击受遮挡时只读复查。页面不可读时保留原点击错误。 */
export async function probeOccludedEntitlement(tabId, error) {
  if (error?.code !== "ELEMENT_OCCLUDED") return null;
  try {
    const dialog = await detectBossEntitlementDialog(tabId, { timeoutMs: 900 });
    return dialog.found ? dialog : null;
  } catch {
    return null;
  }
}

/**
 * 只点击权益弹窗右上角关闭按钮，不操作购买、支付或遮罩下层页面。
 * 关闭失败不抛出，调用方仍应使用 BOSS_ENTITLEMENT_REQUIRED 结束当前职位。
 */
export async function closeBossEntitlementDialog(tabId, detected = null) {
  if (
    !tabId ||
    typeof window === "undefined" ||
    typeof window.api?.automation?.clickOnTab !== "function"
  ) {
    return { closed: false, errorCode: "BOSS_ENTITLEMENT_CLOSE_UNAVAILABLE" };
  }

  try {
    // 关闭前复核弹窗类型和所在文档，不能让旧位置落到普通弹窗上。
    const current = await detectBossEntitlementDialog(tabId, {
      timeoutMs: detected?.found ? 0 : 250,
      pollMs: 100,
    });
    if (!current?.found) return { closed: true, skipped: true };
    if (detected?.found && (
      detected.variant !== current.variant ||
      detected.foundIn !== current.foundIn ||
      detected.frameIndex !== current.frameIndex
    )) {
      return { closed: false, errorCode: "BOSS_ENTITLEMENT_CLOSE_NOT_FOUND" };
    }
    if (!current.closeSelector) {
      return { closed: false, errorCode: "BOSS_ENTITLEMENT_CLOSE_NOT_FOUND" };
    }

    const clickResult = await window.api.automation.clickOnTab({
      tabId,
      selector: current.closeSelector,
      replyGuard: { frameIndex: current.frameIndex },
      requireVisible: true,
    });
    if (!clickResult?.ok) {
      return {
        closed: false,
        errorCode:
          clickResult?.error?.code || "BOSS_ENTITLEMENT_CLOSE_CLICK_FAILED",
      };
    }

    const remaining = await detectBossEntitlementDialog(tabId, {
      timeoutMs: 600,
      pollMs: 120,
    });
    return remaining?.found
      ? { closed: false, errorCode: "BOSS_ENTITLEMENT_DIALOG_REMAINS" }
      : { closed: true };
  } catch (error) {
    return {
      closed: false,
      errorCode: error?.code || "BOSS_ENTITLEMENT_CLOSE_FAILED",
      errorMessage: error?.message || String(error),
    };
  }
}

export default {
  BOSS_ENTITLEMENT_REQUIRED,
  classifyBossEntitlementDialog,
  closeBossEntitlementDialog,
  detectBossEntitlementDialog,
};
