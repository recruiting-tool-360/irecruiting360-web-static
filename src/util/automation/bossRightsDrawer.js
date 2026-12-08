/**
 * BOSS 权益右侧抽屉关闭。
 *
 * 账号权益和单独职位权益都由右侧 H5 iframe 承载，打开时主页面存在
 * `.iframe-box-shade`。点击抽屉左侧的遮罩区域可以关闭抽屉，这里只选择
 * 遮罩自身的空白点击点，不使用 DOM click，也不点击抽屉内部或侧栏。
 */

const RIGHTS_IFRAME_SELECTOR = [
  'iframe[src*="/vip/paid_rights_use"]',
  'iframe[src*="/vip/privilege/boss"]',
].join(",");
const SHADE_SELECTOR = ".iframe-box-shade";
const DEFAULT_CLOSE_TIMEOUT_MS = 3_000;
const DEFAULT_OPEN_WAIT_MS = 1_200;
const DEFAULT_POLL_MS = 100;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new Error(String(signal.reason || "BOSS 权益抽屉关闭已取消"));
}

function createCloseError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function computeBossRightsDrawerDismissPoint({
  viewportWidth,
  viewportHeight,
  drawerLeft,
  shadeLeft,
  shadeTop,
  shadeRight,
  shadeBottom,
} = {}) {
  const width = Number(viewportWidth);
  const height = Number(viewportHeight);
  const drawerBoundary = Number(drawerLeft);
  const left = Number(shadeLeft);
  const top = Number(shadeTop);
  const right = Number(shadeRight);
  const bottom = Number(shadeBottom);
  if (
    ![width, height, drawerBoundary, left, top, right, bottom].every(
      Number.isFinite
    ) ||
    width <= 0 ||
    height <= 0 ||
    right <= left ||
    bottom <= top
  ) {
    return null;
  }

  const safeRight = Math.min(right, drawerBoundary - 12, width - 8);
  const safeLeft = Math.max(left + 8, 0);
  if (safeRight <= safeLeft) return null;

  const y = clamp(Math.round(height * 0.5), top + 8, bottom - 8);
  const preferredX = Math.min(Math.round(drawerBoundary - 96), width * 0.5);
  const x = clamp(Math.round(preferredX), safeLeft, safeRight);
  return { x, y: Math.round(y) };
}

export function buildBossRightsDrawerProbeScript() {
  return `(function(){
    var rightsSelector = ${JSON.stringify(RIGHTS_IFRAME_SELECTOR)};
    var shadeSelector = ${JSON.stringify(SHADE_SELECTOR)};
    function visible(el) {
      if (!el || el.isConnected === false) return false;
      var rect = el.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return false;
      var style = null;
      try {
        style = el.ownerDocument.defaultView.getComputedStyle(el);
      } catch (e) {}
      if (!style) return true;
      return style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.visibility !== 'collapse' &&
        Number(style.opacity == null ? 1 : style.opacity) > 0 &&
        style.pointerEvents !== 'none';
    }
    function rectOf(el) {
      var rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      };
    }
    var frames = Array.prototype.slice.call(
      document.querySelectorAll(rightsSelector)
    ).filter(visible);
    var shades = Array.prototype.slice.call(
      document.querySelectorAll(shadeSelector)
    ).filter(visible);
    var drawer = frames[0] || null;
    var drawerRect = drawer ? rectOf(drawer) : null;
    var viewport = {
      width: Math.max(0, window.innerWidth || document.documentElement.clientWidth || 0),
      height: Math.max(0, window.innerHeight || document.documentElement.clientHeight || 0)
    };
    var point = null;
    var hit = null;
    for (var i = 0; i < shades.length && !point; i += 1) {
      var shade = shades[i];
      var shadeRect = rectOf(shade);
      if (!drawerRect || viewport.width <= 0 || viewport.height <= 0) break;
      var safeRight = Math.min(shadeRect.right, drawerRect.left - 12, viewport.width - 8);
      var safeLeft = Math.max(shadeRect.left + 8, 0);
      if (safeRight <= safeLeft) continue;
      var y = Math.round(Math.min(
        Math.max(viewport.height * 0.5, shadeRect.top + 8),
        shadeRect.bottom - 8
      ));
      var preferredX = Math.min(drawerRect.left - 96, viewport.width * 0.5);
      var x = Math.round(Math.min(Math.max(preferredX, safeLeft), safeRight));
      var candidate = document.elementFromPoint(x, y);
      if (candidate !== shade) continue;
      point = { x: x, y: y };
      hit = {
        tag: String(candidate.tagName || '').toLowerCase(),
        className: String(candidate.className || '').slice(0, 120)
      };
    }
    return {
      origin: location.origin,
      pathname: location.pathname,
      open: Boolean(drawer),
      shadeVisible: shades.length > 0,
      viewport: viewport,
      drawerRect: drawerRect,
      shadeCount: shades.length,
      point: point,
      hit: hit
    };
  })()`;
}

async function readProbe(tabId) {
  const result = await window.api.automation.evalOnTab({
    tabId,
    code: buildBossRightsDrawerProbeScript(),
  });
  if (!result?.ok) {
    throw createCloseError(
      result?.error?.code || "BOSS_RIGHTS_DRAWER_PROBE_FAILED",
      result?.error?.message || "读取 BOSS 权益抽屉状态失败"
    );
  }
  if (
    typeof result.result?.open !== "boolean" ||
    typeof result.result?.shadeVisible !== "boolean"
  ) {
    throw createCloseError(
      "BOSS_RIGHTS_DRAWER_PROBE_FAILED",
      "权益抽屉探测结果不完整"
    );
  }
  return result.result;
}

async function sendMouseClick(tabId, point, pressHoldMs, signal) {
  const automation = window.api.automation;
  const base = {
    tabId,
    method: "Input.dispatchMouseEvent",
    params: {
      x: point.x,
      y: point.y,
      button: "left",
      buttons: 1,
      clickCount: 1,
      modifiers: 0,
    },
  };
  const moved = await automation.sendCdp({
    ...base,
    params: { ...base.params, type: "mouseMoved", button: "none", buttons: 0 },
  });
  if (!moved?.ok) {
    throw createCloseError(
      moved?.error?.code || "BOSS_RIGHTS_DRAWER_MOVE_FAILED",
      moved?.error?.message || "移动鼠标到 BOSS 权益遮罩失败"
    );
  }
  throwIfAborted(signal);
  const pressed = await automation.sendCdp({
    ...base,
    params: { ...base.params, type: "mousePressed" },
  });
  if (!pressed?.ok) {
    throw createCloseError(
      pressed?.error?.code || "BOSS_RIGHTS_DRAWER_CLICK_FAILED",
      pressed?.error?.message || "点击 BOSS 权益遮罩失败"
    );
  }
  await sleep(pressHoldMs);
  const released = await automation.sendCdp({
    ...base,
    params: { ...base.params, type: "mouseReleased", buttons: 0 },
  });
  if (!released?.ok) {
    throw createCloseError(
      released?.error?.code || "BOSS_RIGHTS_DRAWER_RELEASE_FAILED",
      released?.error?.message || "释放 BOSS 权益遮罩点击失败"
    );
  }
}

async function waitForDrawerClosed(probePage, timeoutMs, pollMs, signal) {
  const startedAt = Date.now();
  let last = null;
  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    last = await probePage();
    if (!last.open && !last.shadeVisible) return last;
    await sleep(pollMs);
  }
  throwIfAborted(signal);
  return last;
}

/**
 * 关闭当前 BOSS 权益右侧抽屉。返回 closed=false 时调用方应失败关闭当前阶段。
 */
export async function closeBossRightsDrawer(
  tabId,
  {
    openWaitMs = DEFAULT_OPEN_WAIT_MS,
    closeTimeoutMs = DEFAULT_CLOSE_TIMEOUT_MS,
    pollMs = DEFAULT_POLL_MS,
    pressHoldMs = 55,
    allowedPaths,
    onDiagnostic,
    signal,
  } = {}
) {
  if (
    !tabId ||
    typeof window === "undefined" ||
    typeof window.api?.automation?.evalOnTab !== "function" ||
    typeof window.api?.automation?.sendCdp !== "function"
  ) {
    return {
      closed: false,
      errorCode: "BOSS_RIGHTS_DRAWER_CLOSE_UNAVAILABLE",
    };
  }

  try {
    let initialPage;
    const probePage = async () => {
      throwIfAborted(signal);
      const probe = await readProbe(tabId);
      throwIfAborted(signal);
      const path = probe.pathname?.replace(/\/+$/, "");
      if (
        (allowedPaths && !allowedPaths.includes(path)) ||
        (initialPage &&
          (probe.origin !== initialPage.origin ||
            probe.pathname !== initialPage.pathname))
      ) {
        throw createCloseError(
          "BOSS_RIGHTS_DRAWER_ROUTE_CHANGED",
          "关闭权益抽屉时页面已变化"
        );
      }
      initialPage ??= probe;
      return probe;
    };
    let probe = null;
    const openStartedAt = Date.now();
    while (Date.now() - openStartedAt < openWaitMs) {
      throwIfAborted(signal);
      probe = await probePage();
      if (probe.open && probe.shadeVisible && probe.point) break;
      await sleep(pollMs);
    }

    if (!probe?.open && !probe?.shadeVisible) {
      return { closed: true, skipped: true, reason: "drawer_not_open" };
    }
    if (!probe?.open) {
      return {
        closed: false,
        errorCode: "BOSS_RIGHTS_DRAWER_FRAME_NOT_FOUND",
        errorMessage: "检测到遮罩，但未找到账号或职位权益抽屉",
      };
    }
    if (!probe?.shadeVisible) {
      return {
        closed: false,
        errorCode: "BOSS_RIGHTS_DRAWER_SHADE_NOT_FOUND",
        errorMessage: "权益抽屉已打开，但未找到可点击的页面遮罩",
      };
    }
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const safe =
        probe.open &&
        probe.shadeVisible &&
        probe.point &&
        String(probe.hit?.className || "")
          .split(/\s+/)
          .includes("iframe-box-shade");
      if (!safe) {
        onDiagnostic?.({
          attempt,
          before: probe,
          openWaitMs: Date.now() - openStartedAt,
        });
        return {
          closed: false,
          errorCode:
            attempt === 1
              ? "BOSS_RIGHTS_DRAWER_SAFE_POINT_NOT_FOUND"
              : "BOSS_RIGHTS_DRAWER_REMAINS",
          errorMessage: "权益抽屉未关闭，当前没有安全的遮罩点击位置",
        };
      }

      const clickStarted = Date.now();
      await sendMouseClick(tabId, probe.point, pressHoldMs, signal);
      const waitStarted = Date.now();
      const after = await waitForDrawerClosed(
        probePage,
        closeTimeoutMs,
        pollMs,
        signal
      );
      onDiagnostic?.({
        attempt,
        before: probe,
        after,
        clickMs: waitStarted - clickStarted,
        pollMs: Date.now() - waitStarted,
        elapsedMs: Date.now() - openStartedAt,
      });
      if (after && !after.open && !after.shadeVisible) {
        return { closed: true, point: probe.point };
      }
      if (attempt === 1) {
        probe = await probePage();
        if (!probe.open && !probe.shadeVisible) return { closed: true };
      }
    }
    return {
      closed: false,
      errorCode: "BOSS_RIGHTS_DRAWER_REMAINS",
      errorMessage: "点击抽屉左侧遮罩后，权益抽屉或遮罩仍未关闭",
    };
  } catch (error) {
    return {
      closed: false,
      errorCode: error?.code || "BOSS_RIGHTS_DRAWER_CLOSE_FAILED",
      errorMessage: error?.message || String(error),
    };
  }
}

export default {
  buildBossRightsDrawerProbeScript,
  closeBossRightsDrawer,
  computeBossRightsDrawerDismissPoint,
};
