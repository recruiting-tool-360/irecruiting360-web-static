export const BOSS_RECOMMEND_DETAIL_OPEN_TIMEOUT_MS = 25_000;
export const BOSS_RECOMMEND_DETAIL_CANVAS_READY_TIMEOUT_MS = 35_000;

const RETRYABLE_DETAIL_OPEN_ERROR_CODES = new Set([
  "DETAIL_OPEN_TIMEOUT",
  "DETAIL_CANVAS_TIMEOUT",
  "DETAIL_CLOSED_DURING_CANVAS_WAIT",
  "DETAIL_LOADING_TIMEOUT",
  "RESUME_CANVAS_NOT_FOUND",
  "ELEMENT_NOT_STABLE",
  "ELEMENT_CHANGED_BEFORE_RELEASE"
]);

function compactDetailError(error) {
  return [
    error?.code,
    error?.message,
    error?.hitTag,
    error?.hitClass,
    error?.hitText
  ]
    .filter(Boolean)
    .join(" ");
}

export function isBossRecommendDetailLoadingOcclusion(error) {
  const detail = compactDetailError(error);
  if (!/\bELEMENT_OCCLUDED\b/i.test(detail)) return false;
  return (
    /正在加载中/i.test(detail) ||
    /dialog-wrap/i.test(detail) ||
    /\bhit=iframe\b/i.test(detail)
  );
}

export function isBossRecommendDetailLoadingState(state) {
  if (!state?.found || state?.visible === false) return false;
  const detail = [state.className, state.text, state.foundIn]
    .filter(Boolean)
    .join(" ");
  return (
    /正在加载中/i.test(detail) ||
    /(^|\s)(loading|loading-mask|dialog-loading)(\s|$)/i.test(detail)
  );
}

export function resolveBossRecommendDetailPhase(state) {
  if (!state?.detailOpen) return "OPENING";
  if (!state?.resumeReady) return "CANVAS_WAITING";
  return "READY";
}

export function getBossRecommendDetailFailureCode(state) {
  if (!state?.detailOpen) return "DETAIL_OPEN_TIMEOUT";
  if (!state?.resumeReady) return "DETAIL_CANVAS_TIMEOUT";
  return "DETAIL_READY";
}

export function isBossRecommendDetailOpenRetryableError(error) {
  const code = String(error?.code || "").toUpperCase();
  if (RETRYABLE_DETAIL_OPEN_ERROR_CODES.has(code)) return true;
  if (isBossRecommendDetailLoadingOcclusion(error)) return true;
  const message = String(error?.message || error || "").toUpperCase();
  return [...RETRYABLE_DETAIL_OPEN_ERROR_CODES].some((item) =>
    message.includes(item)
  );
}
