// 页面测量值可能含 URL、DOM 信息及头像等内容。只选取滚动几何量和输入枚举。
export function scrollMetrics(state) {
  return {
    actualScrollTop: state?.scrollTop,
    scrollerIndex: state?.scrollerIndex,
    scrollerRange: state?.scrollerRange,
    scrollHeight: state?.scrollHeight,
    clientHeight: state?.clientHeight,
    totalHeight: state?.totalHeight
  };
}

export function scrollOutcome(delta, expectedDirection, minimumProgress) {
  if (!Number.isFinite(delta)) return "NO_MEASUREMENT";
  if (Math.abs(delta) < 1) return "NO_MOVEMENT";
  if (expectedDirection && Math.sign(delta) !== expectedDirection) return "WRONG_DIRECTION";
  return Math.abs(delta) < minimumProgress ? "INSUFFICIENT_PROGRESS" : "TARGET_MISSED";
}

export function scrollFailureFields(error) {
  const detail = error?.details;
  if (!detail) return {};
  const latest = detail.latest || detail.after || detail.state;
  const fields = {
    ...scrollMetrics(latest),
    waitedMs: detail.waitedMs,
    stableReads: detail.stableReads,
    layoutReady: detail.layoutReady,
    viewportReady: detail.viewportReady
  };
  if (error.code === "RESUME_CDP_SCROLL_FAILED") {
    const { requestedOffset, fromScrollTop, targetScrollTop, actualScrollTop, actualDelta, minimumProgress } = detail;
    return {
      ...fields, requestedOffset, fromScrollTop, targetScrollTop, actualScrollTop, actualDelta, minimumProgress,
      reason: scrollOutcome(actualDelta, Math.sign(targetScrollTop - fromScrollTop), minimumProgress)
    };
  }
  if (detail.phase === "range") return { ...fields, reason: "NO_SCROLL_RANGE" };
  if (detail.phase === "before") return { ...fields, reason: "SCROLLER_NOT_READY" };
  if (detail.before) {
    const fromScrollTop = detail.before.scrollTop;
    const actualDelta = detail.after?.scrollTop - fromScrollTop;
    const rootShift = detail.after?.rootBounds?.top - detail.before.rootBounds?.top;
    return {
      ...fields, fromScrollTop, inputMode: detail.inputMode,
      targetScrollTop: detail.targetScrollTop,
      restoredScrollTop: detail.restored?.scrollTop,
      actualDelta, rootShift,
      reason: detail.phase === "scroll-operation" ? "SCROLL_OPERATION_FAILED"
        : detail.inputMode === "blocked-by-iframe" ? "IFRAME_BLOCKED"
        : !Number.isFinite(actualDelta) ? "NO_MEASUREMENT"
        : Math.abs(actualDelta) < 1 ? "NO_MOVEMENT"
        : !detail.after?.ok ? "NOT_VISIBLE" : "VISUAL_MISMATCH"
    };
  }
  return fields;
}
