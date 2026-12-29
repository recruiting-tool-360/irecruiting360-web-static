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

// 同一轮可依次尝试多种输入。位移均相对本轮初始采样，不能把不同容器的位移相加。
export function replyScrollMetrics(before, after, progress) {
  const changes = progress?.changedTargets || [];
  const changed = changes[0];
  const fields = { changedCount: changes.length, scrolled: progress?.scrolled === true };
  if (changed) {
    return {
      ...fields, fromScrollTop: changed.from, actualScrollTop: changed.to,
      actualDelta: changed.delta,
      ...(!fields.scrolled && { reason: "WRONG_DIRECTION" })
    };
  }
  const measured = before?.targets?.some(item =>
    after?.targets?.some(next => next.key === item.key)
  );
  return measured
    ? { ...fields, actualDelta: 0, reason: "NO_MOVEMENT" }
    : { ...fields, reason: "NO_MEASUREMENT" };
}
