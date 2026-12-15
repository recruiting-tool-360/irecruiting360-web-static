import {
  resolveSearchGreetingCollectionState,
  shouldGreetSearchCandidate
} from "./aiRecruitCandidateAction.js";

const INTERRUPTING_GREETING_ERROR_CODES = new Set([
  "BOSS_CHANNEL_LOGGED_OUT",
  "BOSS_ENTITLEMENT_REQUIRED",
  "CLIENT_SESSION_CLOSED",
  "LOGIN_EXPIRED",
  "NOT_LOGGED_IN",
  "AUTH_EXPIRED",
  "RECRUIT_AUTH_EXPIRED",
  "TASK_LEASE_LOST",
  "TASK_STOPPED"
]);

/**
 * 串行执行评分通过候选人的自动打招呼。
 *
 * 页面负责提供渠道动作、结果回传和额度扣减；本模块只维护失败隔离与停止条件，
 * 避免收藏失败或单个候选人打招呼失败阻断同批其他候选人。
 */
export async function runAiRecruitSearchGreetingLoop({
  candidates = [],
  collectResult = {},
  executionContext = {},
  checkGreetingQuota,
  greetCandidate,
  reportResult,
  evaluateGuard = () => ({ canContinue: true, code: null, message: "" }),
  onGreetingQuotaAllowed = () => {},
  onGreetingQuotaSkipped = () => {},
  onGreetingQuotaBlocked = () => {},
  onGreetingQuotaCheckFailure = () => {},
  onGreetingSuccess = () => ({}),
  onGreetingFailure = () => {},
  onReportFailure = () => {},
  isUserStopped = () => false
} = {}) {
  const result = {
    skipped: false,
    attempted: 0,
    succeeded: 0,
    failed: 0,
    collectionFailed: 0,
    alreadyCommunicated: 0,
    quotaBlocked: 0,
    quotaCheckFailed: 0,
    reportFailed: 0,
    stopped: false,
    stopReason: null
  };

  if (
    !shouldGreetSearchCandidate({
      filterMode: executionContext.filterMode,
      collected: true,
      status: "SUCCESS"
    })
  ) {
    result.skipped = true;
    return result;
  }
  if (
    typeof checkGreetingQuota !== "function" ||
    typeof greetCandidate !== "function" ||
    typeof reportResult !== "function"
  ) {
    throw new Error(
      "checkGreetingQuota, greetCandidate and reportResult are required"
    );
  }

  for (const candidate of candidates) {
    if (isUserStopped()) {
      result.stopped = true;
      result.stopReason = {
        code: "USER_STOPPED",
        message: "任务已由用户停止"
      };
      break;
    }

    const collection = resolveSearchGreetingCollectionState(
      candidate,
      collectResult
    );
    if (!collection.collected) {
      result.collectionFailed += 1;
      const error = collection.error || {
        code: "GREETING_COLLECTION_NOT_COMPLETED",
        message: "候选人收藏未完成，未执行打招呼"
      };
      const report = await reportResult({
        candidate,
        status: "FAILED",
        error: {
          code:
            error.code ||
            error.errorCode ||
            "GREETING_COLLECTION_NOT_COMPLETED",
          message:
            error.message ||
            (typeof error === "string" ? error : "候选人收藏未完成")
        }
      });
      if (!report?.ok) {
        result.reportFailed += 1;
        onReportFailure({ candidate, status: "FAILED", report });
      }
      const failureCode = String(error.code || "").toUpperCase();
      if (INTERRUPTING_GREETING_ERROR_CODES.has(failureCode)) {
        result.stopped = true;
        result.stopReason = {
          code: failureCode,
          message: error.message || "BOSS 当前不可继续执行自动打招呼"
        };
        break;
      }
      continue;
    }

    let quota;
    try {
      quota = await checkGreetingQuota(candidate);
    } catch (error) {
      result.quotaCheckFailed += 1;
      result.stopped = true;
      result.stopReason = {
        code: "GREETING_QUOTA_CHECK_FAILED",
        message: error?.message || "服务端额度校验失败，已停止自动打招呼"
      };
      onGreetingQuotaCheckFailure({ candidate, error });
      break;
    }
    if (quota?.allowed !== true) {
      const reasonCode = quota?.reasonCode || "GREETING_QUOTA_REJECTED";
      const reason = {
        code: reasonCode,
        message: quota?.reasonMessage || "服务端未允许当前候选人打招呼",
        quota
      };
      if (reasonCode === "ALREADY_COMMUNICATED") {
        result.alreadyCommunicated += 1;
        onGreetingQuotaSkipped({ candidate, reason });
        continue;
      }
      result.quotaBlocked += 1;
      result.stopped = true;
      result.stopReason = reason;
      onGreetingQuotaBlocked({ candidate, reason });
      break;
    }
    onGreetingQuotaAllowed({ candidate, quota });

    const guard = evaluateGuard();
    if (!guard?.canContinue) {
      result.stopped = true;
      result.stopReason = guard;
      break;
    }

    result.attempted += 1;
    let greeting;
    try {
      greeting = await greetCandidate(candidate);
    } catch (error) {
      greeting = {
        ok: false,
        code: error?.code || "GREETING_FAILED",
        message: error?.message || String(error)
      };
    }

    if (!greeting?.ok) {
      result.failed += 1;
      const error = {
        code: greeting?.code || "GREETING_FAILED",
        message: greeting?.message || "BOSS 自动打招呼失败"
      };
      onGreetingFailure({ candidate, error });
      const report = await reportResult({
        candidate,
        status: "FAILED",
        error
      });
      if (!report?.ok) {
        result.reportFailed += 1;
        onReportFailure({ candidate, status: "FAILED", report });
      }
      if (INTERRUPTING_GREETING_ERROR_CODES.has(error.code)) {
        result.stopped = true;
        result.stopReason = {
          code: error.code,
          message: error.message
        };
        break;
      }
      continue;
    }

    result.succeeded += 1;
    const usage = (await onGreetingSuccess({ candidate, greeting })) || {};
    const report = await reportResult({
      candidate,
      status: "SUCCESS",
      error: null,
      usage
    });
    if (!report?.ok) {
      result.reportFailed += 1;
      result.stopped = true;
      result.stopReason = {
        code: "GREETING_RESULT_REPORT_FAILED",
        message: "BOSS 已打招呼，但结果回传失败，当前职位任务已停止"
      };
      onReportFailure({ candidate, status: "SUCCESS", report });
      break;
    }

    if (Number(usage.remaining) <= 0) {
      const limitGuard = evaluateGuard();
      result.stopped = true;
      result.stopReason =
        limitGuard?.canContinue === false
          ? limitGuard
          : {
              code: "AI_COMMUNICATION_LIMIT_REACHED",
              message: "当前职位的 AI 沟通上限已用尽"
            };
      break;
    }
  }

  return result;
}

export default { runAiRecruitSearchGreetingLoop };
