export const AI_RECRUIT_PREFILTER_BATCH_EVENT =
  "AI_RECRUIT_PREFILTER_BATCH_COMPLETED";

export const AI_RECRUIT_PREFILTER_BATCH_TIMEOUT_MS = 5 * 60 * 1000;

export const AI_RECRUIT_PREFILTER_SUBMIT_FAILURE_GRACE_MS = 30 * 1000;

export const AI_RECRUIT_PREFILTER_BATCH_STORAGE_PREFIX =
  "aiRecruit.prefilter.lastBatchNo";

export const PREFILTER_STATUS = Object.freeze({
  PASS: "PASS",
  REJECTED: "REJECTED",
  UNKNOWN: "UNKNOWN"
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

export function buildAiRecruitPrefilterBatchStorageKey(taskChannelId) {
  const normalizedTaskChannelId = text(taskChannelId);
  return normalizedTaskChannelId
    ? `${AI_RECRUIT_PREFILTER_BATCH_STORAGE_PREFIX}:${normalizedTaskChannelId}`
    : "";
}

export function readAiRecruitPrefilterBatchNo(storage, taskChannelId) {
  const key = buildAiRecruitPrefilterBatchStorageKey(taskChannelId);
  if (!key || !storage || typeof storage.getItem !== "function") return 0;
  try {
    return positiveInteger(storage.getItem(key));
  } catch (_error) {
    return 0;
  }
}

export function writeAiRecruitPrefilterBatchNo(storage, taskChannelId, batchNo) {
  const key = buildAiRecruitPrefilterBatchStorageKey(taskChannelId);
  const normalizedBatchNo = positiveInteger(batchNo);
  if (!key || !normalizedBatchNo || !storage || typeof storage.setItem !== "function") {
    return normalizedBatchNo;
  }
  try {
    storage.setItem(key, String(normalizedBatchNo));
  } catch (_error) {
    // localStorage 不可用时仍由页面运行期 Map 兜底。
  }
  return normalizedBatchNo;
}

export function allocateAiRecruitPrefilterBatchNo({
  storage,
  taskChannelId,
  persistedBatchNo = 0,
  runtimeBatchNo = 0
} = {}) {
  const current = Math.max(
    readAiRecruitPrefilterBatchNo(storage, taskChannelId),
    positiveInteger(persistedBatchNo),
    positiveInteger(runtimeBatchNo)
  );
  const next = current + 1;
  writeAiRecruitPrefilterBatchNo(storage, taskChannelId, next);
  return next;
}

export function listAiRecruitPrefilterCandidateUniqSigns(candidates = []) {
  const normalizedCandidates = Array.isArray(candidates) ? candidates : [];
  return [
    ...new Set(
      normalizedCandidates
        .map((candidate) => text(candidate?.uniqSign))
        .filter(Boolean)
    )
  ];
}

export function doesAiRecruitPrefilterBatchMatchCandidates(event, candidates = []) {
  const expectedUniqSigns = new Set(
    listAiRecruitPrefilterCandidateUniqSigns(candidates)
  );
  if (expectedUniqSigns.size === 0) return true;

  const eventResults = Array.isArray(event?.results) ? event.results : [];
  if (eventResults.length === 0) return false;
  return eventResults.some((item) =>
    expectedUniqSigns.has(text(item?.uniqSign))
  );
}

export function isAiRecruitPrefilterBatchNoRetryableError(error) {
  const code = text(error?.code).toUpperCase();
  if (code === "PREFILTER_BATCH_CONFLICT" || code === "STALE_PREFILTER_BATCH") {
    return true;
  }
  const message = text(error?.message);
  return (
    message.includes("PREFILTER_BATCH_CONFLICT") ||
    message.includes("STALE_PREFILTER_BATCH")
  );
}

export function normalizeAiRecruitPrefilterStatus(value) {
  const status = text(value).toUpperCase();
  return PREFILTER_STATUS[status] || PREFILTER_STATUS.UNKNOWN;
}

export function shouldEnterAiRecruitScoring(status) {
  const normalized = normalizeAiRecruitPrefilterStatus(status);
  return normalized === PREFILTER_STATUS.PASS || normalized === PREFILTER_STATUS.UNKNOWN;
}

export function normalizeAiRecruitPrefilterBatchMessage(
  message,
  { taskId, taskChannelId, prefilterBatchNo, candidates = [] } = {}
) {
  if (!message || typeof message !== "object") return null;
  if (message.scenario !== AI_RECRUIT_PREFILTER_BATCH_EVENT) return null;
  const rawData = message.data;
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) return null;
  const data =
    rawData.data && typeof rawData.data === "object" && !Array.isArray(rawData.data)
      ? { ...rawData, ...rawData.data }
      : rawData;

  const expectedTaskId = text(taskId);
  const actualTaskId = text(data.taskId);
  if (!expectedTaskId || !actualTaskId || actualTaskId !== expectedTaskId) return null;

  const expectedTaskChannelId = text(taskChannelId);
  const actualTaskChannelId = text(data.taskChannelId);
  if (
    !expectedTaskChannelId ||
    !actualTaskChannelId ||
    actualTaskChannelId !== expectedTaskChannelId
  ) {
    return null;
  }

  const expectedBatchNo = Number(prefilterBatchNo);
  const actualBatchNo = Number(data.prefilterBatchNo ?? data.batchNo);
  if (
    !Number.isFinite(expectedBatchNo) ||
    expectedBatchNo <= 0 ||
    !Number.isFinite(actualBatchNo) ||
    actualBatchNo !== expectedBatchNo
  ) {
    return null;
  }
  const batchStatus = text(data.status).toUpperCase();
  if (batchStatus && batchStatus !== "COMPLETED") return null;
  if (!doesAiRecruitPrefilterBatchMatchCandidates(data, candidates)) {
    return null;
  }
  return data;
}

export function buildAiRecruitPrefilterBatchOutcome({
  candidates = [],
  event = null,
  received = false,
  timedOut = false,
  cancelled = false,
  error = null,
  prefilterBatchNo = null
} = {}) {
  const inputs = Array.isArray(candidates) ? candidates : [];
  const eventResults = Array.isArray(event?.results) ? event.results : [];
  const resultByUniqSign = new Map();
  for (const item of eventResults) {
    const uniqSign = text(item?.uniqSign);
    if (!uniqSign || resultByUniqSign.has(uniqSign)) continue;
    const status = normalizeAiRecruitPrefilterStatus(
      item?.prefilterStatus || item?.status || item?.result
    );
    resultByUniqSign.set(uniqSign, {
      ...item,
      uniqSign,
      status,
      eligible: shouldEnterAiRecruitScoring(status)
    });
  }

  const results = inputs.map((item) => {
    const uniqSign = text(item?.uniqSign);
    const eventResult = resultByUniqSign.get(uniqSign);
    const status = eventResult?.status || PREFILTER_STATUS.UNKNOWN;
    return {
      uniqSign,
      localCandidate: item?.localCandidate ?? item?.candidate ?? null,
      status,
      eligible: shouldEnterAiRecruitScoring(status),
      hardRulePass: eventResult?.hardRulePass ?? null,
      vetoHit: eventResult?.vetoHit ?? null,
      reasonCode:
        eventResult?.reasonCode || (eventResult ? null : "PREFILTER_RESULT_MISSING"),
      reasonMessage:
        eventResult?.reasonMessage ||
        (eventResult ? null : "批次完成事件未返回该候选人的预筛结果"),
      response: eventResult || null
    };
  });

  return {
    received: received === true,
    timedOut: timedOut === true,
    cancelled: cancelled === true,
    error,
    prefilterBatchNo: Number(prefilterBatchNo) || null,
    results,
    accepted: results.filter((item) => item.eligible),
    rejected: results.filter((item) => item.status === PREFILTER_STATUS.REJECTED),
    unknown: results.filter((item) => item.status === PREFILTER_STATUS.UNKNOWN),
    raw: event
  };
}

export function waitForAiRecruitPrefilterBatchEvent({
  taskId,
  taskChannelId,
  prefilterBatchNo,
  candidates = [],
  timeoutMs = AI_RECRUIT_PREFILTER_BATCH_TIMEOUT_MS,
  signal,
  subscribe,
  unsubscribe
} = {}) {
  if (typeof subscribe !== "function" || typeof unsubscribe !== "function") {
    throw new TypeError("prefilter batch subscribe/unsubscribe callbacks are required");
  }

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        unsubscribe(onMessage);
      } catch (_error) {
        // SSE 客户端可能已经断开。
      }
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const onAbort = () => finish({ received: false, cancelled: true });
    const onMessage = (message) => {
      const event = normalizeAiRecruitPrefilterBatchMessage(message, {
        taskId,
        taskChannelId,
        prefilterBatchNo,
        candidates
      });
      if (!event) return;
      finish({ received: true, event });
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    subscribe(onMessage);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    timer = setTimeout(() => {
      finish({ received: false, timedOut: true });
    }, Math.max(1, Number(timeoutMs) || 0));
  });
}

async function defaultWaitForBatch(options) {
  const { default: sseClient } = await import("src/api/sse");
  return waitForAiRecruitPrefilterBatchEvent({
    ...options,
    subscribe: (listener) => sseClient.on("message", listener),
    unsubscribe: (listener) => sseClient.off("message", listener)
  });
}

function waitForCompletionOrSubmitFailureGrace({
  waitPromise,
  waitAbortController,
  graceMs
}) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    waitPromise.then(finish, (error) =>
      finish({ received: false, cancelled: true, error })
    );

    timer = setTimeout(() => {
      waitAbortController.abort();
      finish({ received: false, cancelled: true, submitGraceExpired: true });
    }, Math.max(1, Number(graceMs) || 0));
  });
}

export async function runAiRecruitPrefilterBatch({
  taskId,
  taskChannelId,
  prefilterBatchNo,
  request = {},
  candidates = [],
  submit,
  waitForCompletion = defaultWaitForBatch,
  timeoutMs = AI_RECRUIT_PREFILTER_BATCH_TIMEOUT_MS,
  submitFailureGraceMs = AI_RECRUIT_PREFILTER_SUBMIT_FAILURE_GRACE_MS,
  shouldWaitAfterSubmitFailure = () => true,
  signal
} = {}) {
  if (typeof submit !== "function") {
    throw new TypeError("prefilter batch submit callback is required");
  }
  if (typeof waitForCompletion !== "function") {
    throw new TypeError("prefilter batch waiter callback is required");
  }

  const normalizedCandidates = Array.isArray(candidates) ? candidates : [];
  const normalizedBatchNo = Number(prefilterBatchNo);
  if (
    !text(taskId) ||
    !text(taskChannelId) ||
    !Number.isFinite(normalizedBatchNo) ||
    normalizedBatchNo <= 0
  ) {
    throw new TypeError("taskId/taskChannelId/prefilterBatchNo are required");
  }

  const waitAbortController = new AbortController();
  const relayAbort = () => waitAbortController.abort();
  if (signal?.aborted) waitAbortController.abort();
  else if (signal) signal.addEventListener("abort", relayAbort, { once: true });

  // 必须先注册等待，再提交批次；Harness 回调可能快到 POST 返回之前。
  const waitPromise = waitForCompletion({
    taskId,
    taskChannelId,
    prefilterBatchNo: normalizedBatchNo,
    candidates: normalizedCandidates,
    timeoutMs,
    signal: waitAbortController.signal
  });

  let submitError = null;
  try {
    await submit({
      ...request,
      prefilterBatchNo: normalizedBatchNo,
      candidates: normalizedCandidates
    });
  } catch (error) {
    submitError = error;
  }

  const waitAfterSubmitFailure =
    submitError == null || shouldWaitAfterSubmitFailure(submitError) !== false;
  let completion;
  try {
    if (submitError && !waitAfterSubmitFailure) {
      waitAbortController.abort();
      completion = { received: false, cancelled: true, submitRejected: true };
    } else if (submitError) {
      completion = await waitForCompletionOrSubmitFailureGrace({
        waitPromise,
        waitAbortController,
        graceMs: submitFailureGraceMs
      });
    } else {
      completion = await waitPromise;
    }
  } finally {
    if (signal) signal.removeEventListener("abort", relayAbort);
  }
  if (submitError && completion.received !== true) {
    return buildAiRecruitPrefilterBatchOutcome({
      candidates: normalizedCandidates,
      received: false,
      error: submitError,
      prefilterBatchNo: normalizedBatchNo
    });
  }
  return buildAiRecruitPrefilterBatchOutcome({
    candidates: normalizedCandidates,
    event: completion.event || null,
    received: completion.received === true,
    timedOut: completion.timedOut === true,
    cancelled: completion.cancelled === true,
    prefilterBatchNo: normalizedBatchNo
  });
}

export default {
  AI_RECRUIT_PREFILTER_BATCH_EVENT,
  AI_RECRUIT_PREFILTER_BATCH_STORAGE_PREFIX,
  AI_RECRUIT_PREFILTER_SUBMIT_FAILURE_GRACE_MS,
  AI_RECRUIT_PREFILTER_BATCH_TIMEOUT_MS,
  PREFILTER_STATUS,
  allocateAiRecruitPrefilterBatchNo,
  buildAiRecruitPrefilterBatchOutcome,
  buildAiRecruitPrefilterBatchStorageKey,
  doesAiRecruitPrefilterBatchMatchCandidates,
  isAiRecruitPrefilterBatchNoRetryableError,
  listAiRecruitPrefilterCandidateUniqSigns,
  normalizeAiRecruitPrefilterBatchMessage,
  normalizeAiRecruitPrefilterStatus,
  readAiRecruitPrefilterBatchNo,
  runAiRecruitPrefilterBatch,
  shouldEnterAiRecruitScoring,
  waitForAiRecruitPrefilterBatchEvent,
  writeAiRecruitPrefilterBatchNo
};
