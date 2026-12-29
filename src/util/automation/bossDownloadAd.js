import {
  isBossVerificationDocument,
  BOSS_VERIFICATION_REQUIRED,
  BOSS_VERIFICATION_MESSAGE,
} from "./bossVerificationPage.js";

// 在 BOSS 主文档中执行，识别截图中的居中客户端下载推广，不返回页面原文。
function probeDownloadAd(token, hasVerification, checking) {
  if (
    location.protocol !== "https:" ||
    !/(^|\.)zhipin\.com$/i.test(location.hostname) ||
    !location.pathname.startsWith("/web/chat/") ||
    !document.body
  )
    return "ABSENT";
  const compact = (value) => String(value || "").replace(/\s+/g, "");
  if (hasVerification()) return "VERIFICATION";
  // 退出动画可能只把节点平移到视口外，保留尺寸和指针事件。
  const renderedInViewport = (el, style) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.right > 0 &&
      rect.bottom > 0 &&
      rect.left < innerWidth &&
      rect.top < innerHeight &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.visibility !== "collapse"
    );
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    return renderedInViewport(el, style) && style.opacity !== "0";
  };
  // 透明元素仍能截获鼠标事件，退出动画期间不能仅凭 opacity 放行。
  const blocksInteraction = (el) => {
    const style = getComputedStyle(el);
    return renderedInViewport(el, style) && style.pointerEvents !== "none";
  };
  const safeClose = (el, r, root) => {
    const b = el.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    if (
      !visible(el) ||
      b.width > 64 ||
      b.height > 64 ||
      Math.abs(r.right - x) > 64 ||
      Math.abs(y - r.top) > 64 ||
      el.closest(
        'a[href]:not([href="#"]):not([href="javascript:;"]):not([href="javascript:void(0)"]),[disabled],[aria-disabled="true"]'
      ) ||
      !/^(?:关闭|close|×|x|✕)?$/i.test(compact(el.textContent))
    )
      return "BLOCKED";
    if (!el.contains(document.elementFromPoint(x, y))) return "BLOCKED";
    if (!checking) {
      el.setAttribute("data-ikz-download-close", token);
      root.setAttribute("data-ikz-download-root", token);
    }
    return "READY";
  };
  // 动画期间 active 类或广告内容可能先消失，只追踪本轮点击的弹窗。
  if (checking) {
    const root = document.querySelector(
      '[data-ikz-download-root="' + token + '"]'
    );
    if (
      root &&
      Array.from(
        root.querySelectorAll(
          ":scope > .boss-layer__wrapper, :scope > .dialog-bosszp-download"
        )
      ).some(
        (el) =>
          blocksInteraction(el) ||
          (el.matches(".dialog-bosszp-download") && visible(el))
      )
    )
      return "BLOCKED";
  }
  const dialogs = Array.from(
    document.querySelectorAll(
      '.dialog-wrap.active[data-type="boss-dialog"] > .dialog-bosszp-download'
    )
  ).filter(visible);
  if (!dialogs.length) return "ABSENT";
  if (dialogs.length !== 1) return "BLOCKED";
  const box = dialogs[0];
  const buttons = box.querySelectorAll(":scope > .boss-popup__close");
  if (
    !box.querySelector("img.bosszp-bg") ||
    !box.querySelector("a.bosszp-btn") ||
    buttons.length !== 1 ||
    !buttons[0].querySelector("i.icon-close") ||
    /立即购买|确认支付|开通VIP|安全验证|支付方式/.test(compact(box.innerText))
  )
    return "BLOCKED";
  return safeClose(buttons[0], box.getBoundingClientRect(), box.parentElement);
}

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

export async function dismissBossDownloadAd(
  tabId,
  signal,
  report,
  timeoutMs = 2000
) {
  const automation = window.api.automation;
  const token = Date.now() + "-" + Math.random().toString(36).slice(2);
  let marked = false;
  const probe = async (checking = false) => {
    signal?.throwIfAborted();
    const result = await automation.evalOnTab({
      tabId,
      code: `(${probeDownloadAd.toString()})(${JSON.stringify(
        token
      )}, ${isBossVerificationDocument.toString()}, ${checking})`,
    });
    if (!checking && result?.result === "READY") marked = true;
    signal?.throwIfAborted();
    if (!result?.ok)
      fail(
        result?.error?.code || "BOSS_DOWNLOAD_AD_PROBE_FAILED",
        "检查客户端下载广告失败"
      );
    if (result.result === "VERIFICATION")
      fail(BOSS_VERIFICATION_REQUIRED, BOSS_VERIFICATION_MESSAGE);
    return result.result;
  };
  try {
    let state = await probe();
    if (state === "BLOCKED") {
      await new Promise((resolve) => setTimeout(resolve, 250));
      state = await probe();
    }
    if (state === "ABSENT") return false;
    report(state);
    if (state !== "READY")
      fail("BOSS_DOWNLOAD_AD_BLOCKED", "未找到可安全点击的广告关闭按钮");
    signal?.throwIfAborted();
    const clicked = await automation.clickOnTab({
      tabId,
      // 严格命中复查时也校验所属弹窗，防止其他弹窗复用原关闭节点。
      selector:
        `.dialog-wrap.active[data-type="boss-dialog"][data-ikz-download-root="${token}"]` +
        ` > .dialog-bosszp-download > .boss-popup__close[data-ikz-download-close="${token}"]`,
      requireVisible: true,
      strictHitTest: true,
      pressHoldMs: 55,
    });
    signal?.throwIfAborted();
    if (!clicked?.ok)
      fail("BOSS_DOWNLOAD_AD_CLICK_FAILED", "客户端下载广告关闭按钮点击失败");
    const end = Date.now() + timeoutMs;
    let absentCount = 0;
    do {
      await new Promise((resolve) => setTimeout(resolve, 100));
      absentCount = (await probe(true)) === "ABSENT" ? absentCount + 1 : 0;
      if (absentCount === 2) {
        report("CLOSED");
        return true;
      }
    } while (Date.now() < end);
    fail("BOSS_DOWNLOAD_AD_REMAINS", "点击关闭后客户端下载广告仍未消失");
  } finally {
    // 不让清理失败覆盖原始错误，尤其是标签页已经关闭时。
    if (marked)
      try {
        await automation.evalOnTab({
          tabId,
          code: `(() => {
          for (const key of ["data-ikz-download-close", "data-ikz-download-root"]) {
            document.querySelector('[' + key + '="${token}"]')?.removeAttribute(key);
          }
        })()`,
        });
      } catch {
        /* 页面已离开 */
      }
  }
}
