export const AI_RECRUIT_DAY_PLAN_EVENT = Object.freeze({
  SNAPSHOT: "DAY_PLAN_SNAPSHOT",
  CHANGED: "DAY_PLAN_CHANGED",
  UNAVAILABLE: "DAY_PLAN_UNAVAILABLE"
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function eventType(payload) {
  return text(payload?.commandType).toUpperCase();
}

function planVersion(plan) {
  const value = Number(plan?.planVersion);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** 按 planVersion 应用日计划快照和增量，返回是否替换当前计划。 */
export function applyAiRecruitDayPlanEvent(currentPlan, payload = {}) {
  const type = eventType(payload);
  if (type === AI_RECRUIT_DAY_PLAN_EVENT.UNAVAILABLE) {
    return { applied: true, plan: null, reason: "UNAVAILABLE" };
  }
  if (
    type !== AI_RECRUIT_DAY_PLAN_EVENT.SNAPSHOT &&
    type !== AI_RECRUIT_DAY_PLAN_EVENT.CHANGED
  ) {
    return { applied: false, plan: currentPlan || null, reason: "IGNORED_EVENT" };
  }

  const incomingVersion = planVersion(payload);
  if (!incomingVersion) {
    return { applied: false, plan: currentPlan || null, reason: "INVALID_VERSION" };
  }
  if (currentPlan && text(currentPlan.dayPlanId) !== text(payload.dayPlanId)) {
    return { applied: true, plan: { ...payload }, reason: "PLAN_REPLACED" };
  }

  const currentVersion = planVersion(currentPlan);
  const canApply =
    type === AI_RECRUIT_DAY_PLAN_EVENT.SNAPSHOT
      ? !currentPlan || incomingVersion >= currentVersion
      : incomingVersion > currentVersion;
  if (!canApply) {
    return { applied: false, plan: currentPlan || null, reason: "STALE_VERSION" };
  }
  return { applied: true, plan: { ...payload }, reason: "APPLIED" };
}

export default { applyAiRecruitDayPlanEvent };
