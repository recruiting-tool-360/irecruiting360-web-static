export const RECRUIT_AUTH_FAILURE_CODE = "RECRUIT_ACCESS_TOKEN_EXPIRED";

function text(value) {
  return value == null ? "" : String(value).trim();
}

function finiteGeneration(value) {
  if (value === "" || value === null || value === undefined) return null;
  const generation = Number(value);
  return Number.isInteger(generation) && generation >= 0 ? generation : null;
}

export function normalizeRecruitAuthFailureEvent(event = {}) {
  const tokenGeneration = finiteGeneration(event?.tokenGeneration);
  if (tokenGeneration === null) return null;
  return {
    code: RECRUIT_AUTH_FAILURE_CODE,
    tokenGeneration,
    httpStatus: Number(event?.httpStatus) || null,
    gatewayCode: event?.code ?? null,
    message: text(event?.message) || "招聘授权已失效，请重新登录",
    sourcePath: text(event?.sourcePath),
    occurredAt: Number(event?.occurredAt) || Date.now()
  };
}

export function isRecruitAuthFailureEventCurrent(event, tokenStatus) {
  const normalized = normalizeRecruitAuthFailureEvent(event);
  if (!normalized) return false;
  const currentGeneration = finiteGeneration(tokenStatus?.tokenGeneration);
  // 状态接口异常时宁可立即停机，也不能让任务继续使用已知失效的授权。
  if (currentGeneration === null) return true;
  return normalized.tokenGeneration === currentGeneration;
}

export function createRecruitAuthFailureGuard(maxHandled = 100) {
  const handledGenerations = new Set();
  const limit = Math.max(1, Number(maxHandled) || 100);

  return {
    accept(event) {
      const normalized = normalizeRecruitAuthFailureEvent(event);
      if (!normalized || handledGenerations.has(normalized.tokenGeneration)) {
        return null;
      }
      handledGenerations.add(normalized.tokenGeneration);
      while (handledGenerations.size > limit) {
        handledGenerations.delete(handledGenerations.values().next().value);
      }
      return normalized;
    }
  };
}

export default {
  RECRUIT_AUTH_FAILURE_CODE,
  createRecruitAuthFailureGuard,
  isRecruitAuthFailureEventCurrent,
  normalizeRecruitAuthFailureEvent
};
