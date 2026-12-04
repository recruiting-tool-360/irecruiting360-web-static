const VIP_MASK_SELECTOR = ".vip-mask";
const DEFAULT_BEFORE_TIMEOUT_MS = 2_000;
const DEFAULT_RETRY_TIMEOUT_MS = 3_000;
const DEFAULT_POLL_MS = 150;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function buildDetectVipMaskScript() {
  return `
(function detectBossRecommendVipMask() {
  var selector = ${JSON.stringify(VIP_MASK_SELECTOR)};

  function isVisible(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    var win = el.ownerDocument.defaultView || window;
    var style = win.getComputedStyle(el);
    return style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.visibility !== 'collapse' &&
      parseFloat(style.opacity || '1') > 0 &&
      style.pointerEvents !== 'none';
  }

  function documents() {
    var result = [{ doc: document, label: 'mainFrame' }];
    var iframes = document.querySelectorAll('iframe');
    for (var i = 0; i < iframes.length; i++) {
      try {
        if (iframes[i].contentDocument) {
          result.push({
            doc: iframes[i].contentDocument,
            label: iframes[i].src || ('iframe[' + i + ']')
          });
        }
      } catch (error) {}
    }
    return result;
  }

  var docs = documents();
  for (var di = 0; di < docs.length; di++) {
    var masks = docs[di].doc.querySelectorAll(selector);
    for (var mi = 0; mi < masks.length; mi++) {
      var mask = masks[mi];
      if (!isVisible(mask)) continue;
      var rect = mask.getBoundingClientRect();
      var style = mask.ownerDocument.defaultView.getComputedStyle(mask);
      return {
        found: true,
        selector: selector,
        foundIn: docs[di].label,
        className: String(mask.className || ''),
        text: String(mask.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 160),
        rect: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        zIndex: style.zIndex || ''
      };
    }
  }

  return { found: false };
})();
`;
}

export function isBossRecommendVipMaskOcclusion(error) {
  if (!error) return false;
  const detail = [
    error.code,
    error.message,
    error.hitClass,
    error.hitTag
  ]
    .filter(Boolean)
    .join(" ");
  return (
    /\bELEMENT_OCCLUDED\b/i.test(detail) &&
    (/\bvip-mask\b/i.test(detail) || /\bclass=["']?vip\b/i.test(detail))
  );
}

export async function waitForBossRecommendVipMaskClear(tabId, opts = {}) {
  if (
    !tabId ||
    typeof window === "undefined" ||
    typeof window.api?.automation?.evalOnTab !== "function"
  ) {
    return {
      ok: true,
      supported: false,
      mask: null,
      waitedMs: 0
    };
  }

  const timeoutMs = Math.max(0, Number(opts.timeoutMs) || 0);
  const pollMs = Math.max(20, Number(opts.pollMs) || DEFAULT_POLL_MS);
  const startedAt = Date.now();
  let lastMask = null;

  do {
    try {
      const response = await window.api.automation.evalOnTab({
        tabId,
        code: buildDetectVipMaskScript()
      });
      if (!response?.ok) {
        return {
          ok: true,
          supported: false,
          mask: lastMask,
          waitedMs: Date.now() - startedAt,
          diagnostic: response?.error?.message || response?.error?.code || "EVAL_FAILED"
        };
      }
      const detected = response.result || { found: false };
      if (!detected.found) {
        return {
          ok: true,
          supported: true,
          mask: null,
          waitedMs: Date.now() - startedAt
        };
      }
      lastMask = detected;
    } catch (error) {
      return {
        ok: true,
        supported: false,
        mask: lastMask,
        waitedMs: Date.now() - startedAt,
        diagnostic: error?.message || String(error)
      };
    }

    if (Date.now() - startedAt >= timeoutMs) break;
    await sleep(Math.min(pollMs, Math.max(0, timeoutMs - (Date.now() - startedAt))));
  } while (Date.now() - startedAt <= timeoutMs);

  return {
    ok: false,
    supported: true,
    mask: lastMask,
    waitedMs: Date.now() - startedAt
  };
}

export async function runBossRecommendClickWithVipMaskGuard(
  tabId,
  click,
  opts = {}
) {
  if (typeof click !== "function") {
    throw new TypeError("click callback required");
  }

  const beforeTimeoutMs = Math.max(
    0,
    Number(opts.beforeTimeoutMs) || DEFAULT_BEFORE_TIMEOUT_MS
  );
  const retryTimeoutMs = Math.max(
    0,
    Number(opts.retryTimeoutMs) || DEFAULT_RETRY_TIMEOUT_MS
  );

  const before = await waitForBossRecommendVipMaskClear(tabId, {
    timeoutMs: beforeTimeoutMs
  });
  if (!before.ok) {
    return {
      ok: false,
      error: {
        code: "BOSS_PAGE_OCCLUDED",
        message:
          `BOSS推荐页仍被 ${before.mask?.className || VIP_MASK_SELECTOR} 覆盖，` +
          `已等待 ${before.waitedMs}ms，拒绝继续点击`
      },
      data: { vipMask: before.mask },
      logs: []
    };
  }

  const first = await click();
  if (first?.ok || !isBossRecommendVipMaskOcclusion(first?.error)) {
    return first;
  }

  const retry = await waitForBossRecommendVipMaskClear(tabId, {
    timeoutMs: retryTimeoutMs
  });
  if (!retry.ok) {
    return {
      ok: false,
      error: {
        code: "BOSS_PAGE_OCCLUDED",
        message:
          `BOSS推荐页点击被 vip-mask 拦截，等待 ${retry.waitedMs}ms 后遮罩仍未消失；` +
          `原错误: ${first?.error?.message || "ELEMENT_OCCLUDED"}`
      },
      data: { vipMask: retry.mask },
      logs: Array.isArray(first?.logs) ? first.logs : []
    };
  }

  return click();
}

export default {
  isBossRecommendVipMaskOcclusion,
  runBossRecommendClickWithVipMaskGuard,
  waitForBossRecommendVipMaskClear
};
