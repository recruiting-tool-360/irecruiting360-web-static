function normalizeConditionId(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text || text === "0") return null;
  return value;
}

/**
 * Resolve the compatibility condition used by /results.
 * AI tasks may omit it and let the backend fall back to conversation history.
 */
export function resolveTaskResultSearchCondition({
  channelSearchConditionId,
  requestSearchConditionId,
  allowServerFallback = false
} = {}) {
  const channelConditionId = normalizeConditionId(channelSearchConditionId);
  if (channelConditionId !== null) {
    return {
      searchConditionId: channelConditionId,
      source: "CHANNEL"
    };
  }

  const requestConditionId = normalizeConditionId(requestSearchConditionId);
  if (requestConditionId !== null) {
    return {
      searchConditionId: requestConditionId,
      source: "REQUEST"
    };
  }

  return {
    searchConditionId: null,
    source: allowServerFallback ? "SERVER_CONVERSATION" : "MISSING"
  };
}
