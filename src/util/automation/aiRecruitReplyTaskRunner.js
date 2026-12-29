import { powerBlocksTasks, powerGeneration } from "../clientPowerState.js";
import { runtimeEvent, runtimeFailure } from "../runtimeLog.js";
import {
  buildReplyActionIdempotencyKey,
  buildReplyCandidatePayload,
  buildDirectResumeSkippedReplyAction,
  buildReplyTaskFinishPayload,
  buildReplyScanPayload,
  buildReplyTaskIdentity,
  buildReplyAttachmentSkippedAction,
  createReplyRunNonce,
  DEFAULT_REPLY_MESSAGE,
  isFatalReplyTaskErrorCode,
  isReplyTaskUserStoppedErrorCode,
  isReplyTaskIdentityValid,
  isReplyTaskLeaseActive,
  isReplyLeaseInterruptedBySuspend,
  mergeReplyCandidateClassifications,
  normalizeMissingActions,
  planUnavailableAttachmentActions,
  resolveReplyToolbarAvailabilityWaitMs,
  REPLY_SCAN_MAX_CANDIDATES,
  shouldProcessReplyCandidate,
  shouldSkipReplyActionsForAttachment,
  sortReplyCandidatesForProcessing,
  stableReplyHash,
  summarizeReplyCandidateClassifications,
} from "src/util/aiRecruitReplyTask";
import {
  classifyReplyCandidates,
  getReplyAttachmentStatus,
  reportReplyAttachment,
  reportReplyCandidateAction,
  reportReplyCandidateScan,
  reportReplyImportResult,
} from "src/api/aiRecruit/ReplyTaskApi";
import { postFinishChannel } from "src/api/searchTaskApi";
import {
  base64ToArrayBuffer,
  buildReplyAttachmentPayload,
  buildReplyAttachmentRef,
  buildReplyImportResultPayload,
  isReplyAttachmentTerminal,
  readExistingAttachmentRef,
  shouldImportReplyAttachment,
} from "src/util/aiRecruitReplyAttachment";
import { assignReplyAttachmentToPosition } from "src/util/ihrPayloadAdapter";
import { captureBossReplyAttachmentLongScreenshot } from "src/util/automation/bossResumeScreenshot";
import {
  closeBossReplyAttachmentPreview,
  ensureBossReplyChatJob,
  inspectBossReplyAttachment,
  inspectBossReplyToolbarAction,
  openBossReplyAttachmentPreview,
  performBossReplyToolbarAction,
  scanBossUnreadConversations,
  sendBossFixedReply,
  unlockBossReplyTab,
  viewBossOnlineResume,
} from "src/util/automation/bossReplyScanner";
import { waitReplyOperationInterval } from "src/util/automation/bossReplyHumanize";
import { maskLogIdentifier, summarizeErrorForLog } from "src/util/logRedaction";

const handledInstructionIds = new Set();
const stoppedReplyLeases = new Set();
const stoppedReplyLeaseReasons = new Map();
let executionQueue = Promise.resolve();
let activeReplyIdentity = null;

const ATTACHMENT_POLL_INTERVAL_MS = 2000;
const ATTACHMENT_POLL_MAX_ATTEMPTS = 60;
const MAX_STOPPED_REPLY_LEASES = 200;
const REPLY_TASK_LOG_PREFIX = "[任务流程] [AI寻聘回复任务]";

function logReplyTaskStep(step, phase, identity, details = {}, level = "info") {
  // 成功的持久化回执可从数据库查询；失败和未回传的页面动作保留。
  const persisted = phase === "SUCCESS" && (step.endsWith(".report") || step === "finish") ||
    ["UPLOAD_SUCCESS", "SCORE_RESULT", "IMPORT_RESULT"].includes(phase) ||
    step === "candidate.action" && phase === "RESULT";
  const status = details.status || details.importStatus || details.detailStatus;
  if (!persisted || level === "warn" || level === "error" || details.errorCode || status === "FAILED") {
    runtimeEvent("reply", step, phase, { ...details, ...identity, status, reason: details.reason || details.endReason });
  }
  const logger = level === "warn" ? console.warn : console.log;
  logger(`${REPLY_TASK_LOG_PREFIX} step=${step} phase=${phase}`, {
    taskId: maskLogIdentifier(identity?.taskId),
    taskChannelId: maskLogIdentifier(identity?.taskChannelId),
    taskLeaseEpoch: Number(identity?.taskLeaseEpoch || 0),
    ...details,
  });
}

function replyLeaseKey(taskId, taskLeaseEpoch) {
  const normalizedTaskId = String(taskId || "").trim();
  if (!normalizedTaskId) return "";
  const normalizedLeaseEpoch = Number(taskLeaseEpoch) || 0;
  return `${normalizedTaskId}:${
    normalizedLeaseEpoch > 0 ? normalizedLeaseEpoch : "*"
  }`;
}

function rememberStoppedLease(key) {
  if (!key) return;
  stoppedReplyLeases.add(key);
  while (stoppedReplyLeases.size > MAX_STOPPED_REPLY_LEASES) {
    const oldestKey = stoppedReplyLeases.values().next().value;
    stoppedReplyLeases.delete(oldestKey);
    stoppedReplyLeaseReasons.delete(oldestKey);
  }
}

function forgetStoppedLease(identity) {
  const key = replyLeaseKey(identity?.taskId, identity?.taskLeaseEpoch);
  if (!key) return;
  stoppedReplyLeases.delete(key);
  stoppedReplyLeaseReasons.delete(key);
}

function replyTaskStopErrorCode(identity) {
  const taskKey = String(identity?.taskId || "").trim();
  if (!taskKey) return "";
  const exactKey = replyLeaseKey(taskKey, identity?.taskLeaseEpoch);
  const wildcardKey = replyLeaseKey(taskKey, null);
  if (stoppedReplyLeases.has(exactKey)) {
    return (
      stoppedReplyLeaseReasons.get(exactKey) || "BOSS_REPLY_TASK_STOPPED_USER"
    );
  }
  if (stoppedReplyLeases.has(wildcardKey)) {
    return (
      stoppedReplyLeaseReasons.get(wildcardKey) ||
      "BOSS_REPLY_TASK_STOPPED_USER"
    );
  }
  return "";
}

function isReplyTaskUserStopped(identity) {
  return Boolean(replyTaskStopErrorCode(identity));
}

export function stopActiveReplyTask(
  taskId,
  taskLeaseEpoch = null,
  errorCode = "BOSS_REPLY_TASK_STOPPED_USER"
) {
  const key = replyLeaseKey(taskId, taskLeaseEpoch);
  rememberStoppedLease(key);
  if (key) {
    stoppedReplyLeaseReasons.set(
      key,
      String(errorCode || "BOSS_REPLY_TASK_STOPPED_USER")
    );
  }
}

export function stopReplyExecutionForSuspend(suspendGeneration) {
  const identity = activeReplyIdentity;
  if (!isReplyLeaseInterruptedBySuspend(identity, suspendGeneration)) {
    runtimeEvent("session", "power.reply_stop", "SKIP", { reason: "NO_ACTIVE_REPLY_LEASE" });
    return;
  }
  stopActiveReplyTask(identity.taskId, identity.taskLeaseEpoch, "SYSTEM_SUSPEND");
  runtimeEvent("reply", "power.reply_stop", "SET", {
    taskId: identity.taskId, taskChannelId: identity.taskChannelId,
    taskLeaseEpoch: identity.taskLeaseEpoch, reason: "SYSTEM_SUSPEND"
  });
}

function eventInstructionKey(event, context) {
  return String(
    event?.step?.instructionId ||
      `${context?.taskId || "task"}:${context?.taskChannelId || "channel"}:${
        context?.taskLeaseEpoch || "lease"
      }`
  );
}

function readJobName(event) {
  const action = (
    Array.isArray(event?.actionList) ? event.actionList : []
  ).find((item) => item?.actionCode === "boss.scanUnreadReplies");
  return String(
    action?.params?.jobName ||
      event?.context?.jobContext?.jobName ||
      event?.context?.configSnapshot?.jobName ||
      ""
  ).trim();
}

function readFixedMessage(event) {
  const action = (
    Array.isArray(event?.actionList) ? event.actionList : []
  ).find((item) => item?.actionCode === "boss.scanUnreadReplies");
  return String(
    action?.params?.fixedReplyMessage ||
      event?.context?.configSnapshot?.fixedReplyMessage ||
      DEFAULT_REPLY_MESSAGE
  );
}

function readExternalJobId(event, context) {
  const action = (
    Array.isArray(event?.actionList) ? event.actionList : []
  ).find((item) => item?.actionCode === "boss.scanUnreadReplies");
  return String(
    action?.params?.externalJobId ||
      context?.externalJobId ||
      context?.jobContext?.externalJobId ||
      context?.configSnapshot?.externalJobId ||
      ""
  ).trim();
}

function normalizeError(error, fallbackCode) {
  return {
    code: String(error?.code || fallbackCode || "REPLY_TASK_EXECUTION_FAILED"),
    message: String(error?.message || error || "回复任务执行失败"),
  };
}

function candidateContext(identity, jobName, conversation = {}) {
  return {
    taskId: identity?.taskId || null,
    taskChannelId: identity?.taskChannelId || null,
    jobName: String(jobName || ""),
    conversationId: String(conversation?.conversationId || ""),
    candidateRef: String(conversation?.candidateRef || ""),
  };
}

function upsertRuntimeCandidate(store, identity, jobName, candidate = {}) {
  const context = candidateContext(identity, jobName, candidate);
  store.commit("upsertAiRecruitReplyCandidate", {
    ...candidate,
    ...context,
    context,
  });
}

function patchRuntimeCandidate(
  store,
  identity,
  jobName,
  conversation,
  patch = {}
) {
  const context = candidateContext(identity, jobName, conversation);
  store.commit("patchAiRecruitReplyCandidate", {
    conversationId: context.conversationId,
    candidateRef: context.candidateRef,
    context,
    ...patch,
  });
}

function patchRuntimeAction(
  store,
  identity,
  jobName,
  conversation,
  actionType,
  actionPatch = {}
) {
  const context = candidateContext(identity, jobName, conversation);
  store.commit("patchAiRecruitReplyCandidate", {
    conversationId: context.conversationId,
    candidateRef: context.candidateRef,
    context,
    actionType,
    actionPatch,
  });
}

function attachmentRuntimePatch(status = {}, fallbackStatus = "") {
  return {
    attachment: {
      status: String(
        status.detailStatus ||
          status.resultStatus ||
          status.importStatus ||
          fallbackStatus ||
          "PENDING"
      ).toUpperCase(),
      score: status.score ?? null,
      scoreLine: status.scoreLine ?? null,
      scorePass: status.scorePass ?? null,
      detailStatus: String(status.detailStatus || "").toUpperCase(),
      importStatus: String(status.importStatus || "").toUpperCase(),
      errorCode: String(status.errorCode || ""),
      errorMessage: String(status.errorMessage || ""),
    },
  };
}

function responseData(response) {
  if (
    response?.success !== undefined &&
    response?.success !== "success" &&
    response?.success !== true
  ) {
    const error = new Error(response?.errorMessage || "回复任务接口调用失败");
    error.code = response?.errorCode || "REPLY_TASK_API_FAILED";
    throw error;
  }
  return response?.data || response;
}

function assertLease(store, identity) {
  if (powerBlocksTasks() || identity.powerGeneration !== powerGeneration()) {
    throw Object.assign(new Error("电脑已休眠，当前回复任务已停止"), { code: "SYSTEM_SUSPEND" });
  }
  if (isReplyTaskUserStopped(identity)) {
    const errorCode = replyTaskStopErrorCode(identity);
    const error = new Error(
      errorCode === "RECRUIT_AUTH_EXPIRED"
        ? "招聘授权已失效，当前回复任务已停止"
        : "用户已停止本次回复任务"
    );
    error.code = errorCode;
    throw error;
  }
  const session = store?.state?.AiRecruitClient;
  if (
    !session ||
    String(session.clientSessionId || "") !==
      String(identity.clientSessionId) ||
    Number(session.sessionEpoch) !== Number(identity.sessionEpoch) ||
    !isReplyTaskLeaseActive(session, identity.taskId, identity.taskLeaseEpoch)
  ) {
    const error = new Error("回复任务租约已失效");
    error.code = "BOSS_REPLY_TASK_LEASE_LOST";
    throw error;
  }
}

async function showReplyTaskOverlay(identity) {
  if (typeof window === "undefined" || !window.api?.automation?.showOverlay) {
    logReplyTaskStep("overlay", "SKIPPED", identity, {
      reason: "OVERLAY_UNAVAILABLE",
    });
    return null;
  }
  const ownerId = `reply:${identity.taskId}:${identity.taskChannelId}:${identity.taskLeaseEpoch}`;
  try {
    const result = await window.api.automation.showOverlay({
      title: "AI 寻聘进行中",
      message:
        '客户端正在处理 BOSS 未读消息、附件和回复动作，请耐心等待，请勿同步操作 <span class="channel">BOSS直聘</span> 账号',
      channelName: "BOSS直聘",
      coverChannels: ["boss"],
      ownerId,
    });
    if (result?.ok === false || result?.ready === false) {
      const error = new Error(result?.error || "BOSS 回复任务蒙层未就绪");
      error.code = "BOSS_REPLY_OVERLAY_NOT_READY";
      throw error;
    }
    const activeOwnerId = String(result?.ownerId || ownerId);
    logReplyTaskStep("overlay", "SHOWN", identity, {
      ownerId: maskLogIdentifier(activeOwnerId),
      state: result?.state || "VISIBLE",
    });
    return activeOwnerId;
  } catch (error) {
    logReplyTaskStep(
      "overlay",
      "FAILED",
      identity,
      { error: summarizeErrorForLog(error) },
      "warn"
    );
    throw error;
  }
}

async function hideReplyTaskOverlay(identity, ownerId) {
  try {
    const result = await window?.api?.automation?.hideOverlay?.({ ownerId });
    logReplyTaskStep(
      "overlay",
      result?.ignored ? "HIDE_IGNORED" : "HIDDEN",
      identity,
      {
        ownerId: maskLogIdentifier(ownerId),
        state: result?.state || "IDLE",
      }
    );
  } catch (error) {
    logReplyTaskStep(
      "overlay",
      "HIDE_FAILED",
      identity,
      { error: summarizeErrorForLog(error) },
      "warn"
    );
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitReplyTaskInterval(store, identity, operation, details = {}) {
  assertLease(store, identity);
  const waitMs = await waitReplyOperationInterval(operation, {
    onDelay: (ms) =>
      logReplyTaskStep("humanize", "WAIT", identity, {
        operation,
        waitMs: ms,
        ...details,
      }),
  });
  assertLease(store, identity);
  return waitMs;
}

async function finishReplyChannel(identity, status, error = null) {
  const payload = buildReplyTaskFinishPayload(identity, status, error);
  logReplyTaskStep("finish", "REQUEST", identity, {
    status,
    errorCode: payload.errorCode || "",
    errorMessage: payload.errorMessage || "",
  });
  try {
    const response = await postFinishChannel(identity.taskChannelId, payload);
    const data = responseData(response);
    logReplyTaskStep("finish", "SUCCESS", identity, {
      status,
      result: {
        taskStatus: data?.taskStatus || "",
        taskChannelStatus: data?.taskChannelStatus || "",
        accepted: data?.accepted === true,
      },
    });
    return data;
  } catch (finishError) {
    logReplyTaskStep(
      "finish",
      "FAILED",
      identity,
      {
        status,
        error: summarizeErrorForLog(finishError),
      },
      "warn"
    );
    console.warn(
      `${REPLY_TASK_LOG_PREFIX} finish ${status} 失败 taskChannelId=${maskLogIdentifier(
        identity.taskChannelId
      )}:`,
      summarizeErrorForLog(finishError)
    );
    return null;
  }
}

async function reportAction(
  identity,
  conversation,
  actionType,
  result,
  attemptNo = 1
) {
  const idempotencyKey = buildReplyActionIdempotencyKey({
    channelAccountId: identity.channelAccountId,
    externalCompanyId: identity.externalCompanyId,
    taskId: identity.taskId,
    taskChannelId: identity.taskChannelId,
    conversationId: conversation.conversationId,
    actionType,
    attemptNo,
  });
  const response = await reportReplyCandidateAction(
    buildReplyCandidatePayload(identity, conversation, actionType, {
      ...result,
      idempotencyKey,
    })
  );
  return responseData(response);
}

async function executeCandidateAction({
  store,
  tabId,
  identity,
  backendConversation,
  expectedDataId,
  actionType,
  attemptNo,
  candidateIndex,
  toolbarAvailabilityTimeoutMs = 0,
}) {
  assertLease(store, identity);

  const logContext = { ...identity, candidateIndex, actionType };
  const onClick = (step) => runtimeEvent("reply", step, "CLICKED", logContext);
  const recordPageResult = (result) => runtimeEvent("reply", "candidate.action", "PAGE_RESULT", {
    ...logContext, status: result.status, errorCode: result.errorCode,
    reason: result.duplicate ? "ALREADY_SENT" : undefined,
  });
  if (actionType === "REPLY_MESSAGE") {
    const result = await sendBossFixedReply({
      tabId, onClick, expectedDataId,
      beforeOperation: () => assertLease(store, identity),
    });
    recordPageResult(result);
    await reportAction(
      identity,
      backendConversation,
      actionType,
      result,
      attemptNo
    );
    return {
      ok: result.status === "SUCCESS" || result.status === "SKIPPED",
      actionType,
      ...result,
    };
  }

  const result = await performBossReplyToolbarAction({
    tabId, onClick, expectedDataId,
    actionType,
    beforeOperation: () => assertLease(store, identity),
    availabilityTimeoutMs: toolbarAvailabilityTimeoutMs,
  });
  recordPageResult(result);
  await reportAction(
    identity,
    backendConversation,
    actionType,
    result,
    attemptNo
  );
  return {
    ok: result.status === "SUCCESS" || result.status === "SKIPPED",
    actionType,
    ...result,
  };
}

async function uploadReplyAttachment({ screenshot }) {
  const prefix = screenshot.partial ? "boss-reply-简历采集不完整" : "boss-reply";
  const fileName = `${prefix}-${stableReplyHash(screenshot.base64).slice(
    0,
    12
  )}.png`;
  const mime = "image/png";
  const upload = await window.api?.ihrBridge?.uploadFile?.({
    arrayBuffer: base64ToArrayBuffer(screenshot.base64),
    name: fileName,
    mime,
  });
  if (!upload?.success) {
    const error = new Error(upload?.message || "回复附件上传招聘文件中心失败");
    error.code = upload?.errorCode || "BOSS_ATTACHMENT_UPLOAD_FAILED";
    throw error;
  }
  const fileId =
    typeof upload.data === "string"
      ? upload.data
      : upload.data?.fileId || upload.data?.id || "";
  if (!fileId) {
    const error = new Error("回复附件上传后未返回 fileId");
    error.code = "BOSS_ATTACHMENT_FILE_ID_MISSING";
    throw error;
  }
  return {
    fileId,
    fileName,
    mime,
    size: screenshot.bytes || null,
    link: "",
  };
}

async function captureReplyAttachmentPreview({
  store,
  tabId,
  identity,
  selector,
  expectedDataId,
}) {
  let previewAttempted = false;
  const beforeOperation = () => assertLease(store, identity);
  try {
    previewAttempted = true;
    await openBossReplyAttachmentPreview({
      tabId,
      selector,
      expectedDataId,
      beforeOperation,
    });
    const screenshot = await captureBossReplyAttachmentLongScreenshot(tabId, {
      logContext: { taskId: identity.taskId, taskChannelId: identity.taskChannelId },
      shouldAbort: () => {
        try {
          assertLease(store, identity);
          return false;
        } catch {
          return true;
        }
      },
    });
    assertLease(store, identity);
    return screenshot;
  } finally {
    if (previewAttempted) {
      await closeBossReplyAttachmentPreview({ tabId, beforeOperation });
    }
  }
}

async function waitForAttachmentStatus({
  store,
  identity,
  replyTaskCandidateId,
}) {
  let latest = null;
  for (let attempt = 0; attempt < ATTACHMENT_POLL_MAX_ATTEMPTS; attempt += 1) {
    assertLease(store, identity);
    const response = await getReplyAttachmentStatus(replyTaskCandidateId);
    latest = responseData(response) || {};
    if (isReplyAttachmentTerminal(latest)) return latest;
    await sleep(ATTACHMENT_POLL_INTERVAL_MS);
  }
  return latest || {};
}

async function importReplyAttachment({
  store,
  identity,
  attachmentStatus,
  uploadedAttachment,
}) {
  const replyTaskCandidateId = attachmentStatus.replyTaskCandidateId;
  const importing = await reportReplyImportResult(
    buildReplyImportResultPayload(identity, replyTaskCandidateId, {
      status: "IMPORTING",
    })
  );
  responseData(importing);
  const imported = await assignReplyAttachmentToPosition({
    ihrBridge: window.api?.ihrBridge,
    headcountId: attachmentStatus.headcountId,
    fileId: uploadedAttachment.fileId,
    link: uploadedAttachment.link,
    replyTaskCandidateId,
  });
  assertLease(store, identity);
  let resultStatus = imported.status || "FAILED";
  if (
    imported.phase === "UNKNOWN" ||
    (imported.retryable && imported.phase === "PHASE2")
  ) {
    resultStatus = "PENDING_CONFIRM";
  }
  const result = await reportReplyImportResult(
    buildReplyImportResultPayload(identity, replyTaskCandidateId, {
      status: resultStatus,
      resumeInfoId: imported.resumeInfoId,
      recruitCandidateId: imported.recruitCandidateId,
      applicationId: imported.applicationId,
      resultCode: imported.resultCode,
      resultMessage: imported.message,
      duplicate: imported.duplicate,
    })
  );
  responseData(result);
  return resultStatus;
}

async function processReplyAttachment({
  store,
  tabId,
  jobName,
  identity,
  internalConversation,
  backendConversation,
  inspected,
}) {
  assertLease(store, identity);
  if (!inspected?.found) {
    patchRuntimeCandidate(store, identity, jobName, internalConversation, {
      attachmentStatus: "NOT_RECEIVED",
    });
    return { handled: false, reason: "NO_ATTACHMENT" };
  }

  const attachmentLogCandidate = candidateContext(
    identity,
    jobName,
    internalConversation
  );
  const attachmentLogContext = {
    ...attachmentLogCandidate,
    conversationId: maskLogIdentifier(attachmentLogCandidate.conversationId),
    candidateRef: maskLogIdentifier(attachmentLogCandidate.candidateRef),
  };
  logReplyTaskStep(
    "candidate.attachment",
    "SCREENSHOT_START",
    identity,
    attachmentLogContext
  );
  const screenshot = await captureReplyAttachmentPreview({
    store,
    tabId,
    identity,
    selector: inspected.selector,
    expectedDataId: internalConversation.dataId,
  });
  assertLease(store, identity);
  if (!screenshot?.base64 || !(screenshot.complete || (screenshot.partial && screenshot.coveredHeight > 0))) {
    const error = new Error("附件截图未确认覆盖全文，已停止上传");
    error.code = "ATTACHMENT_COVERAGE_UNVERIFIED";
    throw error;
  }
  logReplyTaskStep("candidate.attachment", "SCREENSHOT_READY", identity, {
    ...attachmentLogContext,
    sliceCount: screenshot.sliceCount,
    scrollPositions: screenshot.scrollPositions,
    coveredHeight: screenshot.coveredHeight,
    scrollHeight: screenshot.scrollHeight,
    endReason: screenshot.endReason,
    width: Number(screenshot?.width || 0),
    height: Number(screenshot?.height || 0),
    bytes: Number(screenshot?.bytes || 0),
  });
  const screenshotKey = `${screenshot.partial ? "partial-screenshot" : "screenshot"}:${stableReplyHash(screenshot.base64)}`;
  const attachmentRef = buildReplyAttachmentRef({
    conversationId: internalConversation.conversationId,
    externalMessageId: screenshotKey,
    fileName: "boss-reply.png",
    mime: "image/png",
    size: screenshot.bytes,
    url: "",
  });
  if (attachmentRef === readExistingAttachmentRef(backendConversation)) {
    patchRuntimeCandidate(store, identity, jobName, internalConversation, {
      attachmentStatus: "UPLOADED",
      attachment: { status: "UPLOADED", incomplete: Boolean(screenshot.partial) },
    });
    return { handled: false, reason: "ATTACHMENT_ALREADY_PROCESSED" };
  }

  patchRuntimeCandidate(store, identity, jobName, internalConversation, {
    attachmentStatus: "UPLOADING",
    attachment: {
      status: "UPLOADING",
      incomplete: Boolean(screenshot.partial),
      width: screenshot.width,
      height: screenshot.height,
    },
  });
  logReplyTaskStep(
    "candidate.attachment",
    "UPLOAD_REQUEST",
    identity,
    attachmentLogContext
  );
  const uploaded = await uploadReplyAttachment({ screenshot });
  assertLease(store, identity);
  logReplyTaskStep("candidate.attachment", "UPLOAD_SUCCESS", identity, {
    ...attachmentLogContext,
    fileId: maskLogIdentifier(uploaded?.fileId),
    size: Number(uploaded?.size || 0),
  });
  const attachment = {
    fileName: uploaded.fileName,
    mime: uploaded.mime,
    size: uploaded.size,
    attachmentRef,
  };
  const reportResponse = await reportReplyAttachment(
    buildReplyAttachmentPayload(
      identity,
      backendConversation,
      attachment,
      uploaded.fileId
    )
  );
  const initialStatus = responseData(reportResponse) || {};
  if (!initialStatus.replyTaskCandidateId) {
    const error = new Error("附件上报响应缺少 replyTaskCandidateId");
    error.code = "BOSS_ATTACHMENT_CANDIDATE_ID_MISSING";
    throw error;
  }
  logReplyTaskStep("candidate.attachment", "SCORE_REQUEST", identity, {
    ...attachmentLogContext,
    replyTaskCandidateId: maskLogIdentifier(initialStatus.replyTaskCandidateId),
  });
  const status = isReplyAttachmentTerminal(initialStatus)
    ? initialStatus
    : await waitForAttachmentStatus({
        store,
        identity,
        replyTaskCandidateId: initialStatus.replyTaskCandidateId,
      });
  logReplyTaskStep("candidate.attachment", "SCORE_RESULT", identity, {
    ...attachmentLogContext,
    detailStatus: String(status?.detailStatus || "").toUpperCase(),
    resultStatus: String(status?.resultStatus || "").toUpperCase(),
    score: status?.score ?? null,
    scoreLine: status?.scoreLine ?? null,
    scorePass: status?.scorePass ?? null,
  });
  patchRuntimeCandidate(store, identity, jobName, internalConversation, {
    replyTaskCandidateId: initialStatus.replyTaskCandidateId,
    ...attachmentRuntimePatch(status, "SCORING"),
  });
  if (!shouldImportReplyAttachment(status)) {
    return { handled: true, reason: "ATTACHMENT_NOT_IMPORTABLE", status };
  }
  patchRuntimeCandidate(store, identity, jobName, internalConversation, {
    replyTaskCandidateId: initialStatus.replyTaskCandidateId,
    attachment: {
      status: "IMPORTING",
      importStatus: "IMPORTING",
    },
  });
  logReplyTaskStep("candidate.attachment", "IMPORT_REQUEST", identity, {
    ...attachmentLogContext,
    replyTaskCandidateId: maskLogIdentifier(initialStatus.replyTaskCandidateId),
  });
  const importStatus = await importReplyAttachment({
    store,
    identity,
    attachmentStatus: status,
    uploadedAttachment: uploaded,
  });
  patchRuntimeCandidate(store, identity, jobName, internalConversation, {
    replyTaskCandidateId: initialStatus.replyTaskCandidateId,
    attachment: {
      status: ["FAILED", "SKIPPED", "PENDING_CONFIRM"].includes(importStatus)
        ? importStatus
        : "SCORED",
      importStatus,
    },
  });
  logReplyTaskStep("candidate.attachment", "IMPORT_RESULT", identity, {
    ...attachmentLogContext,
    importStatus,
  });
  return {
    handled: true,
    reason: "ATTACHMENT_PROCESSED",
    importStatus,
    status,
  };
}

async function executeReplyScan(store, event) {
  const context = event?.context || {};
  const session = store?.state?.AiRecruitClient || {};
  const identity = {
    ...buildReplyTaskIdentity(context, session),
    powerGeneration: powerGeneration(),
    channelAccountId: String(context.channelAccountId || ""),
    externalCompanyId: String(context.externalCompanyId || ""),
    externalJobId: readExternalJobId(event, context),
  };

  if (String(context.taskKind || "").toUpperCase() !== "REPLY") {
    logReplyTaskStep("dispatch", "IGNORED", identity, {
      reason: "NOT_REPLY_TASK",
      taskKind: String(context.taskKind || ""),
    });
    return { handled: false, reason: "NOT_REPLY_TASK" };
  }
  if (String(context.channelSubType || "").toUpperCase() !== "BOSS") {
    logReplyTaskStep("dispatch", "IGNORED", identity, {
      reason: "NOT_BOSS_CHANNEL",
      channelSubType: String(context.channelSubType || ""),
    });
    return { handled: false, reason: "NOT_BOSS_CHANNEL" };
  }
  if (!isReplyTaskIdentityValid(identity)) {
    logReplyTaskStep(
      "dispatch",
      "IGNORED",
      identity,
      { reason: "INVALID_REPLY_CONTEXT" },
      "warn"
    );
    return { handled: false, reason: "INVALID_REPLY_CONTEXT" };
  }
  if (
    String(session.clientSessionId || "") !== identity.clientSessionId ||
    Number(session.sessionEpoch) !== identity.sessionEpoch
  ) {
    logReplyTaskStep(
      "dispatch",
      "IGNORED",
      identity,
      {
        reason: "STALE_CLIENT_SESSION",
        currentClientSessionId: maskLogIdentifier(session.clientSessionId),
        currentSessionEpoch: Number(session.sessionEpoch || 0),
      },
      "warn"
    );
    return { handled: false, reason: "STALE_CLIENT_SESSION" };
  }

  const jobName = readJobName(event);
  const fixedMessage = readFixedMessage(event);
  const replyRunNonce = createReplyRunNonce({ taskId: identity.taskId });
  const logContext = {
    taskId: identity.taskId,
    taskChannelId: identity.taskChannelId,
    externalJobId: identity.externalJobId,
  };
  let tabId = null;
  let overlayOwnerId = null;
  let terminalStatus = "COMPLETED";
  let terminalError = null;

  activeReplyIdentity = identity;
  store.commit("setAiRecruitTaskLease", {
    taskId: identity.taskId,
    taskLeaseEpoch: identity.taskLeaseEpoch,
    taskLeaseState: "ACTIVE",
    leaseExpiresAt: context.leaseExpiresAt || null,
  });
  store.commit("setAiRecruitReplyTaskState", { state: "RUNNING", error: null });
  store.commit("beginAiRecruitReplyRun", {
    taskId: identity.taskId,
    taskChannelId: identity.taskChannelId,
    jobName,
    fixedMessage,
  });
  logReplyTaskStep("dispatch", "ACCEPT", identity, {
    jobName,
    triggerSource: String(context.triggerSource || context.triggerType || ""),
    taskLeaseEpoch: identity.taskLeaseEpoch,
  });

  try {
    if (!jobName) {
      const error = new Error("回复任务缺少 BOSS 职位名称");
      error.code = "BOSS_JOB_NAME_REQUIRED";
      throw error;
    }
    if (store.getters?.getChannelConf?.BOSS?.login !== true) {
      const error = new Error("BOSS 未登录");
      error.code = "CHANNEL_NOT_LOGGED_IN";
      throw error;
    }
    assertLease(store, identity);

    overlayOwnerId = await showReplyTaskOverlay(identity);
    await waitReplyTaskInterval(store, identity, "chat.open", { jobName });
    const opened = await ensureBossReplyChatJob({ jobName, logContext });
    tabId = opened.tabId;
    const currentJobId = String(opened.currentJobId || "");
    logReplyTaskStep("chat.job", "EXECUTOR_READY", identity, {
      jobName,
      tabId,
      currentJobId: maskLogIdentifier(currentJobId),
    });
    await waitReplyTaskInterval(store, identity, "unread.scan", { jobName });
    logReplyTaskStep("unread.scan", "REQUEST", identity, {
      jobName,
      externalJobId: maskLogIdentifier(identity.externalJobId),
      maxCandidates: REPLY_SCAN_MAX_CANDIDATES,
    });
    const scannedCandidates = await scanBossUnreadConversations({
      tabId,
      jobName,
      externalJobId: identity.externalJobId,
      maxCandidates: REPLY_SCAN_MAX_CANDIDATES,
      logContext,
    });
    const scannedCount = scannedCandidates.length;
    if (scannedCount === 0) {
      logReplyTaskStep("unread.scan", "EMPTY_RESULT", identity, {
        jobName,
      });
    }
    for (const candidate of scannedCandidates) {
      if (!String(candidate?.dataId || "").trim()) {
        const error = new Error("BOSS 未读候选人缺少 data-id，无法安全定位");
        error.code = "BOSS_REPLY_CANDIDATE_ID_MISSING";
        throw error;
      }
    }
    if (scannedCount > 0) {
      logReplyTaskStep("unread.scan", "RESULT", identity, {
        jobName,
        scannedCount,
        candidateLimit: REPLY_SCAN_MAX_CANDIDATES,
      });
    }
    store.commit("patchAiRecruitReplyRun", {
      phase: "SCANNING",
      scannedCount,
      candidateLimit: REPLY_SCAN_MAX_CANDIDATES,
      currentCandidateIndex: 0,
      currentCandidateTotal: 0,
      currentActionType: "",
    });

    let classifiedCandidates = [];
    let candidatesForProcessing = [];
    if (scannedCount > 0) {
      try {
        logReplyTaskStep("classification.report", "REQUEST", identity, {
          candidateCount: scannedCount,
        });
        const classificationResponse = await classifyReplyCandidates(
          buildReplyScanPayload(identity, scannedCandidates)
        );
        const classificationResult = responseData(classificationResponse) || {};
        classifiedCandidates = sortReplyCandidatesForProcessing(
          mergeReplyCandidateClassifications(
            scannedCandidates,
            classificationResult.candidates
          )
        );
        const classificationCounts =
          summarizeReplyCandidateClassifications(classifiedCandidates);
        candidatesForProcessing = classifiedCandidates.filter(
          shouldProcessReplyCandidate
        );
        store.commit("patchAiRecruitReplyRun", {
          phase: candidatesForProcessing.length ? "REPLYING" : "SCANNING",
          ...classificationCounts,
          currentCandidateIndex: 0,
          currentCandidateTotal: candidatesForProcessing.length,
          currentActionType: "",
        });
        logReplyTaskStep("classification.report", "SUCCESS", identity, {
          candidateCount: scannedCount,
          ...classificationCounts,
          executionCandidateCount: candidatesForProcessing.length,
        });
        for (const candidate of classifiedCandidates.filter(
          (item) => !shouldProcessReplyCandidate(item)
        )) {
          logReplyTaskStep("candidate", "SKIPPED", identity, {
            conversationId: maskLogIdentifier(candidate.conversationId),
            candidateRef: maskLogIdentifier(candidate.candidateRef),
            candidateSource: "FOLLOW_UP_CLOSED",
            reason: "FOLLOW_UP_CLOSED",
          });
        }
      } catch (error) {
        logReplyTaskStep(
          "classification.report",
          "FAILED",
          identity,
          {
            candidateCount: scannedCount,
            error: summarizeErrorForLog(error),
          },
          "warn"
        );
        throw error;
      }
    }

    for (
      let candidateIndex = 0;
      candidateIndex < candidatesForProcessing.length;
      candidateIndex += 1
    ) {
      assertLease(store, identity);
      if (candidateIndex > 0) {
        await waitReplyTaskInterval(store, identity, "candidate.next", {
          candidateIndex: candidateIndex + 1,
          candidateCount: candidatesForProcessing.length,
          candidateLimit: REPLY_SCAN_MAX_CANDIDATES,
        });
      }
      const internalConversation = candidatesForProcessing[candidateIndex];
      const candidateCount = candidatesForProcessing.length;
      const scanLogDetails = {
        candidateIndex,
        candidateCount,
        conversationId: maskLogIdentifier(internalConversation.conversationId),
        candidateRef: maskLogIdentifier(internalConversation.candidateRef),
      };
      store.commit("patchAiRecruitReplyRun", {
        currentCandidateIndex: candidateIndex + 1,
        currentCandidateTotal: candidateCount,
        candidateLimit: REPLY_SCAN_MAX_CANDIDATES,
        currentActionType: "",
      });

      // 只落库即将处理的当前候选人，成功取得服务端快照后立即执行。
      logReplyTaskStep("scan.report", "REQUEST", identity, scanLogDetails);
      let backendConversation;
      try {
        const scanResponse = await reportReplyCandidateScan(
          buildReplyScanPayload(identity, [internalConversation])
        );
        const scanResult = responseData(scanResponse) || {};
        const backendCandidate = (
          Array.isArray(scanResult.candidates) ? scanResult.candidates : []
        ).find(
          (item) => item?.conversationId === internalConversation.conversationId
        );
        if (!backendCandidate) {
          logReplyTaskStep(
            "candidate",
            "SKIPPED",
            identity,
            {
              ...scanLogDetails,
              reason: "BACKEND_SCAN_RESULT_MISSING",
            },
            "warn"
          );
          continue;
        }
        backendConversation = {
          ...internalConversation,
          ...backendCandidate,
        };
      } catch (error) {
        logReplyTaskStep(
          "scan.report",
          "FAILED",
          identity,
          {
            ...scanLogDetails,
            error: summarizeErrorForLog(error),
          },
          "warn"
        );
        throw error;
      }
      logReplyTaskStep("scan.report", "SUCCESS", identity, {
        ...scanLogDetails,
        candidateSource: String(backendConversation?.candidateSource || ""),
      });
      const candidateLogDetails = {
        ...scanLogDetails,
        candidateSource: String(backendConversation?.candidateSource || ""),
      };
      logReplyTaskStep("candidate", "START", identity, candidateLogDetails);
      upsertRuntimeCandidate(store, identity, jobName, {
        ...internalConversation,
        ...backendConversation,
      });
      if (!shouldProcessReplyCandidate(backendConversation)) {
        patchRuntimeCandidate(store, identity, jobName, internalConversation, {
          resultStatus: "FOLLOW_UP_CLOSED",
          candidateSource: "FOLLOW_UP_CLOSED",
          attachmentStatus: "FOLLOW_UP_CLOSED",
        });
        store.commit("patchAiRecruitReplyRun", {
          processedCount:
            Number(store.state.AiRecruitClient.replyRun.processedCount || 0) +
            1,
        });
        logReplyTaskStep("candidate", "SKIPPED", identity, {
          ...candidateLogDetails,
          reason: "FOLLOW_UP_CLOSED",
        });
        continue;
      }
      const missingActions = normalizeMissingActions(backendConversation);
      let inspected;
      try {
        logReplyTaskStep("candidate.select", "REQUEST", identity, {
          ...candidateLogDetails,
          currentJobId: maskLogIdentifier(currentJobId),
        });
        inspected = await inspectBossReplyAttachment({
          tabId,
          jobName,
          conversationId: internalConversation.conversationId,
          conversation: internalConversation,
          currentJobId,
          externalJobId: identity.externalJobId,
          logContext,
          beforeOperation: () => assertLease(store, identity),
        });
        logReplyTaskStep("candidate.select", "READY", identity, {
          ...candidateLogDetails,
          attachmentState: String(inspected?.state || "MISSING"),
        });
        logReplyTaskStep("candidate.attachment", "INSPECTED", identity, {
          ...candidateLogDetails,
          found: inspected?.found === true,
          state: String(inspected?.state || "MISSING"),
        });
      } catch (error) {
        const normalized = normalizeError(
          error,
          "REPLY_ATTACHMENT_INSPECT_FAILED"
        );
        patchRuntimeCandidate(store, identity, jobName, internalConversation, {
          attachmentStatus: "FAILED",
          attachment: {
            status: "FAILED",
            errorCode: normalized.code,
            errorMessage: normalized.message,
          },
        });
        if (isFatalReplyTaskErrorCode(normalized.code)) throw error;
        console.warn(
          `${REPLY_TASK_LOG_PREFIX} 附件状态检查失败 taskId=${maskLogIdentifier(
            identity.taskId
          )} code=${normalized.code}`
        );
        logReplyTaskStep(
          "candidate",
          "SKIPPED",
          identity,
          {
            ...candidateLogDetails,
            reason: "ATTACHMENT_INSPECT_FAILED",
            errorCode: normalized.code,
            errorMessage: normalized.message,
          },
          "warn"
        );
        continue;
      }

      if (shouldSkipReplyActionsForAttachment(inspected)) {
        for (let index = 0; index < missingActions.length; index += 1) {
          const actionType = missingActions[index];
          const attemptNo = `${replyRunNonce}:${candidateIndex}:${index}`;
          const skipped = buildReplyAttachmentSkippedAction();
          assertLease(store, identity);
          store.commit("patchAiRecruitReplyRun", {
            currentCandidateKey: internalConversation.conversationId,
            currentActionType: actionType,
          });
          patchRuntimeAction(
            store,
            identity,
            jobName,
            internalConversation,
            actionType,
            {
              ...skipped,
              occurredAt: new Date().toISOString(),
            }
          );
          try {
            await reportAction(
              identity,
              backendConversation,
              actionType,
              skipped,
              attemptNo
            );
            logReplyTaskStep("candidate.action", "RESULT", identity, {
              ...candidateLogDetails,
              actionType,
              status: "SKIPPED",
              reason: "ATTACHMENT_AVAILABLE",
            });
          } catch (error) {
            console.warn(
              `${REPLY_TASK_LOG_PREFIX} 附件优先跳过动作回传失败 taskId=${maskLogIdentifier(
                identity.taskId
              )} action=${actionType}`,
              summarizeErrorForLog(error)
            );
          }
        }
      } else {
        logReplyTaskStep("candidate.online_resume", "REQUEST", identity, {
          ...candidateLogDetails,
        });
        try {
          const onlineResumeResult = await viewBossOnlineResume({
            tabId,
            expectedDataId: internalConversation.dataId,
            logContext: {
              ...logContext,
              candidateIndex,
              taskLeaseEpoch: identity.taskLeaseEpoch,
              jobName,
              conversationId: maskLogIdentifier(
                internalConversation.conversationId
              ),
            },
            beforeOperation: () => assertLease(store, identity),
          });
          logReplyTaskStep("candidate.online_resume", "RESULT", identity, {
            ...candidateLogDetails,
            status: String(onlineResumeResult?.status || "SKIPPED"),
            reason: String(onlineResumeResult?.reason || ""),
            dwellMs: Number(onlineResumeResult?.dwellMs || 0),
            scrollCount: Number(onlineResumeResult?.scrollCount || 0),
            scrolled: onlineResumeResult?.scrolled === true,
            closed: onlineResumeResult?.closed === true,
          });
        } catch (error) {
          const normalized = normalizeError(
            error,
            "REPLY_ONLINE_RESUME_FAILED"
          );
          if (isFatalReplyTaskErrorCode(normalized.code)) throw error;
          logReplyTaskStep(
            "candidate.online_resume",
            "FAILED",
            identity,
            {
              ...candidateLogDetails,
              errorCode: normalized.code,
              errorMessage: normalized.message,
            },
            "warn"
          );
        }
        let requestResumeState = null;
        if (missingActions.includes("REQUEST_RESUME")) {
          try {
            requestResumeState = await inspectBossReplyToolbarAction({
              tabId,
              actionType: "REQUEST_RESUME",
              beforeOperation: () => assertLease(store, identity),
            });
            logReplyTaskStep("candidate.action", "PROBE", identity, {
              ...candidateLogDetails,
              actionType: "REQUEST_RESUME",
              available: requestResumeState?.available === true,
              state: String(requestResumeState?.state || "NOT_READY"),
            });
          } catch (error) {
            const normalized = normalizeError(
              error,
              "REPLY_ACTION_PROBE_FAILED"
            );
            if (isFatalReplyTaskErrorCode(normalized.code)) throw error;
            console.warn(
              `${REPLY_TASK_LOG_PREFIX} 求简历可用性检查失败 taskId=${maskLogIdentifier(
                identity.taskId
              )} code=${normalized.code}`,
              summarizeErrorForLog(error)
            );
            logReplyTaskStep(
              "candidate.action",
              "PROBE_FAILED",
              identity,
              {
                ...candidateLogDetails,
                actionType: "REQUEST_RESUME",
                errorCode: normalized.code,
                errorMessage: normalized.message,
              },
              "warn"
            );
          }
        }
        const actionPlan = planUnavailableAttachmentActions(
          missingActions,
          requestResumeState
        );
        for (const actionType of actionPlan.skippedActions) {
          const actionIndex = missingActions.indexOf(actionType);
          const attemptNo = `${replyRunNonce}:${candidateIndex}:${actionIndex}`;
          const skipped = buildDirectResumeSkippedReplyAction();
          assertLease(store, identity);
          store.commit("patchAiRecruitReplyRun", {
            currentCandidateKey: internalConversation.conversationId,
            currentActionType: actionType,
          });
          patchRuntimeAction(
            store,
            identity,
            jobName,
            internalConversation,
            actionType,
            {
              ...skipped,
              occurredAt: new Date().toISOString(),
            }
          );
          try {
            await reportAction(
              identity,
              backendConversation,
              actionType,
              skipped,
              attemptNo
            );
            logReplyTaskStep("candidate.action", "RESULT", identity, {
              ...candidateLogDetails,
              actionType,
              status: "SKIPPED",
              reason: "REQUEST_RESUME_AVAILABLE",
            });
          } catch (error) {
            console.warn(
              `${REPLY_TASK_LOG_PREFIX} 求简历优先跳过固定文案回传失败 taskId=${maskLogIdentifier(
                identity.taskId
              )} action=${actionType}`,
              summarizeErrorForLog(error)
            );
          }
        }
        for (const actionType of actionPlan.actions) {
          const actionIndex = missingActions.indexOf(actionType);
          const previousActionType =
            actionPlan.actions[actionPlan.actions.indexOf(actionType) - 1] || "";
          const attemptNo = `${replyRunNonce}:${candidateIndex}:${actionIndex}`;
          assertLease(store, identity);
          store.commit("patchAiRecruitReplyRun", {
            currentCandidateKey: internalConversation.conversationId,
            currentActionType: actionType,
          });
          patchRuntimeAction(
            store,
            identity,
            jobName,
            internalConversation,
            actionType,
            {
              status: "RUNNING",
              errorCode: "",
              errorMessage: "",
            }
          );
          try {
            logReplyTaskStep("candidate.action", "REQUEST", identity, {
              ...candidateLogDetails,
              actionType,
            });
            const actionResult = await executeCandidateAction({
              candidateIndex, store,
              expectedDataId: internalConversation.dataId,
              tabId,
              identity,
              backendConversation,
              actionType,
              attemptNo,
              toolbarAvailabilityTimeoutMs:
                resolveReplyToolbarAvailabilityWaitMs({
                  actionType,
                  previousActionType,
                }),
            });
            patchRuntimeAction(
              store,
              identity,
              jobName,
              internalConversation,
              actionType,
              {
                status:
                  actionResult.status ||
                  (actionResult.ok ? "SUCCESS" : "FAILED"),
                errorCode: actionResult.errorCode || "",
                errorMessage: actionResult.errorMessage || "",
                occurredAt: new Date().toISOString(),
              }
            );
            if (!actionResult.ok) {
              console.warn(
                `${REPLY_TASK_LOG_PREFIX} 动作未成功 taskId=${maskLogIdentifier(
                  identity.taskId
                )} action=${actionType}`
              );
            }
            logReplyTaskStep(
              "candidate.action",
              "RESULT",
              identity,
              {
                ...candidateLogDetails,
                actionType,
                status:
                  actionResult.status ||
                  (actionResult.ok ? "SUCCESS" : "FAILED"),
                errorCode: actionResult.errorCode || "",
                errorMessage: actionResult.errorMessage || "",
              },
              actionResult.ok ? "info" : "warn"
            );
          } catch (error) {
            const normalized = normalizeError(error, "REPLY_ACTION_FAILED");
            patchRuntimeAction(
              store,
              identity,
              jobName,
              internalConversation,
              actionType,
              {
                status: "FAILED",
                errorCode: normalized.code,
                errorMessage: normalized.message,
              }
            );
            if (isFatalReplyTaskErrorCode(normalized.code)) throw error;
            console.warn(
              `${REPLY_TASK_LOG_PREFIX} 动作失败 taskId=${maskLogIdentifier(
                identity.taskId
              )} action=${actionType} code=${normalized.code}`
            );
            logReplyTaskStep(
              "candidate.action",
              "FAILED",
              identity,
              {
                ...candidateLogDetails,
                actionType,
                errorCode: normalized.code,
                errorMessage: normalized.message,
              },
              "warn"
            );
            try {
              await reportAction(
                identity,
                backendConversation,
                actionType,
                { status: "FAILED", ...normalized },
                attemptNo
              );
            } catch (reportError) {
              runtimeFailure("reply", "candidate.action.report", reportError, { ...identity, candidateIndex, actionType });
              console.warn(
                `${REPLY_TASK_LOG_PREFIX} 动作失败结果回传失败:`,
                summarizeErrorForLog(reportError)
              );
            }
            if (actionType === "REPLY_MESSAGE") break;
          }
        }
      }
      try {
        if (shouldSkipReplyActionsForAttachment(inspected)) {
          const attachmentResult = await processReplyAttachment({
            store,
            tabId,
            jobName,
            identity,
            internalConversation,
            backendConversation,
            inspected,
          });
          logReplyTaskStep("candidate.attachment", "PROCESSED", identity, {
            ...candidateLogDetails,
            result: String(
              attachmentResult?.importStatus || attachmentResult?.status || ""
            ),
          });
        } else {
          patchRuntimeCandidate(
            store,
            identity,
            jobName,
            internalConversation,
            {
              attachmentStatus: "NOT_RECEIVED",
            }
          );
          logReplyTaskStep("candidate.attachment", "WAITING", identity, {
            ...candidateLogDetails,
            reason: "ATTACHMENT_NOT_RECEIVED",
          });
        }
      } catch (error) {
        const normalized = normalizeError(error, "REPLY_ATTACHMENT_FAILED");
        patchRuntimeCandidate(store, identity, jobName, internalConversation, {
          attachmentStatus: "FAILED",
          attachment: {
            status: "FAILED",
            errorCode: normalized.code,
            errorMessage: normalized.message,
          },
        });
        if (isFatalReplyTaskErrorCode(normalized.code)) throw error;
        console.warn(
          `${REPLY_TASK_LOG_PREFIX} 附件处理失败 taskId=${maskLogIdentifier(
            identity.taskId
          )} code=${normalized.code} message=${normalized.message}`
        );
        logReplyTaskStep(
          "candidate.attachment",
          "FAILED",
          identity,
          {
            ...candidateLogDetails,
            ...error?.captureDiagnostics,
            errorCode: normalized.code,
            errorMessage: normalized.message,
          },
          "warn"
        );
      }
      store.commit("patchAiRecruitReplyRun", {
        processedCount:
          Number(store.state.AiRecruitClient.replyRun.processedCount || 0) + 1,
      });
      logReplyTaskStep("candidate", "END", identity, {
        ...candidateLogDetails,
        processedCount: Number(
          store.state.AiRecruitClient.replyRun.processedCount || 0
        ),
      });
    }
  } catch (error) {
    const normalized = normalizeError(error, "REPLY_TASK_EXECUTION_FAILED");
    if (
      normalized.code === "SYSTEM_SUSPEND" || isReplyTaskUserStopped(identity) ||
      isReplyTaskUserStoppedErrorCode(normalized.code)
    ) {
      const reason = normalized.code === "SYSTEM_SUSPEND" || powerGeneration() !== identity.powerGeneration
        ? "SYSTEM_SUSPEND" : "STOPPED_BY_USER";
      terminalStatus = "STOPPED";
      terminalError = null;
      store.commit("setAiRecruitReplyTaskState", {
        state: "IDLE",
        error: null,
      });
      store.commit("finishAiRecruitReplyRun", {
        state: "STOPPED",
        phase: reason,
      });
      console.info(
        `${REPLY_TASK_LOG_PREFIX} 当前轮次已停止 reason=${reason} taskId=${maskLogIdentifier(
          identity.taskId
        )}`
      );
      logReplyTaskStep("dispatch", "STOPPED", identity, {
        reason,
      });
    } else {
      terminalStatus = "FAILED";
      terminalError = normalized;
      if (terminalError.code === "CHANNEL_NOT_LOGGED_IN") {
        try {
          store.commit("changeChannelConfLogin", { key: "BOSS", value: false });
        } catch {
          /* ignore */
        }
      }
      store.commit("setAiRecruitReplyTaskState", {
        state: "FAILED",
        error: terminalError,
      });
      store.commit("finishAiRecruitReplyRun", {
        state: "FAILED",
        error: terminalError,
      });
      console.warn(
        `${REPLY_TASK_LOG_PREFIX} 执行失败 taskId=${maskLogIdentifier(
          identity.taskId
        )} code=${terminalError.code}`
      );
      logReplyTaskStep(
        "dispatch",
        "FAILED",
        identity,
        {
          errorCode: terminalError.code,
          errorMessage: terminalError.message,
          scannedCount: Number(
            store.state.AiRecruitClient.replyRun.scannedCount || 0
          ),
          processedCount: Number(
            store.state.AiRecruitClient.replyRun.processedCount || 0
          ),
        },
        "warn"
      );
    }
  } finally {
    if (overlayOwnerId) {
      await hideReplyTaskOverlay(identity, overlayOwnerId);
    }
    if (terminalStatus !== "STOPPED") {
      await finishReplyChannel(identity, terminalStatus, terminalError);
    }
    await unlockBossReplyTab(tabId);
    store.commit("clearAiRecruitTaskLease", identity.taskId);
    if (terminalStatus === "COMPLETED") {
      store.commit("setAiRecruitReplyTaskState", {
        state: "IDLE",
        error: null,
      });
      store.commit("finishAiRecruitReplyRun", { state: "COMPLETED" });
    }
    forgetStoppedLease(identity);
    activeReplyIdentity = null;
    logReplyTaskStep("dispatch", "END", identity, {
      status: terminalStatus,
      errorCode: terminalError?.code || "",
      scannedCount: Number(
        store.state.AiRecruitClient.replyRun.scannedCount || 0
      ),
      processedCount: Number(
        store.state.AiRecruitClient.replyRun.processedCount || 0
      ),
    });
  }

  return { handled: true, status: terminalStatus, taskId: identity.taskId };
}

export function handleAiRecruitTaskEvent(store, event) {
  const generation = powerGeneration();
  if (powerBlocksTasks()) return Promise.resolve({ handled: false, reason: "SYSTEM_SUSPEND" });
  const context = event?.context || {};
  const instructionKey = eventInstructionKey(event, context);
  if (handledInstructionIds.has(instructionKey)) {
    return Promise.resolve({ handled: false, reason: "DUPLICATE_EVENT" });
  }
  handledInstructionIds.add(instructionKey);
  if (handledInstructionIds.size > 200) {
    const first = handledInstructionIds.values().next().value;
    handledInstructionIds.delete(first);
  }

  executionQueue = executionQueue
    .then(() => {
      if (powerBlocksTasks() || generation !== powerGeneration()) return { handled: false, reason: "SYSTEM_SUSPEND" };
      return executeReplyScan(store, event);
    })
    .catch((error) => {
      activeReplyIdentity = null;
      console.error(
        `${REPLY_TASK_LOG_PREFIX} 队列执行异常:`,
        summarizeErrorForLog(error)
      );
      return { handled: false, error };
    });
  return executionQueue;
}

export function isReplyTaskExecuting() {
  return Boolean(activeReplyIdentity);
}

export default {
  handleAiRecruitTaskEvent,
  isReplyTaskExecuting,
  stopActiveReplyTask,
  stopReplyExecutionForSuspend,
};
