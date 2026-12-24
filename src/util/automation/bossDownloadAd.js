import {
  isBossVerificationDocument,
  BOSS_VERIFICATION_REQUIRED,
  BOSS_VERIFICATION_MESSAGE,
} from "./bossVerificationPage.js";

// 在 BOSS 主文档中执行，识别截图中的居中客户端下载推广，不返回页面原文。
function probeDownloadAd(token, hasVerification) {
  if (
    location.protocol !== "https:" ||
    !/(^|\.)zhipin\.com$/i.test(location.hostname) ||
    !location.pathname.startsWith("/web/chat/") ||
    !document.body
  )
    return "ABSENT";
  const compact = (value) => String(value || "").replace(/\s+/g, "");
  if (!compact(document.body.textContent).includes("立即下载")) return "ABSENT";
  if (hasVerification()) return "VERIFICATION";
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.opacity !== "0"
    );
  };
  let recognized = false;
  const walker = document.createTreeWalker(document.body, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (compact(node.nodeValue) !== "立即下载" || !visible(node.parentElement))
      continue;
    const cta = node.parentElement.getBoundingClientRect();
    if (cta.right < innerWidth * 0.3 || cta.left > innerWidth * 0.7) continue;
    for (
      let box = node.parentElement;
      box && box !== document.body;
      box = box.parentElement
    ) {
      const r = box.getBoundingClientRect();
      if (
        r.width < 300 ||
        r.height < 220 ||
        r.left > innerWidth / 2 ||
        r.right < innerWidth / 2 ||
        r.top > innerHeight / 2 ||
        r.bottom < innerHeight / 2 ||
        !visible(box)
      )
        continue;
      const text = compact(box.innerText);
      if (
        !text.includes("立即下载") ||
        /立即购买|确认支付|开通VIP|安全验证|支付方式/.test(text)
      )
        continue;
      const title = /BOSS直聘(?:Mac|Windows|PC|桌面)?客户端/i.test(text);
      const features = [
        "快速启动，一键登录",
        "消息通知，快人一步",
        "保持在线，提高活跃",
      ].filter((label) => text.includes(label)).length;
      if (!title && features < 2) continue;
      // 不将整个 SPA 或全屏遮罩当作广告容器，不猜测关闭坐标。
      if (r.width >= innerWidth * 0.98 && r.height >= innerHeight * 0.98) break;
      recognized = true;
      for (const el of box.querySelectorAll(
        '[class*="close" i],[aria-label="关闭"],[aria-label="Close" i],[title="关闭"],[data-action="close"]'
      )) {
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
          continue;
        if (!el.contains(document.elementFromPoint(x, y))) continue;
        if (token) el.setAttribute("data-ikz-download-close", token);
        return "READY";
      }
      // 内层内容和关闭按钮可能为同一个弹窗的兄弟节点。
      if (box.matches('[role="dialog"],.dialog-wrap,.boss-popup'))
        return "BLOCKED";
    }
  }
  return recognized ? "BLOCKED" : "ABSENT";
}

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

export async function dismissBossDownloadAd(
  tabId,
  signal,
  report,
  timeoutMs = 1800
) {
  const automation = window.api.automation;
  const token = Date.now() + "-" + Math.random().toString(36).slice(2);
  const probe = async (mark) => {
    signal?.throwIfAborted();
    const result = await automation.evalOnTab({
      tabId,
      code: `(${probeDownloadAd.toString()})(${JSON.stringify(
        mark ? token : ""
      )}, ${isBossVerificationDocument.toString()})`,
    });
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
  let state = await probe(true);
  if (state === "BLOCKED") {
    await new Promise((resolve) => setTimeout(resolve, 250));
    state = await probe(true);
  }
  if (state === "ABSENT") return false;
  report(state);
  if (state !== "READY")
    fail("BOSS_DOWNLOAD_AD_BLOCKED", "未找到可安全点击的广告关闭按钮");
  signal?.throwIfAborted();
  const clicked = await automation.clickOnTab({
    tabId,
    selector: '[data-ikz-download-close="' + token + '"]',
    requireVisible: true,
    pressHoldMs: 55,
  });
  signal?.throwIfAborted();
  if (!clicked?.ok)
    fail("BOSS_DOWNLOAD_AD_CLICK_FAILED", "客户端下载广告关闭按钮点击失败");
  const end = Date.now() + timeoutMs;
  do {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if ((await probe(false)) === "ABSENT") {
      report("CLOSED");
      return true;
    }
  } while (Date.now() < end);
  fail("BOSS_DOWNLOAD_AD_REMAINS", "点击关闭后客户端下载广告仍未消失");
}
