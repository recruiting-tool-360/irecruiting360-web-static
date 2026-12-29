import { buildAiRecruitSearchExecutionContext } from "./aiRecruitTaskContext.js";

const FILTER_MODE = Object.freeze({
  FILTER_ONLY: "FILTER_ONLY",
  FILTER_AND_GREET: "FILTER_AND_GREET"
});

const ACTION_STATUS = Object.freeze({
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED"
});

const COLLECTION_STATUS = Object.freeze({
  COLLECTED: "COLLECTED",
  ALREADY_COLLECTED: "ALREADY_COLLECTED",
  FAILED: "FAILED",
  NOT_ATTEMPTED: "NOT_ATTEMPTED"
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function normalizeCandidateId(value) {
  return text(value).replace(/~+$/, "");
}

export function candidateIdentityIds(candidate = {}) {
  const card = candidate?.geekCard || {};
  const values = [
    candidate?.encryptGeekId,
    candidate?.geekId,
    candidate?.uniqSign,
    candidate?.outId,
    candidate?.candidateRef,
    card?.encryptGeekId,
    card?.geekId
  ];
  const ids = new Set();
  for (const value of values) {
    const normalized = normalizeCandidateId(value);
    if (!normalized) continue;
    ids.add(normalized);
    if (normalized.startsWith("rec_")) {
      ids.add(normalized.slice(4));
    } else {
      ids.add(`rec_${normalized}`);
    }
  }
  return ids;
}

export function normalizeAiRecruitFilterMode(value) {
  return text(value).toUpperCase() === FILTER_MODE.FILTER_AND_GREET
    ? FILTER_MODE.FILTER_AND_GREET
    : FILTER_MODE.FILTER_ONLY;
}

export function normalizeAiRecruitActionStatus(value) {
  const status = text(value).toUpperCase();
  return ACTION_STATUS[status] || ACTION_STATUS.SKIPPED;
}

export function buildSearchGreetingIdempotencyKey({ taskId, taskChannelId, candidateRef }) {
  return [
    "SEARCH",
    text(taskId),
    text(taskChannelId),
    text(candidateRef),
    "GREETING"
  ].join(":");
}

export function buildSearchGreetingActionPayload({
  task = {},
  channel = {},
  candidate = {},
  status,
  error = null,
  occurredAt = new Date().toISOString()
}) {
  const context = buildAiRecruitSearchExecutionContext(task, channel);
  const candidateRef = text(
    candidate.candidateRef ||
      candidate.uniqSign ||
      candidate.encryptGeekId ||
      candidate.geekId
  );
  const normalizedStatus = normalizeAiRecruitActionStatus(status);
  return {
    taskType: "SEARCH",
    taskKind: context.taskKind,
    taskId: text(task.taskId),
    taskChannelId: text(channel.taskChannelId),
    channelCode: text(channel.channelSubType || "BOSS").toUpperCase(),
    channelAccountId: context.channelAccountId,
    externalCompanyId: context.externalCompanyId,
    externalJobId: context.externalJobId,
    channelJobSnapshotId: context.channelJobSnapshotId,
    clientSessionId: context.clientSessionId,
    sessionEpoch: context.sessionEpoch,
    taskLeaseEpoch: context.taskLeaseEpoch,
    executionAttemptId: context.executionAttemptId,
    candidateRef,
    actionType: "GREETING",
    status: normalizedStatus,
    idempotencyKey: buildSearchGreetingIdempotencyKey({
      taskId: task.taskId,
      taskChannelId: channel.taskChannelId,
      candidateRef
    }),
    occurredAt,
    errorCode: text(error?.code || error?.errorCode),
    errorMessage: text(error?.message || error?.errorMessage)
  };
}

/** 任务启动前的沟通额度预检查不绑定具体候选人结果行。 */
export function buildSearchGreetingQuotaPrecheckPayload({
  task = {},
  channel = {},
  occurredAt = new Date().toISOString()
}) {
  const context = buildAiRecruitSearchExecutionContext(task, channel);
  return {
    taskType: "SEARCH",
    taskId: text(task.taskId),
    taskChannelId: text(channel.taskChannelId),
    clientSessionId: context.clientSessionId,
    sessionEpoch: context.sessionEpoch,
    taskLeaseEpoch: context.taskLeaseEpoch,
    actionType: "GREETING",
    occurredAt
  };
}

export function shouldGreetSearchCandidate({ filterMode, collected, status } = {}) {
  return (
    normalizeAiRecruitFilterMode(filterMode) === FILTER_MODE.FILTER_AND_GREET &&
    collected === true &&
    normalizeAiRecruitActionStatus(status || ACTION_STATUS.SUCCESS) ===
      ACTION_STATUS.SUCCESS
  );
}

export function resolveSearchGreetingCollectionState(candidate, collectResult = {}) {
  const candidateIds = candidateIdentityIds(candidate);
  const matches = (value) => candidateIds.has(normalizeCandidateId(value));
  if ((collectResult?.collectedGeekIds || []).some(matches)) {
    return {
      status: COLLECTION_STATUS.COLLECTED,
      collected: true,
      error: null
    };
  }
  if ((collectResult?.alreadyCollectedGeekIds || []).some(matches)) {
    return {
      status: COLLECTION_STATUS.ALREADY_COLLECTED,
      collected: true,
      error: null
    };
  }
  const error = (collectResult?.errors || []).find((item) => {
    if (matches(item?.geekId)) return true;
    return Array.isArray(item?.geekIds) && item.geekIds.some(matches);
  });
  if (error) {
    return {
      status: COLLECTION_STATUS.FAILED,
      collected: false,
      error
    };
  }
  return {
    status: COLLECTION_STATUS.NOT_ATTEMPTED,
    collected: false,
    error: null
  };
}

export { ACTION_STATUS, COLLECTION_STATUS, FILTER_MODE };

export default {
  ACTION_STATUS,
  COLLECTION_STATUS,
  FILTER_MODE,
  buildSearchGreetingActionPayload,
  buildSearchGreetingIdempotencyKey,
  buildSearchGreetingQuotaPrecheckPayload,
  normalizeAiRecruitActionStatus,
  normalizeAiRecruitFilterMode,
  resolveSearchGreetingCollectionState,
  shouldGreetSearchCandidate
};
