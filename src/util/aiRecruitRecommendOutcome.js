const COMPLETED_OUTCOME_STOP_REASONS = new Map([
  ["AI_COMMUNICATION_LIMIT_REACHED", "AI_COMMUNICATION_LIMIT_REACHED"],
  ["BOSS_ENTITLEMENT_REQUIRED", "RIGHTS_EXHAUSTED"]
]);

const STOPPED_OUTCOME_CODES = new Set([
  "OUTSIDE_EXECUTION_WINDOW",
  "USER_STOPPED"
]);

const INTERRUPTED_OUTCOME_CODES = new Set([
  "BOSS_CHANNEL_LOGGED_OUT",
  "CLIENT_SESSION_CLOSED",
  "LOGIN_EXPIRED",
  "TASK_LEASE_LOST"
]);

function text(value) {
  return value == null ? "" : String(value).trim();
}

export function buildAiRecruitRecommendFinishPayload({
  outcome = null,
  runFailed = false,
  runError = null
} = {}) {
  const code = text(outcome?.code || runError?.code).toUpperCase();
  const message = text(outcome?.message || runError?.message);

  if (code === "RESUME_COLLECTION_PARTIAL" && !runFailed) {
    return { status: "COMPLETED", errorCode: code, errorMessage: message };
  }
  if (COMPLETED_OUTCOME_STOP_REASONS.has(code)) {
    return {
      status: outcome?.phase === "QUOTA_PRECHECK" ? "STOPPED" : "COMPLETED",
      errorCode: COMPLETED_OUTCOME_STOP_REASONS.get(code),
      errorMessage: message || (code === "BOSS_ENTITLEMENT_REQUIRED"
        ? "BOSS 沟通权益不足"
        : "当前职位的 AI 沟通上限已用尽")
    };
  }
  if (STOPPED_OUTCOME_CODES.has(code)) {
    return {
      status: "STOPPED",
      errorCode: code,
      errorMessage: message || "AI 寻聘任务已停止"
    };
  }
  if (INTERRUPTED_OUTCOME_CODES.has(code)) {
    return {
      status: "FAILED",
      errorCode: "INTERRUPTED",
      errorMessage: message || "BOSS 登录态或客户端会话中断"
    };
  }
  if (outcome || runFailed) {
    return {
      status: "FAILED",
      errorCode: code || "UNKNOWN",
      errorMessage: message || "聚合搜索失败"
    };
  }
  return { status: "COMPLETED" };
}

export function resolveAiRecruitRecommendTaskStatus(payload = {}) {
  const status = text(payload.status).toUpperCase();
  return ["COMPLETED", "FAILED", "STOPPED"].includes(status)
    ? status
    : "COMPLETED";
}

export default {
  buildAiRecruitRecommendFinishPayload,
  resolveAiRecruitRecommendTaskStatus
};
