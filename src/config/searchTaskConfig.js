/** 单个评分批次最多处理的候选人数。实际批大小还会受用户 targetCount 限制。 */
export const SCORE_BATCH_SIZE = 5;

/** 推荐牛人未显式设置目标数量时的默认期望合格简历数。 */
export const DEFAULT_RECOMMEND_RESUME_COUNT = 10;

/** 用户目标小于批次上限时按用户目标执行，否则使用批次上限。 */
export function resolveScoreBatchSize(targetCount) {
  const target = Math.max(0, Math.trunc(Number(targetCount) || 0));
  return target > 0 ? Math.min(target, SCORE_BATCH_SIZE) : SCORE_BATCH_SIZE;
}

/**
 * AI 搜索批大小：仅筛选按期望简历数，筛选并打招呼按当前剩余沟通额度。
 * 未知模式按筛选并打招呼失败关闭。
 */
export function resolveAiRecruitScoreBatchSize({
  filterMode,
  expectedResumeCount,
  effectiveRemainingCount
} = {}) {
  const mode =
    filterMode == null ? "" : String(filterMode).trim().toUpperCase();
  if (mode === "FILTER_ONLY") {
    return resolveScoreBatchSize(expectedResumeCount);
  }
  const remaining = Math.max(
    0,
    Math.trunc(Number(effectiveRemainingCount) || 0)
  );
  return remaining > 0 ? Math.min(remaining, SCORE_BATCH_SIZE) : 0;
}
