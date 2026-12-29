import { captureError, runResumeDrag, withinDeadline } from "./resumeCaptureGuard.js";
import { scrollMetrics, scrollOutcome, scrollFailureFields } from "./resumeScrollDiagnostics.js";
import { attachmentLayoutChanges } from "../../../shared/runtimeLog.mjs";
import { captureRuntimeTask, runtimeEvent, runtimeFailure } from "../runtimeLog.js";
function measureResumeSlice(options) {
  function visible(element) {
    const bounds = element.getBoundingClientRect();
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    return (
      bounds.width > 0 &&
      bounds.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      Number(style.opacity || "1") > 0
    );
  }
  function findCanvases(doc, depth = 0, collected = []) {
    if (depth > 8) return collected;
    for (const canvas of doc.querySelectorAll("div#resume canvas#resume")) {
      if (visible(canvas)) {
        collected.push({
          canvas,
          frameUrl: doc.defaultView?.location?.href || doc.URL || "",
        });
      }
    }
    for (const frame of doc.querySelectorAll("iframe")) {
      try {
        if (!visible(frame) || !frame.contentDocument) continue;
        findCanvases(frame.contentDocument, depth + 1, collected);
      } catch {}
    }
    return collected;
  }
  function offset(doc) {
    let left = 0;
    let top = 0;
    while (doc !== document) {
      const frame = doc.defaultView.frameElement;
      if (!frame) throw new Error("RESUME_FRAME_NOT_ACCESSIBLE");
      const bounds = frame.getBoundingClientRect();
      if (
        Math.abs(bounds.width - frame.offsetWidth) > 2 ||
        Math.abs(bounds.height - frame.offsetHeight) > 2
      ) {
        throw new Error("RESUME_FRAME_SCALED");
      }
      left += bounds.left + frame.clientLeft;
      top += bounds.top + frame.clientTop;
      doc = frame.ownerDocument;
    }
    return { left, top };
  }
  function globalBounds(element) {
    const bounds = element.getBoundingClientRect();
    const origin = offset(element.ownerDocument);
    return {
      left: origin.left + bounds.left,
      top: origin.top + bounds.top,
      right: origin.left + bounds.right,
      bottom: origin.top + bounds.bottom,
      width: bounds.width,
      height: bounds.height,
    };
  }
  function usesRecommendFrameViewport(element) {
    const doc = element.ownerDocument;
    // 锁滚 body 会随列表滚动偏移；祖先链中的宿主 iframe 会按自身内容区参与裁剪。
    return element === doc.body &&
      element.classList.contains("boss-layer__lock-scroll") &&
      /^\/web\/frame\/recommend\/?$/.test(doc.defaultView.location.pathname) &&
      Boolean(doc.defaultView.frameElement);
  }
  function describeInputTarget(x, y) {
    let doc = document;
    let localX = x;
    let localY = y;
    let frameDepth = 0;
    while (doc && frameDepth <= 8) {
      const element = doc.elementFromPoint(localX, localY);
      if (!element) return null;
      let childDocument = null;
      if (element.tagName === "IFRAME") {
        try {
          childDocument = element.contentDocument;
        } catch {}
      }
      if (!childDocument) {
        return {
          frameDepth,
          tag: element.tagName,
          id: element.id || "",
          className: String(element.className || "").slice(0, 120),
          insideScroller: Boolean(
            scroller &&
              element.ownerDocument === scroller.ownerDocument &&
              scroller.contains(element)
          ),
        };
      }
      const bounds = element.getBoundingClientRect();
      localX -= bounds.left + element.clientLeft;
      localY -= bounds.top + element.clientTop;
      doc = childDocument;
      frameDepth++;
    }
    return { frameDepth, tag: "UNKNOWN" };
  }
  function inputX(bounds, alternate) {
    if (!alternate || !scroller) return bounds.left + bounds.width / 2;
    const nonClientRight = Math.max(
      1,
      bounds.width -
        Number(scroller.clientWidth || 0) -
        Number(scroller.clientLeft || 0)
    );
    return bounds.right - Math.max(2, nonClientRight / 2);
  }
  function buildScrollbarInput(
    fromScrollTop,
    targetScrollTop,
    reason,
    dragSteps
  ) {
    if (!scroller) return null;
    const bounds = globalBounds(scroller);
    const scrollHeight = Number(scroller.scrollHeight) || 0;
    const clientHeight = Number(scroller.clientHeight) || 0;
    const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
    const from = Math.max(
      0,
      Math.min(maxScrollTop, Number(fromScrollTop) || 0)
    );
    const target = Math.max(
      0,
      Math.min(maxScrollTop, Number(targetScrollTop) || 0)
    );
    if (maxScrollTop < 1 || clientHeight < 1 || Math.abs(target - from) < 1)
      return null;

    const trackTop = bounds.top + scroller.clientTop;
    const trackHeight = clientHeight;
    const thumbHeight = Math.max(
      32,
      Math.min(trackHeight, trackHeight * (clientHeight / scrollHeight))
    );
    const thumbTravel = Math.max(1, trackHeight - thumbHeight);
    const nonClientRight = Math.max(
      3,
      bounds.width - Number(scroller.clientWidth || 0)
    );
    const x = Math.round(
      Math.max(
        1,
        Math.min(window.innerWidth - 1, bounds.right - nonClientRight / 2)
      )
    );
    const startY = Math.round(
      Math.max(
        1,
        Math.min(
          window.innerHeight - 1,
          trackTop + thumbHeight / 2 + thumbTravel * (from / maxScrollTop)
        )
      )
    );
    let endY = Math.round(
      Math.max(
        1,
        Math.min(
          window.innerHeight - 1,
          trackTop + thumbHeight / 2 + thumbTravel * (target / maxScrollTop)
        )
      )
    );
    if (endY === startY && target !== from) {
      endY = Math.max(
        1,
        Math.min(window.innerHeight - 1, endY + Math.sign(target - from))
      );
    }
    return {
      reason,
      x,
      startY,
      endY,
      thumbHeight,
      trackTop,
      trackHeight,
      fromScrollTop: from,
      toScrollTop: target,
      deltaY: target - from,
      steps: dragSteps,
      target: describeInputTarget(x, startY),
    };
  }
  function viewportArea(element) {
    try {
      const bounds = globalBounds(element);
      const left = Math.max(0, bounds.left);
      const top = Math.max(0, bounds.top);
      const right = Math.min(window.innerWidth, bounds.right);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      return Math.max(0, right - left) * Math.max(0, bottom - top);
    } catch {
      return 0;
    }
  }
  const candidates = findCanvases(document).filter(
    ({ canvas }) => canvas.width > 0 && canvas.height > 0
  );
  if (!candidates.length) return { ok: false, code: "RESUME_CANVAS_NOT_FOUND" };
  const selected = candidates.reduce((best, item) =>
    viewportArea(item.canvas) > viewportArea(best.canvas) ? item : best
  );
  const { canvas } = selected;
  const root = canvas.closest("div#resume");
  const ancestors = [];
  let ancestor = canvas.parentElement;
  while (ancestor) {
    ancestors.push(ancestor);
    ancestor =
      ancestor.parentElement || ancestor.ownerDocument.defaultView.frameElement;
  }
  const frameAdjustments = [];
  if (options.repairFrameHeight) {
    ancestors.forEach((element, ancestorIndex) => {
      if (element.tagName !== "IFRAME") return;
      let frameDocument;
      try {
        frameDocument = element.contentDocument;
      } catch {
        return;
      }
      const frameRoot = frameDocument?.querySelector("div#resume");
      if (!frameRoot) return;
      const desiredHeight = Math.ceil(frameRoot.getBoundingClientRect().height);
      if (desiredHeight < 100 || element.clientHeight + 2 >= desiredHeight)
        return;
      frameAdjustments.push({
        ancestorIndex,
        frameUrl:
          frameDocument.defaultView?.location?.href || frameDocument.URL || "",
        previousHeight: element.clientHeight,
        desiredHeight,
        properties: ["height"].map((name) => ({
          name,
          value: element.style.getPropertyValue(name),
          priority: element.style.getPropertyPriority(name),
        })),
      });
      element.style.setProperty("height", `${desiredHeight}px`, "important");
    });
  }
  const isScrollable = (element) => {
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    return (
      element.scrollHeight > element.clientHeight + 1 &&
      (/auto|scroll|overlay/.test(style.overflowY) ||
        element === element.ownerDocument.scrollingElement)
    );
  };
  const detailScrollerIndex =
    options.preferResumeDetailScroller === false
      ? -1
      : ancestors.findIndex((element) =>
          element.classList?.contains("resume-detail-wrap")
        );
  const detailScroller = ancestors[detailScrollerIndex];
  const detailScrollerScrollable =
    detailScrollerIndex >= 0 && isScrollable(detailScroller);
  const resumeContentHeight =
    Number(root?.getBoundingClientRect?.().height) || 0;
  const detailScrollerContentFits = Boolean(
    detailScroller &&
      resumeContentHeight >= 100 &&
      resumeContentHeight <= detailScroller.clientHeight + 2
  );
  const detailScrollerReady =
    detailScrollerIndex >= 0 &&
    (detailScrollerScrollable || detailScrollerContentFits);
  const lockedScrollerIndex =
    Number.isInteger(options.scrollerIndex) && options.scrollerIndex >= 0
      ? options.scrollerIndex
      : -1;
  const validLockedScroller =
    lockedScrollerIndex >= 0 &&
    ancestors[lockedScrollerIndex] &&
    isScrollable(ancestors[lockedScrollerIndex]);
  const requireResumeDetailScroller =
    options.requireResumeDetailScroller === true;
  const scrollerIndex = requireResumeDetailScroller
    ? detailScrollerReady
      ? detailScrollerIndex
      : -1
    : detailScrollerReady
    ? detailScrollerIndex
    : validLockedScroller
    ? lockedScrollerIndex
    : ancestors.findIndex(isScrollable);
  const scroller = ancestors[scrollerIndex];
  let viewportAdjustment = null;
  if (options.action === "restore" && Array.isArray(options.frameAdjustments)) {
    for (const adjustment of options.frameAdjustments) {
      const frame = ancestors[adjustment.ancestorIndex];
      if (!frame || frame.tagName !== "IFRAME") continue;
      for (const property of adjustment.properties || []) {
        if (property.value)
          frame.style.setProperty(
            property.name,
            property.value,
            property.priority
          );
        else frame.style.removeProperty(property.name);
      }
    }
  }
  if (
    options.action === "restore" &&
    scroller &&
    Array.isArray(options.viewportAdjustments)
  ) {
    for (const adjustment of options.viewportAdjustments) {
      for (const property of adjustment.properties) {
        if (property.value)
          scroller.style.setProperty(
            property.name,
            property.value,
            property.priority
          );
        else scroller.style.removeProperty(property.name);
      }
    }
  }
  let scrollInput = null;
  let scrollbarInput = null;
  // Restoring scrollTop must not emit wheel input. The caller restores styles
  // first and then uses the trusted scrollbar drag path when scrolling is needed.
  if (options.action === "makeBottomReachable" && scroller) {
    const style = scroller.ownerDocument.defaultView.getComputedStyle(scroller);
    const bounds = globalBounds(scroller);
    const innerTop = bounds.top + scroller.clientTop;
    const innerBottom = innerTop + scroller.clientHeight;
    let visibleBottom = Math.min(innerBottom, window.innerHeight);
    for (const element of ancestors.slice(scrollerIndex + 1)) {
      if (usesRecommendFrameViewport(element)) continue;
      const outerStyle =
        element.ownerDocument.defaultView.getComputedStyle(element);
      if (
        element.tagName !== "IFRAME" &&
        !/auto|scroll|hidden|clip|overlay/.test(outerStyle.overflowY)
      )
        continue;
      const outerBounds = globalBounds(element);
      visibleBottom = Math.min(
        visibleBottom,
        outerBounds.top + element.clientTop + element.clientHeight
      );
    }
    const boxExtras =
      style.boxSizing === "border-box"
        ? 0
        : [
            style.paddingTop,
            style.paddingBottom,
            style.borderTopWidth,
            style.borderBottomWidth,
          ].reduce((total, value) => total + (parseFloat(value) || 0), 0);
    const visibleHeight = Math.max(0, visibleBottom - innerTop);
    const maxHeight = Math.max(1, Math.floor(visibleHeight - boxExtras));
    const previousHeight = scroller.clientHeight;
    const reduction = Math.max(0, previousHeight - maxHeight);
    if (reduction >= 1) {
      viewportAdjustment = {
        strategy: "compact",
        properties: ["max-height", "min-height"].map((name) => ({
          name,
          value: scroller.style.getPropertyValue(name),
          priority: scroller.style.getPropertyPriority(name),
        })),
        previousHeight,
        visibleHeight,
        maxHeight,
        reduction,
      };
      scroller.style.setProperty("min-height", "0px", "important");
      scroller.style.setProperty("max-height", `${maxHeight}px`, "important");
    }
  }
  if (options.action === "scroll" && scroller) {
    const bounds = globalBounds(scroller);
    const innerTop = bounds.top + scroller.clientTop;
    const innerBottom = innerTop + scroller.clientHeight;
    let visibleTop = Math.max(innerTop, 0);
    let visibleBottom = Math.min(innerBottom, window.innerHeight);
    for (const element of ancestors.slice(scrollerIndex + 1)) {
      if (usesRecommendFrameViewport(element)) continue;
      const style = element.ownerDocument.defaultView.getComputedStyle(element);
      if (
        element.tagName !== "IFRAME" &&
        !/auto|scroll|hidden|clip|overlay/.test(style.overflowY)
      )
        continue;
      const outerBounds = globalBounds(element);
      visibleTop = Math.max(visibleTop, outerBounds.top + element.clientTop);
      visibleBottom = Math.min(
        visibleBottom,
        outerBounds.top + element.clientTop + element.clientHeight
      );
    }
    // Normal slices never resize the scroller. A compacting fallback is used only
    // when BOSS clamps scrollTop before the end of the resume.
    const scrollBounds = globalBounds(scroller);
    const rootBounds = globalBounds(root);
    const maxScrollTop = Math.max(
      0,
      scroller.scrollHeight - scroller.clientHeight
    );
    const requestedScrollTop =
      scroller.scrollTop +
      rootBounds.top +
      options.contentOffset -
      scrollBounds.top -
      scroller.clientTop;
    const targetScrollTop = Math.max(
      0,
      Math.min(maxScrollTop, requestedScrollTop)
    );
    const deltaY = targetScrollTop - scroller.scrollTop;
    if (Math.abs(deltaY) >= 1) {
      const inputTop = Math.max(visibleTop, bounds.top + scroller.clientTop);
      const inputBottom = Math.max(
        inputTop + 1,
        Math.min(visibleBottom, bounds.bottom - scroller.clientTop)
      );
      const inputRatio = options.alternateScrollInput ? 0.3 : 0.5;
      const x = Math.round(
        Math.max(
          1,
          Math.min(
            window.innerWidth - 1,
            inputX(bounds, options.alternateScrollInput)
          )
        )
      );
      const y = Math.round(
        Math.max(
          1,
          Math.min(
            window.innerHeight - 1,
            inputTop + (inputBottom - inputTop) * inputRatio
          )
        )
      );
      scrollInput = {
        reason: "slice",
        x,
        y,
        target: describeInputTarget(x, y),
        fromScrollTop: scroller.scrollTop,
        toScrollTop: targetScrollTop,
        deltaY,
      };
    }
  }
  if (options.action === "wheelBy" && scroller) {
    const fromScrollTop = Number(scroller.scrollTop) || 0;
    const maxScrollTop = Math.max(
      0,
      scroller.scrollHeight - scroller.clientHeight
    );
    const requestedDelta = Number(options.deltaY) || 0;
    const targetScrollTop = Math.max(
      0,
      Math.min(maxScrollTop, fromScrollTop + requestedDelta)
    );
    const deltaY = targetScrollTop - fromScrollTop;
    if (Math.abs(deltaY) >= 1) {
      const bounds = globalBounds(scroller);
      const inputRatio = options.alternateScrollInput ? 0.3 : 0.5;
      const x = Math.round(
        Math.max(
          1,
          Math.min(
            window.innerWidth - 1,
            inputX(bounds, options.alternateScrollInput)
          )
        )
      );
      const y = Math.round(
        Math.max(
          1,
          Math.min(
            window.innerHeight - 1,
            bounds.top + scroller.clientTop + scroller.clientHeight * inputRatio
          )
        )
      );
      scrollInput = {
        reason: options.reason || "wheel-by",
        x,
        y,
        target: describeInputTarget(x, y),
        fromScrollTop,
        toScrollTop: targetScrollTop,
        deltaY,
      };
    }
  }
  if (options.action === "scrollbar" && scroller) {
    const fromScrollTop = Number(scroller.scrollTop) || 0;
    const maxScrollTop = Math.max(
      0,
      scroller.scrollHeight - scroller.clientHeight
    );
    let targetScrollTop = Number(options.targetScrollTop);
    if (!Number.isFinite(targetScrollTop)) {
      const bounds = globalBounds(scroller);
      const rootBounds = globalBounds(root);
      targetScrollTop = Math.max(
        0,
        fromScrollTop +
          rootBounds.top +
          (Number(options.contentOffset) || 0) -
          bounds.top -
          scroller.clientTop
      );
    }
    targetScrollTop = Math.max(0, Math.min(maxScrollTop, targetScrollTop));
    scrollbarInput = buildScrollbarInput(
      fromScrollTop,
      targetScrollTop,
      options.reason || "scrollbar-drag",
      options.dragSteps
    );
  }
  const revealActions = [];
  if (options.action === "revealDetail") {
    const targets = [root, detailScroller, ...ancestors]
      .filter((element) => element && element.isConnected)
      .filter(
        (element) =>
          element === root ||
          element === detailScroller ||
          element.tagName === "IFRAME"
      );
    const seenTargets = new Set();
    for (const target of targets) {
      if (seenTargets.has(target)) continue;
      seenTargets.add(target);
      try {
        const before = globalBounds(target);
        target.scrollIntoView({
          behavior: "instant",
          block: "start",
          inline: "nearest",
        });
        revealActions.push({
          tag: target.tagName,
          className: String(target.className || "").slice(0, 160),
          before,
        });
      } catch (error) {
        revealActions.push({
          tag: target.tagName,
          className: String(target.className || "").slice(0, 160),
          error: String(error?.message || error),
        });
      }
    }
  }
  const rootBounds = globalBounds(root);
  const canvasBounds = globalBounds(canvas);
  let left = Math.max(rootBounds.left, canvasBounds.left, 0);
  let top = Math.max(rootBounds.top, canvasBounds.top, 0);
  let right = Math.min(rootBounds.right, canvasBounds.right, window.innerWidth);
  let bottom = Math.min(
    rootBounds.bottom,
    canvasBounds.bottom,
    window.innerHeight
  );
  const heightClipTrace = {
    minimumHeight: Math.min(120, Math.ceil(rootBounds.height)),
    initial: { top, bottom, height: bottom - top },
    layers: [],
  };
  for (const [ancestorIndex, element] of ancestors.entries()) {
    if (usesRecommendFrameViewport(element)) continue;
    const bounds = globalBounds(element);
    const style = element.ownerDocument.defaultView.getComputedStyle(element);
    const isFrame = element.tagName === "IFRAME";
    if (isFrame || /auto|scroll|hidden|clip|overlay/.test(style.overflowX)) {
      left = Math.max(left, bounds.left + element.clientLeft);
      right = Math.min(
        right,
        bounds.left + element.clientLeft + element.clientWidth
      );
    }
    if (isFrame || /auto|scroll|hidden|clip|overlay/.test(style.overflowY)) {
      const previousTop = top;
      const previousBottom = bottom;
      top = Math.max(top, bounds.top + element.clientTop);
      bottom = Math.min(
        bottom,
        bounds.top + element.clientTop + element.clientHeight
      );
      if (top !== previousTop || bottom !== previousBottom) {
        heightClipTrace.layers.push({
          ancestorIndex,
          tag: element.tagName,
          className: String(element.className || "").slice(0, 160),
          documentPath: element.ownerDocument.defaultView.location?.pathname,
          overflowY: style.overflowY,
          boundsTop: bounds.top,
          clientTop: element.clientTop,
          clientHeight: element.clientHeight,
          before: { top: previousTop, bottom: previousBottom, height: previousBottom - previousTop },
          after: { top, bottom, height: bottom - top },
        });
      }
    }
  }
  const rect = {
    x: Math.ceil(left),
    y: Math.ceil(top),
    width: Math.floor(right) - Math.ceil(left),
    height: Math.floor(bottom) - Math.ceil(top),
  };
  const canvasBitmapReady =
    Number(canvas.width) >= 200 && Number(canvas.height) >= 100;
  const layoutReady =
    detailScrollerReady && canvasBitmapReady && rootBounds.height >= 100;
  const viewportReady =
    rect.width >= 20 &&
    rect.height >= 20 &&
    rect.height >= Math.min(120, Math.ceil(rootBounds.height)) &&
    rect.width >= Math.floor(rootBounds.width) - 2;
  const readiness = {
    layoutReady,
    viewportReady,
    detailScrollerReady,
    canvasBitmapReady,
    rootHeightReady: rootBounds.height >= 100,
    rectWidth: rect.width,
    rectHeight: rect.height,
    rootWidth: rootBounds.width,
    rootHeight: rootBounds.height,
  };
  const scrollInfo = {
    scrollerIndex,
    viewportAdjustment,
    scrollTop: scroller?.scrollTop || 0,
    scrollHeight: scroller?.scrollHeight || 0,
    clientHeight: scroller?.clientHeight || 0,
    scrollerRange: Math.max(
      0,
      Number(scroller?.scrollHeight || 0) - Number(scroller?.clientHeight || 0)
    ),
    scrollerTag: scroller?.tagName || "",
    scrollerClass: String(scroller?.className || "").slice(0, 160),
    detailScrollerFound: detailScrollerIndex >= 0,
    detailScrollerIndex,
    detailScrollerReady,
    detailScrollerScrollable,
    detailScrollerContentFits,
    requireResumeDetailScroller,
    scrollInput,
    scrollbarInput,
    frameAdjustments,
    readiness,
    revealActions,
  };
  const diagnostics = {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    candidateCount: candidates.length,
    selectedFrameUrl: selected.frameUrl,
    selectedCanvasRect: {
      left: canvasBounds.left,
      top: canvasBounds.top,
      width: canvasBounds.width,
      height: canvasBounds.height,
    },
    selectedCanvasBitmap: {
      width: Number(canvas.width) || 0,
      height: Number(canvas.height) || 0,
    },
    rootBounds,
    clippedRect: rect,
    heightClipTrace: rect.height < heightClipTrace.minimumHeight ? heightClipTrace : undefined,
    readiness,
    revealActions,
    frameAdjustments,
    ancestors: ancestors.map((element) => {
      const bounds = globalBounds(element);
      const style = element.ownerDocument.defaultView.getComputedStyle(element);
      return {
        tag: element.tagName,
        className: String(element.className || "").slice(0, 160),
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        clientWidth: element.clientWidth,
        clientHeight: element.clientHeight,
        scrollWidth: element.scrollWidth,
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
        scrollRange: Math.max(
          0,
          Number(element.scrollHeight || 0) - Number(element.clientHeight || 0)
        ),
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom,
      };
    }),
  };
  if (requireResumeDetailScroller && !detailScrollerReady) {
    return {
      ok: false,
      code:
        detailScrollerIndex >= 0
          ? "RESUME_DETAIL_SCROLLER_NOT_READY"
          : "RESUME_DETAIL_SCROLLER_NOT_FOUND",
      ...scrollInfo,
      diagnostics,
    };
  }
  if (rect.width < 20 || rect.height < 20) {
    return {
      ok: false,
      code: "RESUME_NOT_VISIBLE",
      ...scrollInfo,
      diagnostics,
    };
  }
  if (rect.height < Math.min(120, Math.ceil(rootBounds.height))) {
    return {
      ok: false,
      code: "RESUME_VISIBLE_HEIGHT_TOO_SMALL",
      ...scrollInfo,
      diagnostics,
    };
  }
  if (rect.width < Math.floor(rootBounds.width) - 2) {
    return {
      ok: false,
      code: "RESUME_WIDTH_CLIPPED",
      ...scrollInfo,
      diagnostics,
    };
  }
  return {
    ok: true,
    rect,
    contentTop: Math.round(rect.y - rootBounds.top),
    totalHeight: Math.ceil(rootBounds.height),
    rootBounds,
    canvasBounds,
    viewport: diagnostics.viewport,
    scrollTop: scroller?.scrollTop || 0,
    scrollInput,
    diagnostics,
    ...scrollInfo,
    signature: JSON.stringify([
      rect,
      rootBounds.top,
      rootBounds.height,
      canvasBounds.top,
      canvas.width,
      canvas.height,
      scroller?.scrollTop || 0,
    ]),
  };
}

const sleep = (duration) =>
  new Promise((resolve) => setTimeout(resolve, duration));
const SEARCH_FIRST_SLICE_RETRY_PX = 10;
const ATTACHMENT_BOTTOM_TOLERANCE_PX = 1;
const INITIAL_RENDER_TIMEOUT_MS = 15000;
const SLICE_RENDER_TIMEOUT_MS = 8000;
const SCROLL_SETTLE_TIMEOUT_MS = 1200;
const SCROLL_SETTLE_POLL_MS = 120;
const SCROLL_TARGET_TOLERANCE_PX = 8;
const RESUME_SCROLLER_READY_TIMEOUT_MS = 10000;
const RESUME_SCROLLER_STABLE_READS = 3;
const RESUME_SCROLLER_POLL_MS = 180;
const RESUME_SCROLLER_VALIDATION_STEP_PX = 28;
const CDP_WHEEL_MAX_STEP_PX = 120;
const CDP_WHEEL_STEP_INTERVAL_MS = 28;
const CDP_SCROLLBAR_DRAG_STEPS = 1;
const SCREENSHOT_RENDER_SETTLE_MS = 750;
const ATTACHMENT_SCREENSHOT_RENDER_SETTLE_MS = 900;
const ATTACHMENT_SCREENSHOT_STABLE_POLL_MS = 240;
const ATTACHMENT_SCREENSHOT_STABLE_ATTEMPTS = 4;
const ATTACHMENT_SCROLL_SETTLE_TIMEOUT_MS = 2400;
const ATTACHMENT_SCROLL_SETTLE_STABLE_READS = 2;
const ATTACHMENT_SCROLL_STEP_PERCENT = 70;
const MAX_ATTACHMENT_SCREENSHOTS = 80;
const MAX_RESUME_SLICES = 80;
const BOSS_RESUME_SCREENSHOT_REVISION =
  "2026-12-24-recommend-repaint-v28";
const BOSS_ATTACHMENT_SCREENSHOT_REVISION =
  "2026-12-29-attachment-page-count-v7";
const BOSS_RESUME_CAPTURE_MODE = "frameSubscription";
const BOSS_PDF_SCROLLER_SELECTOR = ".bzl-office-pdf";

const RETRYABLE_DETAIL_SCROLLER_CODES = new Set([
  "RESUME_CANVAS_NOT_FOUND",
  "RESUME_DETAIL_SCROLLER_NOT_FOUND",
  "RESUME_DETAIL_SCROLLER_NOT_READY",
  "RESUME_SCROLLER_VERIFICATION_FAILED",
  "RESUME_SCROLLER_NOT_FOUND",
  "RESUME_SCROLL_NOT_ADVANCING",
  "RESUME_CDP_SCROLL_FAILED",
  "RESUME_NOT_VISIBLE",
  "RESUME_VISIBLE_HEIGHT_TOO_SMALL",
  "RESUME_WIDTH_CLIPPED",
]);

export function isBossResumeScrollerRetryableError(error) {
  const code = String(error?.code || "").toUpperCase();
  if (RETRYABLE_DETAIL_SCROLLER_CODES.has(code)) return true;
  const message = String(error?.message || error || "").toUpperCase();
  return [...RETRYABLE_DETAIL_SCROLLER_CODES].some((item) =>
    message.includes(item)
  );
}

export function resolveBossResumeDetailReadiness(state) {
  const readiness = state?.readiness || {};
  const layoutReady =
    readiness.layoutReady === true ||
    (state?.detailScrollerReady === true &&
      Number(state?.diagnostics?.selectedCanvasBitmap?.width) >= 200 &&
      Number(state?.diagnostics?.selectedCanvasBitmap?.height) >= 100 &&
      Number(state?.rootBounds?.height) >= 100);
  const viewportReady =
    readiness.viewportReady === true && state?.ok === true;
  return {
    layoutReady,
    viewportReady,
  };
}

export function resolveBossReplyAttachmentScrollMetrics({
  scrollTop = 0,
  scrollHeight = 0,
  clientHeight = 0,
} = {}) {
  const normalizedScrollTop = Math.max(0, Number(scrollTop) || 0);
  const normalizedScrollHeight = Math.max(0, Number(scrollHeight) || 0);
  const normalizedClientHeight = Math.max(0, Number(clientHeight) || 0);
  const maxScrollTop = Math.max(
    0,
    normalizedScrollHeight - normalizedClientHeight
  );
  return {
    scrollTop: normalizedScrollTop,
    scrollHeight: normalizedScrollHeight,
    clientHeight: normalizedClientHeight,
    maxScrollTop,
    remainingScrollTop: Math.max(0, maxScrollTop - normalizedScrollTop),
    scrollable: maxScrollTop > 1,
    atTop: normalizedScrollTop <= 1,
    atBottom:
      maxScrollTop > 1 && normalizedScrollTop >= maxScrollTop - 1,
  };
}

export function resolveBossReplyAttachmentStitchRatio({
  beforeScrollTop,
  afterScrollTop,
  viewportHeight,
}) {
  const before = Math.max(0, Number(beforeScrollTop) || 0);
  const after = Math.max(0, Number(afterScrollTop) || 0);
  const height = Number(viewportHeight);
  const scrollDelta = after - before;
  if (!(height > 0) || !(scrollDelta > 0)) return null;
  return {
    scrollDelta,
    ratio: scrollDelta / height,
  };
}

function isScrollerAtEnd(state) {
  const scrollRange = Number(state?.scrollHeight) - Number(state?.clientHeight);
  return (
    scrollRange > 0 &&
    Number(state.scrollTop) + Number(state.clientHeight) >=
      Number(state.scrollHeight) - 1
  );
}

// 仅在末屏无法继续推进时使用。覆盖率以已保存的连续内容计算，不能用滚动位置代替。
const SEARCH_TAIL_ROUNDING_PX = 10;
export function isSearchTailStalled(state, covered, previous) {
  if (!state?.ok || !previous?.ok || !state.rect || !previous.rect ||
      state.rect.width !== previous.rect.width || state.totalHeight !== previous.totalHeight ||
      state.scrollerIndex !== previous.scrollerIndex) return false;
  const missing = state.totalHeight - covered;
  const bottom = state.contentTop + state.rect.height;
  const remainingScroll = state.scrollHeight - state.clientHeight - state.scrollTop;
  return covered > 0 && missing > 0 && covered * 100 >= state.totalHeight * 95 &&
    state.contentTop <= covered && bottom <= covered && covered - bottom <= SEARCH_TAIL_ROUNDING_PX &&
    remainingScroll >= -1 && remainingScroll <= missing + SEARCH_TAIL_ROUNDING_PX;
}

export async function recoverSearchFirstSlice(slice, repositionAndCapture) {
  const missingTop = slice.state.contentTop;
  if (missingTop <= 0 || missingTop > SEARCH_FIRST_SLICE_RETRY_PX) return slice;
  const recovered = await repositionAndCapture();
  if (recovered.state.contentTop > 0) {
    throw new Error(`简历首片重截后顶部仍缺少 ${recovered.state.contentTop}px，已取消上传`);
  }
  return recovered;
}

export function isReplyAttachmentBottomCovered(state, covered) {
  const missing = state.innerScrollHeight - covered;
  const distanceToBottom = state.innerScrollHeight - state.innerClientHeight - state.innerScrollTop;
  return missing >= 0 && missing <= ATTACHMENT_BOTTOM_TOLERANCE_PX &&
    Math.abs(distanceToBottom) <= ATTACHMENT_BOTTOM_TOLERANCE_PX;
}

async function loadScreenshot(base64) {
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  return image;
}

// 每次取帧独立计时。超时先结算当前阶段，迟到的异步回调不能修改已发出的记录。
const frameTimingKeys = { IPC: "ipcMs", DECODE: "decodeMs", CANVAS_CROP: "canvasCropMs", PNG_EXPORT: "pngExportMs" };
function createFrameTiming() {
  const fields = {};
  let since;
  function mark(stage) {
    const now = Date.now();
    if (since !== undefined) fields[frameTimingKeys[fields.frameStage]] = Math.max(0, now - since);
    since = stage ? now : undefined;
    if (stage) fields.frameStage = stage;
  }
  return { fields, mark };
}

async function cropCapturedFrame(shot, rect, mark) {
  if (!shot?.rawFrame) return shot;
  const viewport = shot.sourceViewport;
  if (!viewport || !(viewport.width > 0) || !(viewport.height > 0)) {
    throw new Error("RESUME_SCREENSHOT_VIEWPORT_MISSING");
  }
  mark?.("DECODE");
  const image = await loadScreenshot(shot.base64);
  mark?.("CANVAS_CROP");
  const scaleX = image.naturalWidth / viewport.width;
  const scaleY = image.naturalHeight / viewport.height;
  const sourceX = Math.max(0, Math.round(rect.x * scaleX));
  const sourceY = Math.max(0, Math.round(rect.y * scaleY));
  const sourceWidth = Math.min(
    image.naturalWidth - sourceX,
    Math.max(1, Math.round(rect.width * scaleX))
  );
  const sourceHeight = Math.min(
    image.naturalHeight - sourceY,
    Math.max(1, Math.round(rect.height * scaleY))
  );
  if (sourceWidth < 1 || sourceHeight < 1) {
    throw new Error("RESUME_SCREENSHOT_CROP_EMPTY");
  }
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(rect.width * scaleX));
  output.height = Math.max(1, Math.round(rect.height * scaleX));
  try {
    const context = output.getContext("2d");
    if (!context) throw new Error("RESUME_SCREENSHOT_CROP_CONTEXT_UNAVAILABLE");
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      output.width,
      output.height
    );
    mark?.("PNG_EXPORT");
    const dataUrl = output.toDataURL("image/png");
    const base64 = dataUrl.split(",")[1];
    if (!base64) throw new Error("RESUME_SCREENSHOT_CROP_FAILED");
    return {
      ...shot,
      base64,
      width: output.width,
      height: output.height,
      bytes:
        Math.floor((base64.length * 3) / 4) -
        (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0),
      croppedInRenderer: true,
      sourceFrame: {
        width: image.naturalWidth,
        height: image.naturalHeight,
        viewport,
        scaleX,
        scaleY,
        sourceRect: {
          x: sourceX,
          y: sourceY,
          width: sourceWidth,
          height: sourceHeight,
        },
      },
    };
  } finally {
    output.width = 0;
    output.height = 0;
  }
}

async function screenshotHasContent(base64) {
  const image = await loadScreenshot(base64);
  const sample = document.createElement("canvas");
  sample.width = 32;
  sample.height = 64;
  try {
    const context = sample.getContext("2d");
    if (!context) throw new Error("RESUME_STITCH_CONTEXT_UNAVAILABLE");
    context.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
    let darkest = 255;
    let lightest = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] === 0) continue;
      const brightness =
        (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
      darkest = Math.min(darkest, brightness);
      lightest = Math.max(lightest, brightness);
    }
    return lightest - darkest > 8;
  } finally {
    sample.width = 0;
    sample.height = 0;
  }
}

async function imagePixelSnapshot(base64, maxWidth = 420, region) {
  const image = await loadScreenshot(base64);
  const scale = Math.min(1, maxWidth / Math.max(1, image.naturalWidth));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const sourceTop = (region?.top ?? 0) * image.naturalHeight;
  const sourceHeight = (region?.height ?? 1) * image.naturalHeight;
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("ATTACHMENT_SCREENSHOT_CONTEXT_UNAVAILABLE");
    if (region) {
      context.drawImage(image, 0, sourceTop, image.naturalWidth, sourceHeight, 0, 0, width, height);
    } else {
      context.drawImage(image, 0, 0, width, height);
    }
    return {
      width,
      height,
      pixels: context.getImageData(0, 0, width, height).data,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

// 只在 PDF 节点数变化后检查接缝。按两片的实际文档坐标裁剪，兼容不同设备像素比。
async function attachmentOverlapMatches(previous, shot, top, height, covered) {
  const overlap = covered - top;
  const previousHeight = previous.state.rect.height;
  const left = await imagePixelSnapshot(previous.base64, 240, {
    top: (top - previous.state.contentTop) / previousHeight,
    height: overlap / previousHeight,
  });
  const right = await imagePixelSnapshot(shot.base64, 240, {
    top: 0,
    height: overlap / height,
  });
  if (left.width !== right.width || left.height !== right.height) return false;
  // 容忍亚像素取整和抗锯齿，避免大面积白底掩盖局部文字错位。
  let changed = 0;
  for (let i = 0; i < left.pixels.length; i += 4) {
    const difference = Math.max(
      Math.abs(left.pixels[i] - right.pixels[i]),
      Math.abs(left.pixels[i + 1] - right.pixels[i + 1]),
      Math.abs(left.pixels[i + 2] - right.pixels[i + 2])
    );
    if (difference > 40) changed += 1;
  }
  return changed <= left.width * left.height * 0.02;
}

function sampledPixelBrightness(snapshot, x, y) {
  const index = (Math.max(0, y) * snapshot.width + Math.max(0, x)) * 4;
  const pixels = snapshot.pixels;
  return (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
}

async function imagesAreVisuallyEqual(leftBase64, rightBase64) {
  const left = await imagePixelSnapshot(leftBase64, 240);
  const right = await imagePixelSnapshot(rightBase64, 240);
  const width = Math.min(left.width, right.width);
  const height = Math.min(left.height, right.height);
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 48));
  let difference = 0;
  let samples = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      difference += Math.abs(
        sampledPixelBrightness(left, x, y) - sampledPixelBrightness(right, x, y)
      );
      samples += 1;
    }
  }
  return samples > 0 && difference / samples < 1.5;
}

export async function stitchResumeSlices(slices, totalHeight) {
  if (!slices.length) throw new Error("RESUME_SCREENSHOT_EMPTY");
  const firstImage = await loadScreenshot(slices[0].base64);
  const scale = firstImage.naturalWidth / slices[0].state.rect.width;
  const width = firstImage.naturalWidth;
  const height = Math.round(totalHeight * scale);
  if (width < 1 || height < 1 || height > 30000 || width * height > 64000000) {
    throw new Error("RESUME_SCREENSHOT_TOO_LARGE");
  }
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  try {
    const context = output.getContext("2d");
    if (!context) throw new Error("RESUME_STITCH_CONTEXT_UNAVAILABLE");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    let covered = 0;
    for (let index = 0; index < slices.length; index++) {
      const slice = slices[index];
      if (
        slice.from !== covered ||
        slice.to <= slice.from ||
        slice.to > totalHeight
      ) {
        throw new Error("RESUME_SCREENSHOT_GAP");
      }
      const image =
        index === 0 ? firstImage : await loadScreenshot(slice.base64);
      const sliceRect = slice.state?.rect;
      if (!sliceRect || sliceRect.width < 1 || sliceRect.height < 1) {
        throw new Error("RESUME_SCREENSHOT_SIZE_CHANGED");
      }
      const sliceScale = image.naturalWidth / sliceRect.width;
      const expectedImageHeight = sliceRect.height * sliceScale;
      if (Math.abs(image.naturalHeight - expectedImageHeight) > 2) {
        throw new Error("RESUME_SCREENSHOT_SIZE_CHANGED");
      }
      const sourceTop = (slice.from - slice.state.contentTop) * sliceScale;
      const sourceHeight = (slice.to - slice.from) * sliceScale;
      if (sourceTop < 0 || sourceTop + sourceHeight > image.naturalHeight + 1) {
        throw new Error("RESUME_SCREENSHOT_INVALID_SLICE");
      }
      const destinationTop = Math.round(slice.from * scale);
      const destinationBottom = Math.round(slice.to * scale);
      context.drawImage(
        image,
        0,
        sourceTop,
        image.naturalWidth,
        sourceHeight,
        0,
        destinationTop,
        width,
        destinationBottom - destinationTop
      );
      covered = slice.to;
    }
    if (covered !== totalHeight)
      throw new Error("RESUME_SCREENSHOT_INCOMPLETE");
    const base64 = output.toDataURL("image/png").split(",")[1];
    if (!base64) throw new Error("RESUME_STITCH_FAILED");
    return {
      base64,
      width,
      height,
      sliceCount: slices.length,
      bytes:
        Math.floor((base64.length * 3) / 4) -
        (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0),
    };
  } finally {
    output.width = 0;
    output.height = 0;
  }
}

async function dispatchScrollbarDrag(automation, tabId, checkStopped, input, guard) {
  const deadline = Math.min(guard?.deadline ?? Infinity, Date.now() + 5000);
  const { x, startY, endY, reason, fromScrollTop, toScrollTop, steps: requestedSteps } = input;
  const send = async (params, release = false) => {
    if (!release) checkStopped();
    const invoke = () => automation.sendCdp({ tabId, method: "Input.dispatchMouseEvent", params });
    const result = guard ? await withinDeadline(invoke,
      release ? Date.now() + 1000 : Math.min(deadline, Date.now() + 3000),
      release ? "INPUT_UNCONFIRMED" : "CDP_INPUT_TIMEOUT") : await invoke();
    if (guard && release && !result?.ok) throw captureError("INPUT_UNCONFIRMED");
    if (!result?.ok) throw new Error(result?.error?.message || "滚动条拖动失败");
  };
  const steps = Math.max(
    1,
    Math.min(
      12,
      Math.round(Number(requestedSteps) || CDP_SCROLLBAR_DRAG_STEPS)
    )
  );
  if (guard && automation.resumeDrag && automation.cancelResumeDrag) {
    return runResumeDrag(automation, tabId, { x, startY, endY, steps }, deadline, checkStopped, guard.log);
  }
  if (!automation.sendCdp) throw new Error("当前客户端不支持滚动条拖动");
  // Hover the native scrollbar first so overlay scrollbars have time to appear.
  await send({
    type: "mouseMoved",
    x,
    y: startY,
    button: "none",
    buttons: 0,
    pointerType: "mouse",
  });
  await sleep(160);
  checkStopped();
  if (guard && Date.now() >= deadline) throw captureError("DRAG_TIMEOUT");
  let y = startY;
  try {
    await send({
      type: "mousePressed",
      x,
      y: startY,
      button: "left",
      buttons: 1,
      clickCount: 1,
      pointerType: "mouse",
    });
    await sleep(60);

    for (let index = 1; index <= steps; index += 1) {
      y = Math.round(startY + (endY - startY) * (index / steps));
      await send({
        type: "mouseMoved",
        x,
        y,
        button: "left",
        buttons: 1,
        pointerType: "mouse",
      });
      if (index < steps) await sleep(24);
    }
  } finally {
    await send({
      type: "mouseReleased",
      x,
      y,
      button: "left",
      buttons: 0,
      clickCount: 1,
      pointerType: "mouse",
    }, true);
  }
  console.log("[任务流程] [BOSS简历长图] 原生滚动条拖动 >>>", {
    reason,
    x,
    startY,
    endY,
    fromScrollTop,
    toScrollTop,
    steps,
    inputMode: "scrollbar-drag",
  });
  return { inputMode: "scrollbar-drag", eventCount: steps + 3 };
}

export async function captureBossResumeLongScreenshot(
  tabId,
  { shouldAbort, logContext = captureRuntimeTask() } = {}
) {
  const captureStartedAt = Date.now();
  console.info(
    `[任务流程] [BOSS简历长图] capture revision=${BOSS_RESUME_SCREENSHOT_REVISION} tabId=${tabId}`
  );
  const automation = window.api?.automation;
  if (
    !automation?.evalOnTab ||
    !automation?.captureTab ||
    (!automation?.mouseWheel && !automation?.sendCdp)
  ) {
    throw new Error("当前客户端版本不支持简历分片截图");
  }
  const checkStopped = () => {
    if (shouldAbort?.()) {
      const error = new Error("任务已停止，取消简历分片截图");
      error.code = "TASK_STOPPED";
      throw error;
    }
  };
  let targetDeadline = Infinity;
  let sliceDeadline = Infinity;
  let inputUnsafe = false;
  const fatalInput = (error) => ["TASK_STOPPED", "INPUT_UNCONFIRMED", "SCROLL_TARGET_TIMEOUT"].includes(error?.code);
  let captureStage = "WAIT_SCROLLER";
  let sliceNo = 0;
  const captureContext = () => ({ ...logContext, state: captureStage, sliceNo });
  runtimeEvent("search", "screenshot.capture", "START", captureContext());
  let scrollerIndex = null;
  const viewportAdjustments = [];
  const frameAdjustments = [];
  // Wheel input prefers the native bridge. CDP is used for older desktop clients
  // and for trusted native scrollbar dragging. Every command is scoped to tabId.
  const sendCdp = async (method, params) => {
    checkStopped();
    const result = await withinDeadline(() => automation.sendCdp({ tabId, method, params }),
      Math.min(targetDeadline, Date.now() + 3000), "CDP_INPUT_TIMEOUT");
    if (!result?.ok) {
      throw new Error(result?.error?.message || `CDP_COMMAND_FAILED ${method}`);
    }
    return result.result;
  };
  let scrollIndex = 0;
  async function recordInput(input, dispatch) {
    const context = {
      ...captureContext(), scrollIndex: ++scrollIndex,
      actionType: input.startY != null ? "DRAG" : "WHEEL",
      fromScrollTop: input.fromScrollTop, targetScrollTop: input.toScrollTop,
      requestedDeltaY: input.deltaY,
    };
    const startedAt = Date.now();
    runtimeEvent("search", "screenshot.scroll", "START", context);
    try {
      const result = await dispatch();
      runtimeEvent("search", "screenshot.scroll", "DISPATCHED", {
        ...context, inputMode: result.inputMode, inputEventCount: result.eventCount,
        durationMs: Date.now() - startedAt
      });
      return result;
    } catch (error) {
      if (["INPUT_UNCONFIRMED", "TASK_STOPPED"].includes(error?.code)) inputUnsafe = true;
      runtimeEvent("search", "screenshot.scroll", "FAILED", {
        ...context, errorCode: error?.code, reason: "INPUT_FAILED",
        durationMs: Date.now() - startedAt
      });
      throw error;
    }
  }
  const dispatchWheel = async ({ x, y, deltaY, reason }) => {
    checkStopped();
    let nativeError = null;
    if (automation.mouseWheel) {
      try {
        const nativeResult = await withinDeadline(() => automation.mouseWheel({
          tabId,
          x,
          y,
          deltaX: 0,
          deltaY,
        }), Math.min(targetDeadline, Date.now() + 3000), "SCROLL_INPUT_TIMEOUT");
        if (!nativeResult?.ok) {
          throw new Error(
            nativeResult?.error?.message || "NATIVE_MOUSE_WHEEL_FAILED"
          );
        }
        console.log("[任务流程] [BOSS简历长图] 原生滚轮滚动 >>>", {
          reason,
          x,
          y,
          deltaY,
          inputMode: "native",
          eventCount: nativeResult.data?.eventCount || 1,
        });
        return {
          inputMode: "native",
          eventCount: nativeResult.data?.eventCount || 1,
        };
      } catch (error) {
        if (error?.code === "SCROLL_INPUT_TIMEOUT" || fatalInput(error)) throw error;
        nativeError = error;
        runtimeEvent("search", "screenshot.scroll", "FAILED", {
          ...captureContext(), scrollIndex, actionType: "WHEEL", inputMode: "native",
          requestedDeltaY: deltaY, errorCode: error?.code, reason: "NATIVE_WHEEL_FAILED"
        });
        console.warn(
          "[任务流程] [BOSS简历长图] 原生滚轮发送失败，改用分步 CDP",
          {
            reason,
            message: error?.message || String(error),
          }
        );
      }
    }
    if (!automation.sendCdp) {
      throw nativeError || new Error("当前客户端不支持鼠标滚轮输入");
    }

    await sendCdp("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      pointerType: "mouse",
    });
    await sleep(80);
    const eventCount = Math.max(
      1,
      Math.ceil(Math.abs(deltaY) / CDP_WHEEL_MAX_STEP_PX)
    );
    const direction = Math.sign(deltaY) || 1;
    for (let index = 0; index < eventCount; index += 1) {
      const remaining = Math.abs(deltaY) - index * CDP_WHEEL_MAX_STEP_PX;
      const step = direction * Math.min(CDP_WHEEL_MAX_STEP_PX, remaining);
      await sendCdp("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x,
        y,
        deltaX: 0,
        deltaY: step,
        pointerType: "mouse",
      });
      if (index < eventCount - 1) await sleep(CDP_WHEEL_STEP_INTERVAL_MS);
    }
    console.log("[任务流程] [BOSS简历长图] 分步 CDP 滚轮滚动 >>>", {
      reason,
      x,
      y,
      deltaY,
      inputMode: "cdp",
      eventCount,
      nativeError: nativeError?.message || null,
    });
    return { inputMode: "cdp", eventCount };
  };
  const isWheelBlockedByIframe = (scrollInput) => {
    const target = scrollInput?.target;
    return Number(target?.frameDepth) > 0 && target?.insideScroller === false;
  };
  const read = async (options = {}) => {
    checkStopped();
    if (inputUnsafe) throw captureError("INPUT_UNCONFIRMED");
    if (Date.now() >= targetDeadline) throw captureError("SCROLL_TARGET_TIMEOUT");
    if (Date.now() >= sliceDeadline) throw captureError("RESUME_SLICE_TIMEOUT");
    const result = await withinDeadline(() => automation.evalOnTab({
      tabId,
      code: `(${measureResumeSlice.toString()})(${JSON.stringify({
        scrollerIndex,
        preferResumeDetailScroller: true,
        ...options,
        requireResumeDetailScroller:
          options.requireResumeDetailScroller !== false,
      })})`,
      awaitPromise: true,
    }), Math.min(sliceDeadline, targetDeadline, Date.now() + 3000), "RESUME_MEASURE_TIMEOUT");
    checkStopped();
    if (!result?.ok) {
      if (options.allowInvalid) {
        return {
          ok: false,
          code: result?.error?.code || "RESUME_MEASURE_FAILED",
          error:
            result?.error?.message ||
            result?.error?.code ||
            "RESUME_MEASURE_FAILED",
        };
      }
      throw new Error(result?.error?.message || "RESUME_MEASURE_FAILED");
    }
    if (
      Number.isInteger(result.result?.scrollerIndex) &&
      result.result.scrollerIndex >= 0
    ) {
      scrollerIndex = result.result.scrollerIndex;
    }
    if (result.result?.viewportAdjustment) {
      viewportAdjustments.push(result.result.viewportAdjustment);
      console.log("[任务流程] [BOSS简历长图] 末片单次压缩可视容器", {
        strategy: result.result.viewportAdjustment.strategy,
        previousHeight: result.result.viewportAdjustment.previousHeight,
        visibleHeight: result.result.viewportAdjustment.visibleHeight,
        maxHeight: result.result.viewportAdjustment.maxHeight,
        reduction: result.result.viewportAdjustment.reduction,
        clientHeight: result.result.clientHeight,
      });
    }
    if (
      Array.isArray(result.result?.frameAdjustments) &&
      result.result.frameAdjustments.length > 0
    ) {
      frameAdjustments.push(...result.result.frameAdjustments);
      console.warn("[任务流程] [BOSS简历长图] 已修正简历 iframe 高度", {
        adjustments: result.result.frameAdjustments.map((item) => ({
          frameUrl: item.frameUrl,
          previousHeight: item.previousHeight,
          desiredHeight: item.desiredHeight,
        })),
      });
    }
    if (result.result?.scrollInput) {
      if (isWheelBlockedByIframe(result.result.scrollInput)) {
        result.result.inputDispatchMode = "blocked-by-iframe";
        result.result.inputEventCount = 0;
        console.log(
          "[任务流程] [BOSS简历长图] 滚轮目标位于 iframe 内，跳过 wheel",
          {
            ...result.result.scrollInput,
            scrollerIndex,
            scrollHeight: result.result.scrollHeight,
            clientHeight: result.result.clientHeight,
          }
        );
      } else {
        const dispatch = await recordInput(result.result.scrollInput,
          () => dispatchWheel(result.result.scrollInput));
        result.result.scrollIndex = scrollIndex;
        result.result.inputDispatchMode = dispatch.inputMode;
        result.result.inputEventCount = dispatch.eventCount;
        console.log("[任务流程] [BOSS简历长图] 简历滚动输入已发送", {
          ...result.result.scrollInput,
          scrollerIndex,
          scrollHeight: result.result.scrollHeight,
          clientHeight: result.result.clientHeight,
          inputMode: dispatch.inputMode,
          eventCount: dispatch.eventCount,
        });
      }
    }
    if (result.result?.scrollbarInput) {
      const dispatch = await recordInput(result.result.scrollbarInput,
        () => dispatchScrollbarDrag(automation, tabId, checkStopped, result.result.scrollbarInput, {
          deadline: targetDeadline,
          log: data => runtimeEvent("search", "screenshot.input", data.errorCode ? "FAILED" : "SUCCESS",
            { ...captureContext(), ...data })
        }));
      result.result.scrollIndex = scrollIndex;
      result.result.inputDispatchMode = dispatch.inputMode;
      result.result.inputEventCount = dispatch.eventCount;
      console.log("[任务流程] [BOSS简历长图] 简历滚动条输入已发送", {
        ...result.result.scrollbarInput,
        scrollerIndex,
        scrollHeight: result.result.scrollHeight,
        clientHeight: result.result.clientHeight,
        inputMode: dispatch.inputMode,
        eventCount: dispatch.eventCount,
      });
    }
    return result.result;
  };
  const stateSummary = (state) => ({
    ok: !!state?.ok,
    code: state?.code,
    rect: state?.rect,
    viewport: state?.viewport || state?.diagnostics?.viewport,
    contentTop: state?.contentTop,
    totalHeight: state?.totalHeight,
    scrollTop: state?.scrollTop,
    scrollHeight: state?.scrollHeight,
    clientHeight: state?.clientHeight,
    scrollerIndex: state?.scrollerIndex,
    scrollerRange: state?.scrollerRange,
    scrollerClass: state?.scrollerClass,
    candidateCount: state?.diagnostics?.candidateCount,
    selectedFrameUrl: state?.diagnostics?.selectedFrameUrl,
    selectedCanvasRect:
      state?.diagnostics?.selectedCanvasRect || state?.canvasBounds,
    rootBounds: state?.diagnostics?.rootBounds || state?.rootBounds,
    clippedRect: state?.diagnostics?.clippedRect,
    heightClipTrace: state?.diagnostics?.heightClipTrace,
    ancestors: state?.diagnostics?.ancestors?.slice(0, 8),
    frameAdjustments:
      state?.frameAdjustments || state?.diagnostics?.frameAdjustments,
  });
  const hasScrollerClass = (state, className) =>
    String(state?.scrollerClass || "")
      .split(/\s+/)
      .filter(Boolean)
      .includes(className);
  const isDetailScrollerReady = (state) =>
    hasScrollerClass(state, "resume-detail-wrap") &&
    resolveBossResumeDetailReadiness(state).layoutReady;
  const isDetailScrollerVisible = (state) =>
    isDetailScrollerReady(state) &&
    resolveBossResumeDetailReadiness(state).viewportReady;
  const scrollerLayoutSignature = (state, includeViewport = false) =>
    JSON.stringify([
      state?.scrollerIndex,
      state?.scrollerClass,
      state?.scrollTop,
      state?.clientHeight,
      state?.scrollHeight,
      state?.diagnostics?.selectedCanvasRect?.width,
      state?.diagnostics?.selectedCanvasRect?.height,
      state?.diagnostics?.selectedCanvasBitmap?.width,
      state?.diagnostics?.selectedCanvasBitmap?.height,
      state?.rootBounds?.width,
      state?.rootBounds?.height,
      ...(includeViewport
        ? [state?.clippedRect?.width, state?.clippedRect?.height]
        : []),
    ]);
  const waitForResumeDetailScroller = async (
    timeoutMs = RESUME_SCROLLER_READY_TIMEOUT_MS,
    { requireViewport = false } = {}
  ) => {
    const startedAt = Date.now();
    let stableReads = 0;
    let previousSignature = "";
    let latest = null;
    while (Date.now() - startedAt < timeoutMs) {
      latest = await read({
        repairFrameHeight: true,
        requireResumeDetailScroller: true,
      });
      const signature = scrollerLayoutSignature(latest, requireViewport);
      const ready = requireViewport
        ? isDetailScrollerVisible(latest)
        : isDetailScrollerReady(latest);
      if (ready) {
        stableReads = signature === previousSignature ? stableReads + 1 : 1;
      } else {
        stableReads = 0;
      }
      previousSignature = signature;
      if (stableReads >= RESUME_SCROLLER_STABLE_READS) {
        console.log("[任务流程] [BOSS简历长图] 详情滚动器条件等待完成 ✓", {
          waitedMs: Date.now() - startedAt,
          stableReads,
          requireViewport,
          ...stateSummary(latest),
        });
        return latest;
      }
      await sleep(RESUME_SCROLLER_POLL_MS);
    }
    const error = new Error(
      `详情滚动器未就绪 class=${latest?.scrollerClass || ""} ` +
        `range=${latest?.scrollerRange ?? "-"} code=${latest?.code || "-"}`
    );
    const viewportErrorCode = [
      "RESUME_NOT_VISIBLE",
      "RESUME_VISIBLE_HEIGHT_TOO_SMALL",
      "RESUME_WIDTH_CLIPPED",
    ].includes(latest?.code)
      ? latest.code
      : null;
    error.code =
      latest?.code === "RESUME_CANVAS_NOT_FOUND"
        ? "RESUME_CANVAS_NOT_FOUND"
        : requireViewport && viewportErrorCode
        ? viewportErrorCode
        : latest?.detailScrollerFound
        ? "RESUME_DETAIL_SCROLLER_NOT_READY"
        : "RESUME_DETAIL_SCROLLER_NOT_FOUND";
    error.details = {
      waitedMs: Date.now() - startedAt,
      stableReads,
      ...resolveBossResumeDetailReadiness(latest),
      latest: stateSummary(latest),
      diagnostics: latest?.diagnostics,
    };
    console.warn(
      "[任务流程] [BOSS简历长图] 详情滚动器条件等待超时 diagnostics=" +
        JSON.stringify(error.details)
    );
    throw error;
  };
  const revealResumeDetailViewport = async (initialState) => {
    const startedAt = Date.now();
    console.warn(
      "[任务流程] [BOSS简历长图] 详情布局已就绪但不可截取，主动滚入视口 diagnostics=" +
        JSON.stringify({
          initial: stateSummary(initialState),
          readiness: initialState?.readiness,
        })
    );
    const revealed = await read({
      action: "revealDetail",
      repairFrameHeight: true,
    });
    console.log(
      "[任务流程] [BOSS简历长图] 详情滚入视口请求已执行 diagnostics=" +
        JSON.stringify({
          elapsedMs: Date.now() - startedAt,
          revealActions: revealed?.revealActions || [],
          readiness: revealed?.readiness,
          code: revealed?.code,
        })
    );
    await sleep(280);
    const visible = await waitForResumeDetailScroller(5000, {
      requireViewport: true,
    });
    console.log(
      "[任务流程] [BOSS简历长图] 详情视口恢复完成 diagnostics=" +
        JSON.stringify({
          elapsedMs: Date.now() - startedAt,
          state: stateSummary(visible),
          readiness: visible?.readiness,
        })
    );
    return visible;
  };
  const verifyResumeDetailScroller = async (initial) => {
    const before = await read();
    if (!before?.ok || !isDetailScrollerReady(before)) {
      const error = new Error(
        `详情滚动器验证前状态异常 code=${before?.code || "-"} ` +
          `class=${before?.scrollerClass || ""}`
      );
      error.code = "RESUME_SCROLLER_VERIFICATION_FAILED";
      error.details = {
        phase: "before",
        state: stateSummary(before),
        diagnostics: before?.diagnostics,
      };
      throw error;
    }

    const range = Number(before.scrollerRange) || 0;
    const fromScrollTop = Number(before.scrollTop) || 0;
    if (range < 1 && before.detailScrollerContentFits === true) {
      console.log(
        "[任务流程] [BOSS简历长图] 详情滚动器无需滚动，跳过滚动验证",
        {
          totalHeight: before.totalHeight,
          clientHeight: before.clientHeight,
          scrollerIndex: before.scrollerIndex,
          scrollerClass: before.scrollerClass,
        }
      );
      return false;
    }
    const forwardRoom = Math.max(0, range - fromScrollTop);
    const direction = forwardRoom >= 1 ? 1 : -1;
    const available = direction > 0 ? forwardRoom : Math.max(0, fromScrollTop);
    const delta = Math.min(RESUME_SCROLLER_VALIDATION_STEP_PX, available);
    if (delta < 1) {
      const error = new Error("详情滚动器没有可验证的滚动范围");
      error.code = "RESUME_SCROLLER_VERIFICATION_FAILED";
      error.details = {
        phase: "range",
        state: stateSummary(before),
        diagnostics: before?.diagnostics,
      };
      throw error;
    }

    const targetScrollTop = fromScrollTop + direction * delta;
    let after = null;
    let restored = null;
    let reuseFirstSlice = false;
    let verificationError = null;
    let scrollOperationError = null;
    let verificationInputMode = null;
    let verificationScrollbarInput = null;
    try {
      // 输入已发送不代表页面已完成合成。连续两次读到同一有效位置后才采用。
      const sampleMovement = async () => {
        const deadline = Date.now() + SCROLL_SETTLE_TIMEOUT_MS;
        let previous = null;
        let verification;
        let samples = 0;
        let confirming = false;
        do {
          samples++;
          await sleep(RESUME_SCROLLER_POLL_MS);
          after = await read();
          const actualDelta = Number(after?.scrollTop) - fromScrollTop;
          const rootShift = Number(after?.rootBounds?.top) - Number(before.rootBounds?.top);
          const valid = after?.ok === true && after.scrollerIndex === before.scrollerIndex &&
            direction * actualDelta >= 1 && Math.abs(rootShift + actualDelta) <= 4;
          verification = {
            actualDelta, rootShift, moved: Math.abs(actualDelta) >= 1,
            stable: valid && previous !== null && previous.signature === after.signature
          };
          if (confirming) break;
          previous = valid ? after : null;
          // 后台定时器可能被节流，最后一次才看到位移时再给一次确认机会。
          if (!verification.stable && samples >= 2 && Date.now() >= deadline) {
            if (!valid) break;
            confirming = true;
          }
        } while (!verification.stable);
        return verification;
      };
      let verification;
      try {
        const dragState = await read({
          action: "scrollbar",
          targetScrollTop,
          reason: "verify-forward-scrollbar-priority",
          dragSteps: 1,
        });
        if (dragState.scrollbarInput) {
          verificationScrollbarInput = dragState.scrollbarInput;
          verificationInputMode =
            dragState.inputDispatchMode || "scrollbar-drag";
          verification = await sampleMovement();
        }
      } catch (error) {
        if (fatalInput(error)) throw error;
        console.warn("[任务流程] [BOSS简历长图] 滚动条优先验证失败，回退滚轮", {
          targetScrollTop,
          message: error?.message || String(error),
        });
      }

      if (!verification?.moved) {
        console.warn(
          "[任务流程] [BOSS简历长图] 滚动条未推动外层滚动器，改用滚轮",
          {
            targetScrollTop,
            inputMode: verificationInputMode,
          }
        );
        const movedState = await read({
          action: "wheelBy",
          deltaY: targetScrollTop - fromScrollTop,
          reason: "verify-forward-wheel-fallback",
        });
        // iframe 命中时未派发滚轮，但前一次拖动可能刚刚生效。
        const blocked = movedState.inputDispatchMode === "blocked-by-iframe";
        verification = await sampleMovement();
        if (!blocked || !verification.stable) verificationInputMode = movedState.inputDispatchMode;
      }

      if (!verification.stable) {
        verificationError = new Error(
          `详情滚动器验证失败 actualDelta=${verification.actualDelta} rootShift=${verification.rootShift}`
        );
        verificationError.code = "RESUME_SCROLLER_VERIFICATION_FAILED";
      } else {
        // initial 已通过截图前后签名和非空检查。验证期间换容器或布局改变则重新截取。
        reuseFirstSlice = direction > 0 && initial.contentTop === 0 &&
          initial.signature === before.signature && initial.scrollerIndex === before.scrollerIndex &&
          initial.rect.width === after.rect.width && initial.totalHeight === after.totalHeight &&
          initial.clientHeight === after.clientHeight && initial.scrollHeight === after.scrollHeight &&
          initial.diagnostics?.selectedFrameUrl === after.diagnostics?.selectedFrameUrl &&
          initial.diagnostics?.selectedCanvasBitmap?.width === after.diagnostics?.selectedCanvasBitmap?.width &&
          initial.diagnostics?.selectedCanvasBitmap?.height === after.diagnostics?.selectedCanvasBitmap?.height;
      }
    } catch (error) {
      scrollOperationError = error;
    }

    if (!reuseFirstSlice) {
      try {
        if (after && Math.abs(Number(after.scrollTop) - fromScrollTop) >= 1) {
          await read({
            action: "scrollbar",
            targetScrollTop: fromScrollTop,
            reason: "verify-restore-scrollbar",
            dragSteps: 1,
          });
          await sleep(RESUME_SCROLLER_POLL_MS);
        }
        restored = await read();
        if (Math.abs(Number(restored?.scrollTop) - fromScrollTop) > 2) {
          console.warn("[任务流程] [BOSS简历长图] 滚动器验证后恢复位置失败", {
            expectedScrollTop: fromScrollTop,
            actualScrollTop: restored?.scrollTop,
          });
        }
      } catch (error) {
        console.warn("[任务流程] [BOSS简历长图] 滚动器验证后恢复异常", {
          expectedScrollTop: fromScrollTop,
          message: error?.message || String(error),
        });
        if (!scrollOperationError && !verificationError) {
          scrollOperationError = error;
        }
      }
    }

    if (scrollOperationError) {
      if (!scrollOperationError.code) {
        scrollOperationError.code = "RESUME_SCROLLER_VERIFICATION_FAILED";
      }
      scrollOperationError.details = {
        targetScrollTop,
        inputMode: verificationInputMode,
        phase: "scroll-operation",
        before: stateSummary(before),
        after: stateSummary(after),
        restored: stateSummary(restored),
        beforeDiagnostics: before?.diagnostics,
        afterDiagnostics: after?.diagnostics,
      };
      throw scrollOperationError;
    }

    if (verificationError) {
      verificationError.details = {
        targetScrollTop,
        phase: "scroll",
        direction,
        delta,
        inputMode: verificationInputMode,
        scrollbarInput: verificationScrollbarInput,
        before: stateSummary(before),
        after: stateSummary(after),
        restored: stateSummary(restored),
        beforeDiagnostics: before?.diagnostics,
        afterDiagnostics: after?.diagnostics,
      };
      console.warn(
        "[任务流程] [BOSS简历长图] 详情滚动器验证失败 ✗",
        verificationError.details
      );
      throw verificationError;
    }
    console.log("[任务流程] [BOSS简历长图] 详情滚动器验证通过 ✓", {
      direction,
      delta,
      inputMode: verificationInputMode,
      fromScrollTop,
      toScrollTop: after?.scrollTop,
      rootShift:
        Number(after?.rootBounds?.top) - Number(before.rootBounds?.top),
      scrollerIndex: before.scrollerIndex,
      scrollerClass: before.scrollerClass,
    });
    runtimeEvent("search", "screenshot.scroll", "SUCCESS", {
      ...captureContext(), ...scrollMetrics(after), actionType: "VERIFY",
      inputMode: verificationInputMode, fromScrollTop, targetScrollTop,
      actualDelta: after.scrollTop - fromScrollTop,
      rootShift: after.rootBounds?.top - before.rootBounds?.top,
      restoredScrollTop: restored?.scrollTop
    });
    return reuseFirstSlice;
  };
  const scrollProgressed = (delta, expectedDirection, minimumProgress = 1) => {
    if (expectedDirection > 0) return delta >= minimumProgress;
    if (expectedDirection < 0) return delta <= -minimumProgress;
    return Math.abs(delta) >= minimumProgress;
  };
  const scrollTargetReached = (state, targetScrollTop, expectedDirection) => {
    if (expectedDirection > 0 && isScrollerAtEnd(state)) return true;
    return (
      Math.abs(Number(state?.scrollTop || 0) - Number(targetScrollTop)) <=
      SCROLL_TARGET_TOLERANCE_PX
    );
  };
  const evaluateScrollProgress = (
    state,
    fromScrollTop,
    targetScrollTop,
    expectedDirection,
    minimumProgress,
    acceptDirectionalProgress
  ) => {
    // Scrollbar thumb coordinates are rounded to integer screen pixels, so the
    // resulting page offset can miss the requested target by several pixels.
    // For that input path, meaningful movement in the intended direction is the
    // success signal; slice coverage is validated after capture.
    const delta = Number(state?.scrollTop || 0) - fromScrollTop;
    const progressed = scrollProgressed(
      delta,
      expectedDirection,
      minimumProgress
    );
    const targetReached = scrollTargetReached(
      state,
      targetScrollTop,
      expectedDirection
    );
    return {
      delta,
      progressed,
      targetReached,
      // A sub-pixel scrollTop difference can survive scrollbar restore on
      // Windows. If the current position already satisfies the target
      // tolerance, requiring another input would cause a false failure.
      accepted: targetReached || (progressed && acceptDirectionalProgress),
    };
  };
  const waitForScrollTarget = async (
    fromScrollTop,
    targetScrollTop,
    phaseLabel,
    { actionType, input, requestedOffset },
    expectedDirection = 0,
    minimumProgress = 1,
    acceptDirectionalProgress = false
  ) => {
    const inputMode = input.inputDispatchMode;
    const target = (input.scrollbarInput || input.scrollInput)?.target;
    const startedAt = Date.now();
    let latest = null;
    do {
      latest = await read();
      const progress = evaluateScrollProgress(
        latest,
        fromScrollTop,
        targetScrollTop,
        expectedDirection,
        minimumProgress,
        acceptDirectionalProgress
      );
      const waitedMs = Date.now() - startedAt;
      if (progress.accepted || waitedMs >= SCROLL_SETTLE_TIMEOUT_MS) {
        runtimeEvent("search", "screenshot.scroll", progress.accepted ? "SUCCESS" : "TIMEOUT", {
          ...captureContext(), ...scrollMetrics(latest),
          actionType, inputMode, scrollIndex: input.scrollIndex, inputEventCount: input.inputEventCount,
          frameDepth: target?.frameDepth, insideScroller: target?.insideScroller,
          requestedOffset, fromScrollTop, targetScrollTop, actualDelta: progress.delta,
          minimumProgress, waitedMs, progressed: progress.progressed,
          targetReached: progress.targetReached,
          reason: inputMode === "blocked-by-iframe" ? "IFRAME_BLOCKED"
            : progress.accepted ? (progress.targetReached ? "TARGET_REACHED" : "DIRECTIONAL_PROGRESS")
            : scrollOutcome(progress.delta, expectedDirection, minimumProgress)
        });
      }
      if (progress.accepted) {
        console.log("[任务流程] [BOSS简历长图] 滚动位置已确认 ✓", {
          phaseLabel,
          inputMode,
          fromScrollTop,
          targetScrollTop,
          toScrollTop: latest.scrollTop,
          delta: progress.delta,
          targetReached: progress.targetReached,
          acceptedBy: progress.targetReached
            ? "target"
            : "directional-progress",
          scrollerIndex: latest.scrollerIndex,
          scrollerClass: latest.scrollerClass,
          scrollerRange: latest.scrollerRange,
          waitedMs: Date.now() - startedAt,
        });
        return latest;
      }
      if (waitedMs >= SCROLL_SETTLE_TIMEOUT_MS) break;
      await sleep(SCROLL_SETTLE_POLL_MS);
    } while (true);
    return latest || (await read());
  };
  const slices = [];
  let covered = 0;
  const stalledTail = (state) => isSearchTailStalled(state, covered, slices.at(-1)?.state);
  const scrollAttempt = async (contentOffset, phaseLabel) => {
    const requestedOffset = Math.max(0, Number(contentOffset) || 0);
    const before = await read();
    if (!Number.isInteger(before?.scrollerIndex) || before.scrollerIndex < 0) {
      const error = new Error(`未找到简历滚动容器: ${phaseLabel}`);
      error.code = "RESUME_SCROLLER_NOT_FOUND";
      throw error;
    }
    const fromScrollTop = Number(before.scrollTop) || 0;
    let latest = before;
    let priorityScrollbarState = null;
    let priorityScrollbarError = null;
    try {
      priorityScrollbarState = await read({
        action: "scrollbar",
        contentOffset: requestedOffset,
        reason: `${phaseLabel}-scrollbar-priority`,
      });
    } catch (error) {
      if (fatalInput(error) || error?.code?.endsWith("_TIMEOUT")) throw error;
      runtimeEvent("search", "screenshot.scroll", "FAILED", {
        ...captureContext(), ...scrollMetrics(before), actionType: "PRIORITY_DRAG",
        fromScrollTop, requestedOffset, reason: "DRAG_ERROR", errorCode: error?.code
      });
      priorityScrollbarError = error;
      console.warn("[任务流程] [BOSS简历长图] 滚动条优先拖动失败，回退滚轮", {
        phaseLabel,
        requestedOffset,
        message: error?.message || String(error),
      });
    }
    if (
      !priorityScrollbarState?.scrollbarInput &&
      priorityScrollbarState?.ok &&
      isScrollerAtEnd(priorityScrollbarState)
    ) {
      console.log(
        "[任务流程] [BOSS简历长图] 滚动器已到底，保留当前位置用于末屏修正",
        {
          phaseLabel,
          requestedOffset,
          scrollTop: priorityScrollbarState.scrollTop,
          scrollHeight: priorityScrollbarState.scrollHeight,
          clientHeight: priorityScrollbarState.clientHeight,
        }
      );
      return priorityScrollbarState;
    }
    if (priorityScrollbarState?.scrollbarInput) {
      const scrollbarInput = priorityScrollbarState.scrollbarInput;
      const priorityDirection = Math.sign(Number(scrollbarInput.deltaY) || 0);
      const priorityMinimumProgress = Math.min(
        4,
        Math.abs(Number(scrollbarInput.deltaY) || 1)
      );
      latest = await waitForScrollTarget(
        fromScrollTop,
        scrollbarInput.toScrollTop,
        phaseLabel,
        { actionType: "PRIORITY_DRAG", input: priorityScrollbarState, requestedOffset },
        priorityDirection,
        priorityMinimumProgress,
        true
      );
      if (
        evaluateScrollProgress(
          latest,
          fromScrollTop,
          scrollbarInput.toScrollTop,
          priorityDirection,
          priorityMinimumProgress,
          true
        ).accepted
      ) {
        return latest;
      }
      // 只差约一个滑块像素时，避免重复拖动把页面反向拉回。
      if (priorityDirection > 0 && stalledTail(latest) &&
          latest.totalHeight - covered <= SEARCH_TAIL_ROUNDING_PX) return latest;
      console.warn(
        "[任务流程] [BOSS简历长图] 优先滚动条拖动未产生有效位移，回退滚轮",
        {
          phaseLabel,
          requestedOffset,
          fromScrollTop,
          actualScrollTop: latest?.scrollTop,
          targetScrollTop: scrollbarInput.toScrollTop,
        }
      );
    }

    const normal = await read({
      action: "scroll",
      contentOffset: requestedOffset,
    });
    if (!normal?.scrollInput) return normal;
    const expectedDirection = Math.sign(Number(normal.scrollInput.deltaY) || 0);
    const minimumProgress = Math.min(
      4,
      Math.abs(Number(normal.scrollInput.deltaY) || 1)
    );

    const wheelBlocked = normal.inputDispatchMode === "blocked-by-iframe";
    let alternate = null;
    if (wheelBlocked) {
      runtimeEvent("search", "screenshot.scroll", "SKIPPED", {
        ...captureContext(), ...scrollMetrics(normal), actionType: "WHEEL",
        inputMode: normal.inputDispatchMode, reason: "IFRAME_BLOCKED",
        frameDepth: normal.scrollInput.target?.frameDepth, insideScroller: false,
        requestedOffset, fromScrollTop, targetScrollTop: normal.scrollInput.toScrollTop
      });
    }
    if (!wheelBlocked) {
      latest = await waitForScrollTarget(
        fromScrollTop,
        normal.scrollInput.toScrollTop,
        phaseLabel,
        { actionType: "WHEEL", input: normal, requestedOffset },
        expectedDirection,
        minimumProgress
      );
      if (
        evaluateScrollProgress(
          latest,
          fromScrollTop,
          normal.scrollInput.toScrollTop,
          expectedDirection,
          minimumProgress,
          false
        ).accepted
      ) {
        return latest;
      }

      console.warn("[任务流程] [BOSS简历长图] 滚轮未推进，更换滚轮落点重试", {
        phaseLabel,
        requestedOffset,
        fromScrollTop,
        inputMode: normal.inputDispatchMode,
        scrollerIndex: latest?.scrollerIndex,
        scrollerClass: latest?.scrollerClass,
        rect: latest?.rect,
      });
      alternate = await read({
        action: "scroll",
        contentOffset: requestedOffset,
        alternateScrollInput: true,
      });
      if (!alternate?.scrollInput) return alternate;
      latest = await waitForScrollTarget(
        fromScrollTop,
        alternate.scrollInput.toScrollTop,
        phaseLabel,
        { actionType: "ALTERNATE_WHEEL", input: alternate, requestedOffset },
        expectedDirection,
        minimumProgress
      );
      if (
        evaluateScrollProgress(
          latest,
          fromScrollTop,
          alternate.scrollInput.toScrollTop,
          expectedDirection,
          minimumProgress,
          false
        ).accepted
      ) {
        return latest;
      }
    }

    const scrollbarTarget = (alternate || normal).scrollInput.toScrollTop;
    console.warn(
      "[任务流程] [BOSS简历长图] 外层滚动器由 iframe 覆盖，直接使用滚动条拖动",
      {
        phaseLabel,
        requestedOffset,
        fromScrollTop,
        targetScrollTop: scrollbarTarget,
        wheelBlocked,
      }
    );
    const dragState = await read({
      action: "scrollbar",
      targetScrollTop: scrollbarTarget,
      reason: `${phaseLabel}-scrollbar`,
    });
    if (dragState?.scrollbarInput) {
      latest = await waitForScrollTarget(
        fromScrollTop,
        scrollbarTarget,
        phaseLabel,
        { actionType: "FALLBACK_DRAG", input: dragState, requestedOffset },
        expectedDirection,
        minimumProgress,
        true
      );
      if (
        evaluateScrollProgress(
          latest,
          fromScrollTop,
          scrollbarTarget,
          expectedDirection,
          minimumProgress,
          true
        ).accepted
      ) {
        return latest;
      }
    }

    if (!dragState?.scrollbarInput) {
      runtimeEvent("search", "screenshot.scroll", "SKIPPED", {
        ...captureContext(), ...scrollMetrics(dragState), actionType: "FALLBACK_DRAG",
        fromScrollTop, requestedOffset, targetScrollTop: scrollbarTarget, reason: "NO_DRAG_INPUT"
      });
    }
    const finalProgress = evaluateScrollProgress(
      latest,
      fromScrollTop,
      scrollbarTarget,
      expectedDirection,
      minimumProgress,
      true
    );
    if (expectedDirection > 0 && stalledTail(latest)) return latest;
    const failureReason =
      Math.abs(finalProgress.delta) < 1 ? "未产生位移" : "位移不足或方向异常";
    const error = new Error(
      `简历滚动条拖动失败：${failureReason} phase=${phaseLabel} ` +
        `from=${fromScrollTop} to=${latest?.scrollTop} target=${scrollbarTarget} ` +
        `delta=${finalProgress.delta} class=${latest?.scrollerClass || ""}`
    );
    error.code = "RESUME_CDP_SCROLL_FAILED";
    error.details = {
      phaseLabel,
      requestedOffset,
      fromScrollTop,
      targetScrollTop: scrollbarTarget,
      actualScrollTop: latest?.scrollTop,
      actualDelta: finalProgress.delta,
      minimumProgress,
      latest: stateSummary(latest),
      normalInput: normal.scrollInput,
      normalInputMode: normal.inputDispatchMode,
      alternateInput: alternate?.scrollInput || null,
      alternateInputMode: alternate?.inputDispatchMode || null,
      scrollbarInput: dragState?.scrollbarInput || null,
      priorityScrollbarInput: priorityScrollbarState?.scrollbarInput || null,
      priorityScrollbarError: priorityScrollbarError?.message || null,
    };
    console.warn(
      "[任务流程] [BOSS简历长图] 滚动条拖动未产生有效位移，停止自动滚动",
      error.details
    );
    throw error;
  };
  const scrollToContentOffset = async (offset, label) => {
    targetDeadline = Date.now() + 12000;
    try {
      return await scrollAttempt(offset, label);
    } catch (error) {
      if (!["DRAG_TIMEOUT", "CDP_INPUT_TIMEOUT", "SCROLL_TARGET_TIMEOUT", "SCROLL_INPUT_TIMEOUT"].includes(error?.code)) throw error;
      // 输入已安全退出。超时不代表页面没有移动，只读复核一次，禁止盲目重复派发。
      targetDeadline = Infinity;
      const actual = await read();
      const previous = slices.at(-1)?.state;
      if (actual?.ok && (stalledTail(actual) ||
          (offset === 0 && actual.contentTop === 0) ||
          (previous && actual.scrollerIndex === previous.scrollerIndex &&
            actual.contentTop <= covered && actual.contentTop + actual.rect.height > covered))) {
        return actual;
      }
      throw error;
    } finally {
      targetDeadline = Infinity;
    }
  };

  const captureSlice = async (rect, signature) => {
    // 所有分片只订阅目标页。首屏主动重绘，后续分片仅重试时重绘，最后一次同时复核后台视口。
    for (let attempt = 1; attempt <= 3; attempt++) {
      checkStopped();
      const started = Date.now();
      const repaint = captureStage === "FIRST_PROBE" || attempt > 1;
      const { fields, mark } = createFrameTiming();
      let stats;
      let errorCode;
      try {
        const result = await withinDeadline(async () => {
          mark("IPC");
          const response = await automation.captureTab({
            tabId, rect, captureMode: BOSS_RESUME_CAPTURE_MODE, rawFrame: true,
            repaint, restoreViewport: attempt === 3, deadline: sliceDeadline
          });
          mark();
          stats = response?.data || response?.error;
          return response;
        }, sliceDeadline, "RESUME_SLICE_TIMEOUT");
        checkStopped();
        if (!result?.ok || !result.data?.base64) {
          throw captureError(result?.error?.code || "RESUME_CAPTURE_EMPTY");
        }
        return await withinDeadline(() => cropCapturedFrame(result.data, rect, mark),
          sliceDeadline, "RESUME_SLICE_TIMEOUT");
      } catch (error) {
        errorCode = error?.code || "RESUME_CAPTURE_FAILED";
        if (attempt === 3 || ["TASK_STOPPED", "FRAME_NAVIGATED", "TAB_NOT_FOUND", "WEB_CONTENTS_DESTROYED",
          "WC_DESTROYED", "RESUME_SLICE_TIMEOUT", "BAD_REQUEST"].includes(errorCode)) throw error;
      } finally {
        mark();
        runtimeEvent("search", "screenshot.frame", errorCode ? "FAILED" : "SUCCESS", {
          ...captureContext(), ...fields, mainBase64Ms: stats?.mainBase64Ms,
          frameAttempt: attempt, repaintRequested: repaint, errorCode,
          durationMs: Date.now() - started, mainDurationMs: stats?.mainDurationMs,
          emptyFrameCount: stats?.emptyFrameCount, tabActive: stats?.tabActive,
          windowMinimized: stats?.windowMinimized
        });
      }
      await sleep(400);
      const next = await read();
      if (!next?.ok || next.signature !== signature) return null;
    }
  };
  const waitForStableSlice = async (
    timeoutMs = SLICE_RENDER_TIMEOUT_MS,
    phaseLabel = "分片"
  ) => {
    const waitStartedAt = Date.now();
    await sleep(750);
    const deadline = sliceDeadline;
    let lastCode = "RESUME_CANVAS_NOT_READY";
    let lastFailureSignature = "";
    let attempts = 0;
    let layoutRepairAttempted = false;
    while (Date.now() < deadline) {
      attempts++;
      const state = await read();
      if (!state?.ok) {
        lastCode = state?.code || lastCode;
        const failureSignature = JSON.stringify(state || {});
        if (failureSignature !== lastFailureSignature) {
          lastFailureSignature = failureSignature;
          console.warn("[任务流程] [BOSS简历长图] 截图区域尚不可用", {
            phaseLabel,
            attempts,
            waitedMs: Date.now() - waitStartedAt,
            ...stateSummary(state),
          });
        }
        if (
          !layoutRepairAttempted &&
          state?.code === "RESUME_VISIBLE_HEIGHT_TOO_SMALL"
        ) {
          layoutRepairAttempted = true;
          console.warn(
            "[任务流程] [BOSS简历长图] 简历可见高度异常，重新校正 iframe 高度",
            {
              phaseLabel,
              attempts,
              ...stateSummary(state),
            }
          );
          await read({ repairFrameHeight: true });
          await sleep(300);
          continue;
        }
        await sleep(250);
        continue;
      }
      checkStopped();
      const shot = await captureSlice(state.rect, state.signature);
      if (!shot) continue;
      checkStopped();
      const { base64 } = shot;
      runtimeEvent("search", "screenshot.slice", "CAPTURED", { ...captureContext(), lastScrollTop: Math.round(state.scrollTop), scrollHeight: Math.round(state.scrollHeight), clientHeight: Math.round(state.clientHeight) });
      console.log("[任务流程] [BOSS简历长图] 分片截图返回", {
        phaseLabel,
        captureMode: shot.captureMode || "unknown",
        requestedRect: state.rect,
        output: { width: shot.width, height: shot.height, bytes: shot.bytes },
        sourceFrame: shot.sourceFrame,
        scrollTop: state.scrollTop,
        scrollHeight: state.scrollHeight,
        clientHeight: state.clientHeight,
      });
      const after = await read();
      if (after?.signature === state.signature) {
        const hasContent = await withinDeadline(() => screenshotHasContent(base64),
          sliceDeadline, "RESUME_SLICE_TIMEOUT");
        if (hasContent) {
          console.log("[任务流程] [BOSS简历长图] 截图区域已稳定就绪 ✓", {
            phaseLabel,
            attempts,
            waitedMs: Date.now() - waitStartedAt,
            ...stateSummary(state),
          });
          return { state, base64 };
        }
        lastCode = "RESUME_CANVAS_BLANK";
        console.warn("[任务流程] [BOSS简历长图] 截图内容为空，继续等待", {
          phaseLabel,
          attempts,
          rect: state.rect,
          scrollTop: state.scrollTop,
        });
      } else {
        console.warn("[任务流程] [BOSS简历长图] 截图期间区域发生变化，重试", {
          phaseLabel,
          attempts,
          before: stateSummary(state),
          after: stateSummary(after),
        });
      }
      await sleep(300);
    }
    console.warn("[任务流程] [BOSS简历长图] 截图区域就绪等待超时", {
      phaseLabel,
      attempts,
      waitedMs: Date.now() - waitStartedAt,
      timeoutMs,
      lastCode,
    });
    const error = new Error(`简历 canvas 未完成渲染: ${lastCode}`);
    error.code = lastCode;
    throw error;
  };
  const captureStableSlice = async (timeoutMs, label) => {
    sliceDeadline = Date.now() + timeoutMs;
    try {
      return await waitForStableSlice(timeoutMs, label);
    } finally {
      sliceDeadline = Infinity;
    }
  };
  const captureNextSlice = async (label) => {
    const position = await scrollToContentOffset(Math.max(0, covered - 80), label);
    // 无新增像素时只传递测量结果做末屏复核，不将其加入分片。
    if (stalledTail(position)) return { state: position };
    return captureStableSlice(SLICE_RENDER_TIMEOUT_MS, label);
  };
  let initialScrollTop = null;
  let bottomAdjustAttempt = 0;
  try {
    // 先记录调用前位置，再把滚动容器恢复到顶部，保证第一条带从内容 0 开始；
    // 结束时仍恢复用户原来的位置。
    // 详情刚打开时，BOSS 可能保留了上一次的滚动位置，甚至在首帧内
    // #resume 完全位于可见区域外。旧逻辑先等待 captureStableSlice 成功，
    // 再判断 scrollTop，结果永远走不到“回到顶部”：首屏直接以
    // RESUME_NOT_VISIBLE 超时并被关闭。这里先探测并记录原滚动位置，
    // 若首屏不可见就把详情和所属 iframe 滚入视口，再回到内容顶部。
    let initialProbe = await waitForResumeDetailScroller(
      RESUME_SCROLLER_READY_TIMEOUT_MS
    );
    const probedScrollerIndex = scrollerIndex;
    initialScrollTop = Number.isFinite(initialProbe?.scrollTop)
      ? initialProbe.scrollTop
      : null;
    console.log(
      "[任务流程] [BOSS简历长图] 首屏探测完成 diagnostics=" +
        JSON.stringify({
          savedScrollTop: initialScrollTop,
          probedScrollerIndex,
          state: stateSummary(initialProbe),
          readiness: initialProbe?.readiness,
        })
    );
    // 条件等待已经确认详情滚动器连续稳定；这里仍允许后续读取根据 DOM 重新定位索引。
    scrollerIndex = null;
    if (!resolveBossResumeDetailReadiness(initialProbe).viewportReady) {
      console.warn(
        "[任务流程] [BOSS简历长图] 首屏不可截取，开始恢复详情视口"
      );
      captureStage = "REVEAL_TOP";
      initialProbe = await revealResumeDetailViewport(initialProbe);
      await scrollToContentOffset(0, "首屏回顶");
    }
    captureStage = "FIRST_PROBE";
    const initial = await captureStableSlice(INITIAL_RENDER_TIMEOUT_MS, "首屏");
    captureStage = "VERIFY_SCROLLER";
    const reuseFirstSlice = await verifyResumeDetailScroller(initial.state);
    if (initialScrollTop === null) initialScrollTop = initial.state.scrollTop;
    if (!reuseFirstSlice && initialScrollTop > 0) {
      console.log(
        `[任务流程] [BOSS简历长图] 恢复首屏起点前先回到顶部 scrollTop=${initialScrollTop}`
      );
      captureStage = "RESET_TOP";
      await scrollToContentOffset(0, "首屏重置");
      await captureStableSlice(INITIAL_RENDER_TIMEOUT_MS, "首屏重置后");
    }
    for (let index = 0; index < MAX_RESUME_SLICES; index++) {
      captureStage = "SLICE";
      sliceNo = index + 1;
      const phaseLabel = `分片 ${index + 1}`;
      console.log("[任务流程] [BOSS简历长图] 准备滚动并截图", {
        phaseLabel,
        covered,
        nextContentOffset: Math.max(0, covered - 80),
        initialScrollTop,
      });
      let slice;
      if (index === 0 && reuseFirstSlice) {
        slice = initial;
      } else {
        slice = await captureNextSlice(phaseLabel);
      }
      if (index === 0) {
        slice = await recoverSearchFirstSlice(slice, async () => {
          console.info("[任务流程] [BOSS简历长图] 首片顶部有缺口，重新定位并截图", {
            missingTop: slice.state.contentTop,
          });
          await revealResumeDetailViewport(slice.state);
          captureStage = "REALIGN_TOP";
          await scrollToContentOffset(0, "首片重新定位");
          return captureStableSlice(SLICE_RENDER_TIMEOUT_MS, "首片重新截图");
        });
      }
      let state = slice.state;
      let bottom = Math.min(
        state.totalHeight,
        state.contentTop + state.rect.height
      );
      const strategies = ["compact"];
      while (
        (state.contentTop > covered || bottom <= covered) && !stalledTail(state) &&
        bottomAdjustAttempt < strategies.length &&
        state.totalHeight > bottom
      ) {
        const adjusted = await read({
          action: "makeBottomReachable",
          strategy: strategies[bottomAdjustAttempt],
        });
        if (!adjusted?.viewportAdjustment) break;
        bottomAdjustAttempt++;
        captureStage = "BOTTOM_ADJUST";
        slice = await captureNextSlice(`${phaseLabel} 回退修正`);
        state = slice.state;
        bottom = Math.min(
          state.totalHeight,
          state.contentTop + state.rect.height
        );
      }
      const acceptTail = stalledTail(state);
      if (!acceptTail && (state.contentTop > covered || bottom <= covered)) {
        const failureDetails = {
          covered,
          bottom,
          contentTop: state.contentTop,
          totalHeight: state.totalHeight,
          scrollTop: state.scrollTop,
          scrollHeight: state.scrollHeight,
          clientHeight: state.clientHeight,
          rect: state.rect,
          bottomAdjustAttempt,
          atScrollerEnd: isScrollerAtEnd(state),
        };
        console.warn("[任务流程] [BOSS简历长图] 分片无法连续覆盖", {
          ...failureDetails,
        });
        throw new Error("简历滚动后存在缺片或未前进，已取消上传不完整截图");
      }
      if (slices.length && state.rect.width !== slices[0].state.rect.width) {
        throw new Error("简历截图期间窗口宽度发生变化，请重试");
      }
      if (bottom > covered) {
        slices.push({ ...slice, from: covered, to: bottom });
        covered = bottom;
        console.log("[任务流程] [BOSS简历长图] 分片已入库", {
          slice: slices.length,
          phaseLabel,
          from: slices[slices.length - 1].from,
          to: slices[slices.length - 1].to,
          covered,
          targetHeight: state.totalHeight,
          scrollTop: state.scrollTop,
          scrollHeight: state.scrollHeight,
          clientHeight: state.clientHeight,
          rect: state.rect,
        });
      }
      if (!acceptTail && covered < state.totalHeight) {
        // If the next requested offset is beyond the current scroll range, the
        // next pass would only capture a narrow tail and then repair again.
        // Expand the range before that pass so the final overlap stays stable.
        const nextContentOffset = Math.max(0, covered - 80);
        const currentMaxScrollTop = Math.max(
          0,
          state.scrollHeight - state.clientHeight
        );
        const finalContentOffsetNeeded = Math.max(
          0,
          state.totalHeight - state.rect.height
        );
        const reachableContentOffset = Math.min(
          nextContentOffset,
          finalContentOffsetNeeded
        );
        const missingScrollRange = reachableContentOffset - currentMaxScrollTop;
        if (missingScrollRange > 1 && bottomAdjustAttempt < strategies.length) {
          const expanded = await read({
            action: "makeBottomReachable",
            strategy: strategies[bottomAdjustAttempt],
          });
          if (expanded?.viewportAdjustment) {
            bottomAdjustAttempt++;
            console.log(
              "[任务流程] [BOSS简历长图] 预判末屏滚动不足，提前压缩可视容器",
              {
                nextContentOffset,
                reachableContentOffset,
                currentMaxScrollTop,
                missingScrollRange,
                strategy: expanded.viewportAdjustment.strategy,
                maxHeight: expanded.viewportAdjustment.maxHeight,
                scrollHeight: expanded.scrollHeight,
                clientHeight: expanded.clientHeight,
              }
            );
          }
        }
      }
      if (acceptTail || covered === state.totalHeight) {
        await sleep(1000);
        const last = await read();
        if (!last?.ok) throw new Error(last?.code || "RESUME_DETAIL_CLOSED");
        if (acceptTail) {
          if (!stalledTail(last)) continue;
          console.info("[任务流程] [BOSS简历长图] 末页滚动停滞，按实际覆盖高度拼接", {
            covered, missingPixels: last.totalHeight - covered
          });
        } else if (last.totalHeight > covered) continue;
        if (!acceptTail && last.totalHeight !== covered) {
          throw new Error("RESUME_HEIGHT_CHANGED");
        }
        checkStopped();
        captureStage = "STITCH";
        const result = await stitchResumeSlices(slices, covered);
        checkStopped();
        if (acceptTail) {
          result.incomplete = true;
          result.partialReason = "TAIL_STALLED";
          result.capturedHeight = covered;
          result.totalHeight = last.totalHeight;
        }
        runtimeEvent("search", "screenshot.capture", "SUCCESS", {
          reason: result.partialReason,
          ...captureContext(), ...scrollMetrics(last), durationMs: Date.now() - captureStartedAt,
          coveredHeight: covered, sliceCount: result.sliceCount
        });
        console.log("[任务流程] [BOSS简历长图] 拼接完成 ✓", {
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          slices: result.sliceCount,
          initialScrollTop,
          finalScrollTop: last.scrollTop,
          totalElapsedMs: Date.now() - captureStartedAt,
        });
        return result;
      }
    }
    throw new Error("简历分片达到上限，未覆盖全文，已取消上传");
  } catch (error) {
    runtimeFailure("search", "screenshot.capture", error, {
      ...captureContext(), ...scrollFailureFields(error),
      durationMs: Date.now() - captureStartedAt, coveredHeight: covered,
      sliceCount: slices.length, errorCode: "RESUME_CAPTURE_FAILED"
    });
    console.warn("[任务流程] [BOSS简历长图] 截图流程失败 ✗", {
      tabId,
      elapsedMs: Date.now() - captureStartedAt,
      covered,
      slices: slices.length,
      initialScrollTop,
      scrollerIndex,
      code: error?.code,
      message: error?.message || String(error),
    });
    throw error;
  } finally {
    if (initialScrollTop !== null && !inputUnsafe) {
      const restoreStartedAt = Date.now();
      try {
        await read({
          action: "restore",
          scrollTop: initialScrollTop,
          scrollerIndex,
          viewportAdjustments,
          frameAdjustments,
        });
        await read({
          action: "scrollbar",
          targetScrollTop: initialScrollTop,
          reason: "restore-scrollbar",
        });
        await sleep(180);
        let restoredState = await read();
        if (
          Math.abs(Number(restoredState?.scrollTop || 0) - initialScrollTop) > 2
        ) {
          console.warn(
            "[任务流程] [BOSS简历长图] 滚动条恢复未到达目标，重试一次",
            {
              expectedScrollTop: initialScrollTop,
              actualScrollTop: restoredState?.scrollTop,
            }
          );
          await read({
            action: "scrollbar",
            targetScrollTop: initialScrollTop,
            reason: "restore-retry-scrollbar",
          });
          await sleep(180);
          restoredState = await read();
        }
        const restoredPosition =
          Math.abs(Number(restoredState?.scrollTop || 0) - initialScrollTop) <=
          2;
        console.log("[任务流程] [BOSS简历长图] 原始滚动位置恢复完成", {
          expectedScrollTop: initialScrollTop,
          actualScrollTop: restoredState?.scrollTop,
          restoredPosition,
          elapsedMs: Date.now() - restoreStartedAt,
        });
      } catch (error) {
        console.warn("[任务流程] [BOSS简历长图] 恢复原始滚动位置失败", {
          scrollTop: initialScrollTop,
          elapsedMs: Date.now() - restoreStartedAt,
          message: error?.message || String(error),
        });
      }
    }
  }
}

export async function captureBossReplyAttachmentLongScreenshot(
  tabId,
  { shouldAbort, logContext = captureRuntimeTask() } = {}
) {
  const startedAt = Date.now();
  const automation = window.api?.automation;
  if (
    !automation?.evalOnTab ||
    !automation?.captureTab ||
    (!automation?.mouseWheel && !automation?.sendCdp)
  ) {
    throw new Error("当前客户端版本不支持附件截图");
  }

  const checkStopped = () => {
    if (shouldAbort?.()) {
      const error = new Error("任务已停止，取消附件截图");
      error.code = "TASK_STOPPED";
      throw error;
    }
  };

  const readFrameState = async (inputPoint = null) => {
    checkStopped();
    const response = await automation.evalOnTab({
      tabId,
      code: `(() => {
        const isVisible = (element) => {
          if (!element) return false;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return rect.width > 8 && rect.height > 8 &&
            style.display !== 'none' && style.visibility !== 'hidden';
        };
        const dialogs = Array.from(document.querySelectorAll('.resume-common-dialog'));
        const dialog = dialogs.find(isVisible);
        const frame = dialog?.querySelector('iframe.attachment-iframe');
        const loading = dialog?.querySelector('.data-tips .attachment-blank');
        const rect = frame?.getBoundingClientRect?.();
        const bounds = (left, top, width, height) => ({
          left, top, right: left + width, bottom: top + height, width, height
        });
        const ready = Boolean(dialog && frame && isVisible(frame) && !isVisible(loading));
        const viewport = {
          window: bounds(0, 0, innerWidth, innerHeight),
          iframe: rect ? bounds(rect.left, rect.top, rect.width, rect.height) : null,
          iframeClient: frame ? bounds(0, 0, frame.clientWidth, frame.clientHeight) : null,
          scrollerInFrame: null,
          scrollerInWindow: null,
          failedChecks: []
        };
        let captureRect = null;
        let scrollbarX = null;
        let innerDocAccessible = false;
        let innerScrollerClass = '';
        let innerScrollTop = 0;
        let innerScrollHeight = 0;
        let innerClientHeight = 0;
        let innerPageCount = 0;
        let innerContentReady = false;
        try {
          const doc = frame?.contentDocument;
          if (doc) {
            innerDocAccessible = true;
            const pages = doc.querySelectorAll('.pdfViewer .page, .bzl-office-pdf-wrapper .page');
            innerPageCount = pages.length;
            const content = pages[0] || doc.querySelector('.bzl-office-pdf canvas, .pdfViewer canvas, canvas');
            const preferred = doc.querySelector(${JSON.stringify(
              BOSS_PDF_SCROLLER_SELECTOR
            )});
            let scroller = content?.parentElement;
            while (scroller) {
              const style = doc.defaultView.getComputedStyle(scroller);
              if (scroller.clientHeight > 0 && (scroller === doc.scrollingElement ||
                  /auto|scroll|overlay/.test(style.overflowY)) &&
                  (scroller.scrollHeight > scroller.clientHeight || scroller === preferred)) break;
              scroller = scroller.parentElement;
            }
            scroller ??= doc.scrollingElement;
            if (scroller && content && scroller.contains(content) &&
                (!pages.length || scroller.contains(pages[pages.length - 1]))) {
              innerScrollerClass = String(scroller.className || scroller.tagName).slice(0, 120);
              innerScrollTop = scroller.scrollTop;
              innerScrollHeight = scroller.scrollHeight;
              innerClientHeight = scroller.clientHeight;
              const isDocument = scroller === doc.scrollingElement;
              const box = scroller.getBoundingClientRect();
              const left = isDocument ? 0 : box.left + scroller.clientLeft;
              const top = isDocument ? 0 : box.top + scroller.clientTop;
              const x = rect.left + frame.clientLeft + left;
              const y = rect.top + frame.clientTop + top;
              const width = scroller.clientWidth;
              viewport.scrollerInFrame = bounds(left, top, width, innerClientHeight);
              viewport.scrollerInWindow = bounds(x, y, width, innerClientHeight);
              const check = (name, differencePx, tolerancePx, strict = false) => {
                if (strict ? differencePx >= tolerancePx : differencePx > tolerancePx) {
                  viewport.failedChecks.push({ name, differencePx, tolerancePx });
                }
              };
              check('iframe.scaleHeight', Math.abs(frame.offsetHeight - rect.height), 1, true);
              check('iframe.scaleWidth', Math.abs(frame.offsetWidth - rect.width), 1, true);
              check('scroller.width', 1 - width, 0);
              check('scroller.height', 1 - innerClientHeight, 0);
              check('scroller.scrollHeight', innerClientHeight - innerScrollHeight, 0);
              for (const [name, area, limit] of [
                ['iframe', viewport.scrollerInFrame, viewport.iframeClient],
                ['window', viewport.scrollerInWindow, viewport.window]
              ]) {
                check(name + '.left', limit.left - area.left, 0);
                check(name + '.top', limit.top - area.top, 0);
                check(name + '.right', area.right - limit.right, 1);
                check(name + '.bottom', area.bottom - limit.bottom, 1);
              }
              if (!viewport.failedChecks.length) {
                captureRect = { x, y, width, height: innerClientHeight };
                const gutter = isDocument ? frame.clientWidth - width :
                  box.right - left - width - (parseFloat(doc.defaultView.getComputedStyle(scroller).borderRightWidth) || 0);
                const trackX = Math.floor(x + width + (gutter > 0 ? gutter / 2 : -2));
                if (trackX >= rect.left && trackX < rect.right && trackX >= 0 && trackX < innerWidth &&
                    document.elementFromPoint(trackX, y + innerClientHeight / 2) === frame) {
                  scrollbarX = trackX;
                }
              }
              innerContentReady = content.getBoundingClientRect().height > 0 &&
                (innerScrollHeight > innerClientHeight || innerPageCount > 0);
            }
          }
        } catch {}
        const point = ${JSON.stringify(inputPoint)};
        let hit;
        if (point) {
          const outer = document.elementFromPoint(point.x, point.y);
          const iframe = outer?.tagName === 'IFRAME';
          hit = { frameHit: iframe ? (outer === frame ? 'ATTACHMENT' : 'OTHER_IFRAME') :
            (outer ? 'TOP_DOCUMENT' : 'NONE'), outerTag: outer?.tagName || 'UNKNOWN', innerTag: 'UNKNOWN' };
          if (point.probeKey) {
            try {
              const doc = frame?.contentDocument;
              const key = point.probeKey;
              if (doc && point.phase === 'BEFORE') {
                const probe = { count: 0, tag: 'UNKNOWN', events: [] };
                const observe = (event) => {
                  probe.count++;
                  probe.tag = event.target?.tagName || 'UNKNOWN';
                  if (probe.events.length < 128) {
                    const deltaMode = event.deltaMode;
                    probe.events.push({
                      event, deltaMode, deltaY: event.deltaY,
                      hitPdfContainer: Boolean(event.target?.closest?.('.bzl-office-pdf'))
                    });
                  }
                };
                const dispose = () => {
                  doc.removeEventListener('wheel', observe, true);
                  clearTimeout(timer);
                  delete doc[key];
                };
                const timer = setTimeout(dispose, 30000);
                doc.addEventListener('wheel', observe, { capture: true, passive: true });
                doc[key] = { probe, dispose };
              } else if (doc?.[key]) {
                const { probe, dispose } = doc[key];
                hit.wheelEventCount = probe.count;
                // AFTER 在输入分发结束后读取，包含后续监听器对默认行为的取消。
                hit.wheelEvents = probe.events.map(({ event, ...sample }) => ({
                  ...sample, defaultPrevented: event.defaultPrevented
                }));
                if (probe.count) hit.wheelTargetTag = probe.tag;
                dispose();
              }
            } catch { /* 无法观测时省略计数，避免将未知误报为零。 */ }
          }
          if (iframe) {
            try {
              const box = outer.getBoundingClientRect();
              const inner = outer.contentDocument?.elementFromPoint(
                (point.x - box.left) * outer.offsetWidth / box.width - outer.clientLeft,
                (point.y - box.top) * outer.offsetHeight / box.height - outer.clientTop
              );
              hit.innerTag = inner?.tagName || 'UNKNOWN';
            } catch { /* 跨域 iframe 只能识别外层命中。 */ }
          }
        }
        return {
          hit,
          ok: Boolean(dialog && frame && isVisible(frame)),
          ready,
          viewport,
          innerDocAccessible,
          scrollbarX,
          captureRect,
          innerScrollerClass,
          innerScrollTop,
          innerScrollHeight,
          innerClientHeight,
          innerPageCount,
          innerContentReady,
          rect: rect ? {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
          } : null
        };
      })()`,
    });
    if (!response?.ok) {
      throw new Error(response?.error?.message || "读取附件 iframe 失败");
    }
    if (inputPoint) return response.result || {};
    lastState = response.result || {};
    return lastState;
  };

  const waitForFrame = async () => {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const state = await readFrameState();
      if (state.ready && state.rect?.width > 20 && state.rect?.height > 20) {
        return state;
      }
      await sleep(250);
    }
    const error = new Error("附件 iframe 未完成渲染");
    error.code = "ATTACHMENT_FRAME_NOT_READY";
    throw error;
  };

  const waitForStableFrameContent = async (initialState, checkActive = checkStopped, onSample) => {
    let state = initialState;
    let lastSignature = "";
    let stableReads = 0;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      checkActive();
      state = await readFrameState();
      if (state.ready && state.innerContentReady && state.captureRect) {
        onSample?.(state);
        const signature = JSON.stringify([
          state.captureRect,
          state.innerScrollTop,
          state.innerPageCount,
          state.innerScrollHeight,
          state.innerClientHeight,
        ]);
        stableReads = signature === lastSignature ? stableReads + 1 : 0;
        lastSignature = signature;
        if (stableReads >= 2) return state;
      } else {
        stableReads = 0;
        lastSignature = "";
      }
      await sleep(250);
    }
    if (!state?.captureRect) {
      throw attachmentError("ATTACHMENT_VIEWPORT_UNVERIFIED", "等待附件正文完整截图区域超时");
    }
    throw attachmentError("ATTACHMENT_LAYOUT_UNSTABLE", "附件 PDF 内容或截图区域未稳定");
  };

  const normalizeRect = (rect) => {
    const left = Math.max(0, Math.ceil(Number(rect?.x) || 0));
    const top = Math.max(0, Math.ceil(Number(rect?.y) || 0));
    return {
      x: left,
      y: top,
      width: Math.max(1, Math.floor(Number(rect?.width) || 0)),
      height: Math.max(1, Math.floor(Number(rect?.height) || 0)),
    };
  };

  const diagnosticRun = Date.now();
  const captureSlice = async (rect, phaseLabel, blankAttempt) => {
    checkStopped();
    const response = await automation.captureTab({
      tabId,
      rect,
      captureMode: BOSS_RESUME_CAPTURE_MODE,
      rawFrame: true,
    });
    if (!response?.ok || !response.data?.base64) {
      throw new Error(
        response?.error?.message || "ATTACHMENT_SCREENSHOT_EMPTY"
      );
    }
    const shot = await cropCapturedFrame(response.data, rect);
    if (!(await screenshotHasContent(shot.base64))) {
      const log = window.__IKUAIZHAO_NATIVE__?.runtimeLog;
      if (blankAttempt && log?.saveBlankAttachment) {
        void log.saveBlankAttachment({
          taskId: String(logContext.taskId || "0"), taskChannelId: String(logContext.taskChannelId || "0"),
          run: diagnosticRun, attempt: blankAttempt, base64: shot.base64
        }).catch(() => runtimeEvent("reply", "attachment.blank_image", "FAILED", logContext));
      }
      const error = new Error(`附件截图为空: ${phaseLabel}`);
      error.code = "ATTACHMENT_SCREENSHOT_BLANK";
      throw error;
    }
    return shot;
  };

  const captureStableSlice = async (rect, phaseLabel, checkActive, blankAttempt) => {
    checkStopped();
    await sleep(ATTACHMENT_SCREENSHOT_RENDER_SETTLE_MS);
    checkActive();
    let previous = await captureSlice(rect, phaseLabel, blankAttempt);
    for (
      let attempt = 0;
      attempt < ATTACHMENT_SCREENSHOT_STABLE_ATTEMPTS;
      attempt += 1
    ) {
      await sleep(ATTACHMENT_SCREENSHOT_STABLE_POLL_MS);
      checkActive();
      const current = await captureSlice(rect, phaseLabel, blankAttempt);
      if (await imagesAreVisuallyEqual(previous.base64, current.base64)) {
        return current;
      }
      previous = current;
    }
    throw attachmentError("ATTACHMENT_FRAME_UNSTABLE", "附件画面未稳定");
  };

  const dispatchWheel = async (x, y, deltaY) => {
    checkStopped();
    if (automation.mouseWheel) {
      try {
        const result = await automation.mouseWheel({
          tabId,
          x,
          y,
          deltaX: 0,
          // Electron 原生滚轮与附件页面 WheelEvent 的纵向符号相反。
          deltaY: -deltaY,
        });
        if (result?.ok) return;
      } catch {
        /* 旧客户端回退到 CDP */
      }
    }
    if (!automation.sendCdp) {
      throw new Error("当前客户端不支持附件滚动");
    }
    const result = await automation.sendCdp({
      tabId,
      method: "Input.dispatchMouseEvent",
      params: {
        type: "mouseWheel",
        x,
        y,
        deltaX: 0,
        deltaY,
        pointerType: "mouse",
      },
    });
    if (!result?.ok) {
      throw new Error(result?.error?.message || "附件滚动失败");
    }
  };

  // PDF 阅读器会按需挂载 .page。几何量始终和原基准比较，页数只和上次观测比较。
  let observedPageCount;
  let pageChangePending = false;
  const layout = (frame) => JSON.stringify([
    frame.captureRect,
    frame.innerClientHeight,
    frame.innerScrollerClass,
    frame.innerScrollHeight,
  ]);
  const layoutChanged = (before, after, phase) => {
    const changed = layout(before) !== layout(after);
    const previousCount = observedPageCount ?? before.innerPageCount;
    const pagesChanged = previousCount !== after.innerPageCount;
    if (!changed && !pagesChanged) return false;
    observedPageCount = after.innerPageCount;
    if (pagesChanged) pageChangePending = true;
    runtimeEvent("reply", "attachment.layout", phase, {
      ...logContext,
      changes: attachmentLayoutChanges({ ...before, innerPageCount: previousCount }, after),
    });
    return changed;
  };
  const waitForMovement = async (before) => {
    const deadline = Date.now() + ATTACHMENT_SCROLL_SETTLE_TIMEOUT_MS;
    let latest = before;
    let stableReads = 0;
    while (Date.now() < deadline) {
      await sleep(SCROLL_SETTLE_POLL_MS);
      const previous = latest;
      latest = await readFrameState();
      verifyState(latest);
      if (layoutChanged(before, latest, "SCROLL")) {
        throw attachmentError("ATTACHMENT_LAYOUT_CHANGED", "滚动期间附件布局发生变化");
      }
      if (latest.innerScrollTop !== before.innerScrollTop) {
        stableReads = latest.innerScrollTop === previous.innerScrollTop ? stableReads + 1 : 0;
        if (stableReads >= ATTACHMENT_SCROLL_SETTLE_STABLE_READS) break;
      }
    }
    return latest;
  };

  const logScrollPoint = async (step, phase, x, y, probeKey, requestedDeltaY) => {
    let fields = {};
    try {
      const sample = await readFrameState({ x, y, probeKey, phase });
      fields = { ...sample.hit };
      if (sample.innerScrollerClass) fields.lastScrollTop = Math.round(sample.innerScrollTop);
    } catch { /* 诊断读取失败仍保留操作阶段。 */ }
    if (requestedDeltaY !== undefined) fields.requestedDeltaY = requestedDeltaY;
    runtimeEvent("reply", step, phase, { ...logContext, ...fields });
  };

  const moveAttachment = async (state, target) => {
    if (target === state.innerScrollTop) return state;
    const rect = state.captureRect;
    const range = state.innerScrollHeight - state.innerClientHeight;
    const thumb = Math.min(rect.height, Math.max(32, rect.height * rect.height / state.innerScrollHeight));
    const thumbY = (offset) => Math.round(rect.y + thumb / 2 + (rect.height - thumb) * offset / range);
    const startY = thumbY(state.innerScrollTop);
    const endY = thumbY(target);
    if (automation.sendCdp && Number.isFinite(state.scrollbarX) && startY !== endY) {
      const before = state;
      await logScrollPoint("attachment.drag", "BEFORE", state.scrollbarX, startY);
      try {
        try {
          await dispatchScrollbarDrag(automation, tabId, checkStopped, {
            x: state.scrollbarX, startY, endY,
            fromScrollTop: state.innerScrollTop, toScrollTop: target,
            reason: target === 0 ? "attachment-top" : "attachment-slice",
          });
        } catch (error) {
          checkStopped();
          console.warn("[任务流程] [BOSS附件截图] 拖动失败，核对位置后回退滚轮", error.message);
        }
        state = await waitForMovement(before);
      } finally {
        await logScrollPoint("attachment.drag", "AFTER", before.scrollbarX, endY);
      }
      if (target === 0 ? state.innerScrollTop === 0 : state.innerScrollTop > before.innerScrollTop) {
        return state;
      }
    }
    // 长附件回顶时分段发送滚轮，按每次实际位移计算剩余距离。
    const deadline = Date.now() + INITIAL_RENDER_TIMEOUT_MS;
    do {
      const before = state;
      const remaining = target - state.innerScrollTop;
      const x = Math.round(rect.x + rect.width / 2);
      const y = Math.round(rect.y + rect.height / 2);
      const requestedDeltaY = Math.max(-10000, Math.min(10000, remaining));
      const probeKey = "ihire.attachment.wheel." + Math.random().toString(36).slice(2);
      await logScrollPoint("attachment.wheel", "BEFORE", x, y, probeKey, requestedDeltaY);
      try {
        checkStopped();
        await dispatchWheel(x, y, requestedDeltaY);
        state = await waitForMovement(before);
      } finally {
        await logScrollPoint("attachment.wheel", "AFTER", x, y, probeKey, requestedDeltaY);
      }
      if (target !== 0 || state.innerScrollTop >= before.innerScrollTop) break;
    } while (state.innerScrollTop > 0 && Date.now() < deadline);
    return state;
  };

  function attachmentError(code, message) {
    return Object.assign(new Error(message), { code });
  }

  const slices = [];
  const positions = [];
  let documentHeight;
  let lastState;
  let covered = 0;
  const diagnostics = (endReason) => ({
    revision: BOSS_ATTACHMENT_SCREENSHOT_REVISION,
    sliceCount: slices.length,
    scrollPositions: positions.slice(),
    lastScrollTop: lastState?.innerScrollTop,
    scrollHeight: lastState?.innerScrollHeight,
    clientHeight: lastState?.innerClientHeight,
    scroller: lastState?.innerScrollerClass,
    pageCount: lastState?.innerPageCount,
    coveredHeight: covered,
    endReason,
    ...(endReason === "FULL_DOCUMENT_COVERED" ? {} : {
      viewport: lastState?.viewport,
      frameReady: lastState?.ready,
      documentAccessible: lastState?.innerDocAccessible,
      contentReady: lastState?.innerContentReady,
      captureRect: lastState?.captureRect,
    }),
  });
  const verifyState = (state) => {
    lastState = state;
    if (
      !state.ready ||
      !state.innerDocAccessible ||
      !state.innerContentReady ||
      !state.captureRect ||
      state.innerClientHeight <= 0 ||
      state.innerScrollHeight < state.innerClientHeight
    ) {
      throw attachmentError(
        "ATTACHMENT_VIEWPORT_UNVERIFIED",
        "无法确认附件正文的完整滚动视口"
      );
    }
  };
  try {
    await waitForFrame();
    let state = await waitForStableFrameContent();
    verifyState(state);
    if (state.innerScrollTop !== 0) {
      await moveAttachment(state, 0);
      state = await waitForStableFrameContent();
      verifyState(state);
      if (state.innerScrollTop !== 0) {
        throw attachmentError("ATTACHMENT_TOP_UNVERIFIED", "附件未回到顶部");
      }
    }
    documentHeight = state.innerScrollHeight;
    const initialFrame = state;
    observedPageCount = initialFrame.innerPageCount;
    pageChangePending = false;
    const verifyLayout = (state) => {
      verifyState(state);
      if (layoutChanged(initialFrame, state, "BEFORE_CAPTURE")) {
        throw attachmentError(
          "ATTACHMENT_LAYOUT_CHANGED",
          "附件布局变化，无法确认已有分片的覆盖范围"
        );
      }
    };
    const captureCurrentSlice = async (state, checkActive = checkStopped, attempt = 1) => {
      verifyLayout(state);
      if (pageChangePending && attempt === 1) {
        state = await waitForStableFrameContent(state, checkActive, verifyLayout);
        checkActive();
      }
      if (!slices.length && state.innerScrollTop !== 0) throw attachmentError("ATTACHMENT_TOP_UNVERIFIED", "首片未覆盖顶部");
      const rect = normalizeRect(state.captureRect);
      const top = state.innerScrollTop;
      const end = Math.min(state.innerScrollHeight, top + rect.height);
      if (
        slices.length &&
        (top <= positions[positions.length - 1] || end <= covered)
      ) {
        throw attachmentError(
          "ATTACHMENT_SCROLL_NOT_ADVANCING",
          "附件滚动未覆盖新内容"
        );
      }
      if (slices.length && top >= covered) {
        throw attachmentError(
          "ATTACHMENT_SCROLL_COVERAGE_GAP",
          "附件相邻分片没有重叠"
        );
      }
      const shot = await captureStableSlice(
        rect,
        `附件分片 ${slices.length + 1}`,
        checkActive,
        isReplyAttachmentBottomCovered(state, end) ? attempt : 0
      );
      checkActive();
      const after = await readFrameState();
      verifyState(after);
      const changed = layoutChanged(initialFrame, after, "AFTER_CAPTURE");
      if (after.innerScrollTop !== top || changed) {
        throw attachmentError(
          "ATTACHMENT_CAPTURE_MOVED",
          "截取分片期间附件滚动位置或布局变化"
        );
      }
      // 截图时节点刚更新，旧帧可能仍然可见。沿用原位重截，不能直接接入长图。
      if (after.innerPageCount !== state.innerPageCount) {
        throw attachmentError("ATTACHMENT_PAGES_CHANGED", "截图期间附件页数变化，等待稳定后重截");
      }
      if (
        slices.length &&
        (await imagesAreVisuallyEqual(
          slices[slices.length - 1].base64,
          shot.base64
        ))
      ) {
        throw attachmentError(
          "ATTACHMENT_SCROLL_NOT_ADVANCING",
          "附件已滚动但分片画面未更新"
        );
      }
      if (
        pageChangePending && slices.length &&
        !(await attachmentOverlapMatches(slices[slices.length - 1], shot, top, rect.height, covered))
      ) {
        throw attachmentError("ATTACHMENT_OVERLAP_MISMATCH", "页数变化后附件相邻分片内容错位");
      }
      checkActive();
      return { rect, top, end, shot, after };
    };
    while (slices.length < MAX_ATTACHMENT_SCREENSHOTS) {
      let captured;
      try {
        captured = await captureCurrentSlice(state);
      } catch (firstError) {
        checkStopped();
        runtimeEvent("reply", "attachment.slice", "RETRY", { ...logContext, errorCode: firstError.code || "ATTACHMENT_CAPTURE_FAILED", coveredHeight: covered });
        let timer;
        let expired = false;
        try {
          captured = await Promise.race([
            (async () => {
              const checkRetry = () => {
                checkStopped();
                if (expired) throw attachmentError("ATTACHMENT_RETRY_TIMEOUT", "附件重截超时");
              };
              const settled = await waitForStableFrameContent(undefined, checkRetry, pageChangePending ? verifyLayout : undefined);
              checkRetry();
              return captureCurrentSlice(settled, checkRetry, 2);
            })(),
            new Promise((_, reject) => {
              timer = setTimeout(() => {
                expired = true;
                reject(attachmentError("ATTACHMENT_RETRY_TIMEOUT", "附件重截超时"));
              }, 10000);
            }),
          ]);
        } finally {
          clearTimeout(timer);
        }
      }
      const { rect, top, end, shot, after } = captured;
      pageChangePending = false;
      slices.push({
        base64: shot.base64,
        state: { rect, contentTop: top },
        from: covered,
        to: end,
      });
      positions.push(top);
      covered = end;
      runtimeEvent("reply", "attachment.slice", "CAPTURED", { ...logContext, sliceCount: slices.length, lastScrollTop: top, coveredHeight: covered, scrollHeight: state.innerScrollHeight });
      console.info("[任务流程] [BOSS附件截图] 分片已覆盖", {
        tabId,
        sliceCount: slices.length,
        scrollTop: top,
        covered,
        totalHeight: state.innerScrollHeight,
      });
      if (isReplyAttachmentBottomCovered(after, covered)) {
        const final = await waitForStableFrameContent(after);
        verifyState(final);
        if (layoutChanged(initialFrame, final, "BOTTOM") || final.innerScrollTop !== top ||
            !isReplyAttachmentBottomCovered(final, covered)) {
          throw attachmentError(
            "ATTACHMENT_BOTTOM_UNVERIFIED",
            "附件底部未稳定"
          );
        }
        if (pageChangePending) {
          // 底部复核发生在最后一片截取之后，补验同一位置的画面，不能只检查高度。
          const fresh = await captureStableSlice(rect, "附件末片复核", checkStopped, 0);
          const latest = await readFrameState();
          verifyState(latest);
          if (layoutChanged(initialFrame, latest, "BOTTOM") || latest.innerScrollTop !== top ||
              latest.innerPageCount !== final.innerPageCount || !(await imagesAreVisuallyEqual(shot.base64, fresh.base64))) {
            throw attachmentError("ATTACHMENT_BOTTOM_UNVERIFIED", "页数变化后附件末片画面未稳定");
          }
        }
        const result = await stitchResumeSlices(slices, covered);
        checkStopped();
        const trace = diagnostics("FULL_DOCUMENT_COVERED");
        console.info("[任务流程] [BOSS附件截图] 截图完成", {
          tabId,
          ...trace,
          height: result.height,
          elapsedMs: Date.now() - startedAt,
        });
        return {
          ...result,
          ...trace,
          complete: true,
          singleViewport: slices.length === 1,
          captureMode: "attachment-iframe-scroll-stitch",
        };
      }
      if (slices.length < MAX_ATTACHMENT_SCREENSHOTS) {
        const maxTop = after.innerScrollHeight - after.innerClientHeight;
        const step = Math.max(1, Math.floor((rect.height * ATTACHMENT_SCROLL_STEP_PERCENT) / 100));
        state = await moveAttachment(after, Math.min(maxTop, top + step));
      }
    }
    throw attachmentError(
      "ATTACHMENT_SCROLL_LIMIT_REACHED",
      "附件达到分片上限仍未覆盖全文"
    );
  } catch (error) {
    error.captureDiagnostics = diagnostics(error.code || error.message);
    console.warn("[任务流程] [BOSS附件截图] 截图中止", {
      tabId,
      ...error.captureDiagnostics,
    });
    checkStopped();
    if (slices.length && positions[0] === 0 && covered > 0 && covered <= documentHeight) {
      const result = await stitchResumeSlices(slices, covered);
      checkStopped();
      return { ...result, ...error.captureDiagnostics, scrollHeight: documentHeight,
        complete: false, partial: true, captureMode: "attachment-iframe-scroll-stitch" };
    }
    throw error;
  }
}
