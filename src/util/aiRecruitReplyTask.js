export const REPLY_ACTIONS = Object.freeze([
  "REPLY_MESSAGE",
  "REQUEST_RESUME",
  "EXCHANGE_PHONE",
  "EXCHANGE_WECHAT",
]);

const DEFAULT_REPLY_ACTIONS = Object.freeze([
  "REPLY_MESSAGE",
  "REQUEST_RESUME",
]);

export const DEFAULT_REPLY_MESSAGE = "你好，方便发一份简历过来吗？";

export const REPLY_POST_MESSAGE_TOOLBAR_READY_MS = 6000;
export const REPLY_MESSAGE_POOL = Object.freeze([
  "您好，看过您的在线简历，我觉得您与公司岗位比较匹配，方便将附件简历发送给我吗？",
  "您好，看了您的在线简历，发现您符合公司的岗位要求，方便发一份附件简历给我吗？",
  "您好，查看您的在线简历后，我认为您和公司的岗位需求相匹配，方便发一份附件简历给我吗？",
  "您好，浏览您的在线简历后，感觉您与公司岗位的匹配度还不错，能否请您发一份附件简历呢？",
  "您好，看了您的在线简历后，我觉得您适合公司岗位，能否麻烦您发一份附件简历过来？",
  "您好，看完您的在线简历，我认为您适合公司的岗位，方便发一份附件简历给我吗？",
  "您好，看了您的在线简历，我觉得您和公司岗位的匹配度较高，能否麻烦您发一份附件简历给我？",
  "您好，看了您的在线简历，感觉您适合公司的岗位，能否请您发一份附件简历过来？",
  "您好，我看了您的在线简历，觉得您与公司岗位较为契合，方便发一份附件简历给我吗？",
  "您好，看过您的在线简历，我认为您与公司岗位匹配，方便发一份附件简历给我吗？",
  "您好，我看了您的在线简历，感觉您很适合公司的岗位，能否麻烦您发一份附件简历过来？",
  "您好，查看您的在线简历后，我觉得您和公司岗位的契合度较高，不知能否麻烦您发一份附件简历过来？",
  "您好，浏览您的在线简历后，我认为您与公司岗位的匹配度较好，能否请您发一份附件简历？",
  "您好，看了您的在线简历后，我觉得您和公司岗位较为匹配，方便发一份附件简历过来吗？",
  "您好，仔细看了您的在线简历，我认为您适合公司的岗位，能否劳驾您发一份附件简历呢？",
  "您好，看完您的在线简历，我觉得您和公司岗位的适配度较好，方便发一份附件简历给我吗？",
  "您好，看过您的在线简历，我认为您适合公司的岗位，方便发一份附件简历过来吗？",
  "您好，查看您的在线简历后，我发现您与公司岗位的匹配度较好，能否麻烦您发一份附件简历过来？",
  "您好，浏览您的在线简历后，我觉得您和公司岗位的匹配度较高，能否请您发一份附件简历？",
  "您好，看了您的在线简历，感觉您很适合公司的岗位，方便发一份附件简历给我吗？",
]);

export const REPLY_CANDIDATE_SOURCE = Object.freeze({
  FOLLOW_UP_RESPONSE: "FOLLOW_UP_RESPONSE",
  NEW_UNREAD: "NEW_UNREAD",
  FOLLOW_UP_CLOSED: "FOLLOW_UP_CLOSED",
});

export const BOSS_REPLY_CHAT_PAGE_NOT_READY = "BOSS_REPLY_CHAT_PAGE_NOT_READY";
export const BOSS_REPLY_COMMON_PHRASE_NOT_READY =
  "BOSS_REPLY_COMMON_PHRASE_NOT_READY";
export const BOSS_REPLY_ATTACHMENT_STATE_NOT_READY =
  "BOSS_REPLY_ATTACHMENT_STATE_NOT_READY";
export const BOSS_REPLY_ATTACHMENT_SHELL_SELECTOR =
  ".resume-file-content,.resume-btn-content";
export const BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR =
  ".resume-file-content .resume-btn-file,.resume-btn-content .resume-btn-file";
export const BOSS_REPLY_CHAT_PATH = "/web/chat/index";
export const REPLY_SCAN_MAX_CANDIDATES = 100;
export const ONLINE_RESUME_DWELL_MS_RANGE = Object.freeze([4000, 8000]);

export function pickReplyMessage({
  configuredMessage = "",
  random = Math.random,
} = {}) {
  const customMessage = String(configuredMessage || "").trim();
  if (customMessage && customMessage !== DEFAULT_REPLY_MESSAGE) {
    return customMessage;
  }
  const sample = Math.max(0, Math.min(0.999999, Number(random()) || 0));
  return REPLY_MESSAGE_POOL[
    Math.floor(sample * REPLY_MESSAGE_POOL.length)
  ];
}

export function normalizeReplyScanMaxCandidates(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return REPLY_SCAN_MAX_CANDIDATES;
  }
  return Math.min(REPLY_SCAN_MAX_CANDIDATES, Math.floor(parsed));
}

const FATAL_REPLY_ERROR_CODES = Object.freeze([
  "NOT_IN_CLIENT",
  "CHANNEL_NOT_LOGGED_IN",
  "BOSS_CHAT_JOB_SWITCH_FAILED",
  "BOSS_CHAT_JOB_CHANGED",
  "BOSS_CHAT_PAGE_NOT_READY",
  BOSS_REPLY_CHAT_PAGE_NOT_READY,
  BOSS_REPLY_COMMON_PHRASE_NOT_READY,
  "BOSS_ENTITLEMENT_REQUIRED",
  "BOSS_REPLY_TASK_LEASE_LOST",
  "BOSS_REPLY_TASK_STOPPED_USER",
  "BOSS_GEEK_INFO_LISTENER_UNAVAILABLE",
  "BOSS_GEEK_INFO_UID_MISMATCH",
  "BOSS_GEEK_INFO_JOB_MISMATCH",
  "AUTH_EXPIRED",
  "RECRUIT_AUTH_EXPIRED",
]);

function normalizedBossPath(pathname) {
  const normalized = String(pathname || "").replace(/\/+$/, "");
  return normalized || "/";
}

export function isBossReplyChatPageUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const hostname = url.hostname.toLowerCase();
    if (hostname !== "zhipin.com" && !hostname.endsWith(".zhipin.com")) {
      return false;
    }
    return normalizedBossPath(url.pathname) === BOSS_REPLY_CHAT_PATH;
  } catch {
    return false;
  }
}

export function inspectBossReplyChatPageReadiness({
  tabUrl = "",
  tabLoading = false,
  documentUrl = "",
  hasChatShell = false,
} = {}) {
  const tabUrlMatched = isBossReplyChatPageUrl(tabUrl);
  const documentUrlMatched = isBossReplyChatPageUrl(documentUrl);
  const loading = tabLoading === true;
  const chatShellPresent = hasChatShell === true;
  return {
    tabUrlMatched,
    documentUrlMatched,
    loading,
    hasChatShell: chatShellPresent,
    ready: tabUrlMatched && documentUrlMatched && !loading && chatShellPresent,
  };
}

export function inspectBossReplyCandidateListReadiness({
  tabUrl = "",
  tabLoading = false,
  documentUrl = "",
  hasChatShell = false,
  hasCandidateList = false,
  unreadFilterActive = false,
} = {}) {
  const page = inspectBossReplyChatPageReadiness({
    tabUrl,
    tabLoading,
    documentUrl,
    hasChatShell,
  });
  const candidateListPresent = hasCandidateList === true;
  const unreadFilterReady = unreadFilterActive === true;
  return {
    ...page,
    hasCandidateList: candidateListPresent,
    unreadFilterActive: unreadFilterReady,
    ready: page.ready && candidateListPresent && unreadFilterReady,
  };
}

export function inspectBossReplyConversationReadiness({
  hasConversation = false,
  activeDataId = "",
  expectedDataId = "",
} = {}) {
  const conversationPresent = hasConversation === true;
  const activeId = String(activeDataId || "");
  const expectedId = String(expectedDataId || "");
  const selectedCandidateMatched =
    !activeId || !expectedId ? null : activeId === expectedId;
  return {
    hasConversation: conversationPresent,
    activeDataId: activeId,
    expectedDataId: expectedId,
    selectedCandidateMatched,
    ready: conversationPresent && selectedCandidateMatched !== false,
  };
}

export function inspectBossReplyAttachmentDomState({
  shellFound = false,
  buttonCount = 0,
  available = false,
  disabled = false,
} = {}) {
  if (available === true) {
    return {
      ready: true,
      found: true,
      state: "AVAILABLE",
    };
  }
  if (disabled === true || Number(buttonCount) > 0) {
    return {
      ready: true,
      found: false,
      state: "DISABLED",
    };
  }
  return {
    ready: false,
    found: false,
    state: shellFound === true ? "LOADING" : "NOT_READY",
  };
}

export function inspectBossReplyClickableDomState({
  found = false,
  visible = false,
  disabled = false,
} = {}) {
  return {
    found: found === true,
    visible: visible === true,
    disabled: disabled === true,
    ready: found === true && visible === true && disabled !== true,
  };
}

export function inspectBossReplyCommonPhraseDomState({
  triggerFound = false,
  triggerVisible = false,
  panelVisible = false,
  itemCount = 0,
  firstItemVisible = false,
  firstItemText = "",
  sendButtonFound = false,
  sendButtonVisible = false,
} = {}) {
  const phraseText = String(firstItemText || "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    triggerFound: triggerFound === true,
    triggerVisible: triggerVisible === true,
    panelVisible: panelVisible === true,
    itemCount: Math.max(0, Math.floor(Number(itemCount) || 0)),
    firstItemVisible: firstItemVisible === true,
    firstItemText: phraseText,
    sendButtonFound: sendButtonFound === true,
    sendButtonVisible: sendButtonVisible === true,
    ready:
      panelVisible === true &&
      firstItemVisible === true &&
      Boolean(phraseText),
  };
}

export function inspectBossOnlineResumeDomState({
  found = false,
  visible = false,
  disabled = false,
  dialogVisible = false,
  contentVisible = false,
  loading = false,
} = {}) {
  const buttonFound = found === true;
  const buttonVisible = visible === true;
  const buttonDisabled = disabled === true;
  const dialogShown = dialogVisible === true;
  const contentShown = contentVisible === true;
  const dialogLoading = loading === true;
  return {
    found: buttonFound,
    visible: buttonVisible,
    disabled: buttonDisabled,
    available: buttonFound && buttonVisible && !buttonDisabled,
    dialogVisible: dialogShown,
    contentVisible: contentShown,
    loading: dialogLoading,
    ready: dialogShown && contentShown && !dialogLoading,
  };
}

export function inspectBossReplyToolbarActionDomState({
  found = false,
  state = "",
} = {}) {
  const actionState = String(state || "").toUpperCase();
  return {
    found: found === true,
    state: actionState,
    available: found === true && actionState === "AVAILABLE",
  };
}

export function resolveOnlineResumeScrollProgress(before = {}, after = {}, requestedDeltaY = 1) {
  const beforeTargets = Array.isArray(before?.targets) ? before.targets : [];
  const afterTargets = Array.isArray(after?.targets) ? after.targets : [];
  const beforeOffsets = new Map(
    beforeTargets.map((target) => [
      String(target?.key || ""),
      target?.scrollTop,
    ])
  );
  const direction = Math.sign(requestedDeltaY);
  const aligned = [];
  const reversed = [];
  for (const target of afterTargets) {
    const key = String(target?.key || "");
    const from = beforeOffsets.get(key);
    const to = target?.scrollTop;
    if (!key || !Number.isFinite(from) || !Number.isFinite(to)) continue;
    const delta = to - from;
    if (Math.abs(delta) < 1) continue;
    const changes = Math.sign(delta) === direction ? aligned : reversed;
    changes.push({ key, from, to, delta });
  }
  return {
    scrolled: aligned.length > 0,
    // 日志展示首个同向位移，只有反向变化时仍保留实测值。
    changedTargets: aligned.concat(reversed),
  };
}

export function randomOnlineResumeDwellMs(random = Math.random) {
  const [minimum, maximum] = ONLINE_RESUME_DWELL_MS_RANGE;
  const sample = Math.max(0, Math.min(0.999999, Number(random()) || 0));
  return minimum + Math.floor(sample * (maximum - minimum + 1));
}

export async function pollBossReplyDomState({
  read,
  isReady,
  attempts = 40,
  intervalMs = 250,
  beforeAttempt = null,
  delay = null,
} = {}) {
  if (typeof read !== "function" || typeof isReady !== "function") {
    throw new TypeError("pollBossReplyDomState requires read and isReady");
  }
  const maxAttempts = Math.max(1, Number(attempts) || 1);
  const wait =
    typeof delay === "function"
      ? delay
      : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let result = null;
  let error = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (typeof beforeAttempt === "function") {
      await beforeAttempt(attempt);
    }
    try {
      result = await read(attempt);
      error = null;
    } catch (readError) {
      error = readError;
    }
    if (!error && (await isReady(result, attempt))) {
      return {
        ready: true,
        result,
        attempts: attempt,
        error: null,
      };
    }
    if (attempt < maxAttempts) {
      await wait(intervalMs);
    }
  }

  return {
    ready: false,
    result,
    attempts: maxAttempts,
    error,
  };
}

export function isFatalReplyTaskErrorCode(code) {
  return FATAL_REPLY_ERROR_CODES.includes(String(code || ""));
}

export function isReplyTaskUserStoppedErrorCode(code) {
  return String(code || "") === "BOSS_REPLY_TASK_STOPPED_USER";
}

export function stableReplyHash(value) {
  let hash = 0x811c9dc5;
  const text = String(value || "");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildMaskedReplyIdentity(rawKey) {
  const hash = stableReplyHash(rawKey);
  return {
    conversationId: `boss_conv_${hash}`,
    candidateRef: `boss_candidate_${hash}`,
  };
}

export function normalizeReplyActions(actions) {
  const requested = new Set(
    (Array.isArray(actions) ? actions : [])
      .map((action) =>
        String(action || "")
          .trim()
          .toUpperCase()
      )
      .filter(Boolean)
  );
  return REPLY_ACTIONS.filter((action) => requested.has(action));
}

export function normalizeMissingActions(candidate) {
  if (Array.isArray(candidate?.missingActions)) {
    return normalizeReplyActions(candidate.missingActions);
  }
  return [...DEFAULT_REPLY_ACTIONS];
}

export function shouldSkipReplyActionsForAttachment(attachment) {
  return attachment?.found === true || attachment?.state === "AVAILABLE";
}

export function planUnavailableAttachmentActions(
  missingActions,
  requestResumeState
) {
  const actions = normalizeReplyActions(missingActions);
  const requestResumeAvailable =
    requestResumeState?.available === true ||
    (requestResumeState?.found === true &&
      requestResumeState?.state === "AVAILABLE");
  if (!requestResumeAvailable || !actions.includes("REQUEST_RESUME")) {
    return { actions, skippedActions: [] };
  }
  return {
    actions: actions.filter((action) => action !== "REPLY_MESSAGE"),
    skippedActions: actions.includes("REPLY_MESSAGE") ? ["REPLY_MESSAGE"] : [],
  };
}

export function resolveReplyToolbarAvailabilityWaitMs({
  actionType = "",
  previousActionType = "",
} = {}) {
  return String(actionType || "").toUpperCase() === "REQUEST_RESUME" &&
    String(previousActionType || "").toUpperCase() === "REPLY_MESSAGE"
    ? REPLY_POST_MESSAGE_TOOLBAR_READY_MS
    : 0;
}

export function buildDirectResumeSkippedReplyAction() {
  return {
    status: "SKIPPED",
    errorCode: "REQUEST_RESUME_AVAILABLE",
    errorMessage: "求简历可直接操作，跳过固定回复文案",
  };
}

export function isReplyFollowUpClosed(candidate) {
  return (
    String(candidate?.candidateSource || "").toUpperCase() ===
    REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED
  );
}

export function isReplyPlanRecoverableStopCode(lastErrorCode = "") {
  return ["CLIENT_CLOSED", "TASK_LEASE_LOST", "SESSION_SUPERSEDED"].includes(
    String(lastErrorCode || "").toUpperCase()
  );
}

export function isReplyPlanManuallyTriggerable(planStatus, lastErrorCode = "") {
  const status = String(planStatus || "").toUpperCase();
  return (
    ["COMPLETED", "REPLY_WAITING"].includes(status) ||
    (status === "STOPPED" && isReplyPlanRecoverableStopCode(lastErrorCode))
  );
}

export function isReplyPlanStoppable(planStatus) {
  return String(planStatus || "").toUpperCase() === "REPLY_RUNNING";
}

export function shouldProcessReplyCandidate(candidate) {
  return (
    Boolean(candidate?.conversationId) && !isReplyFollowUpClosed(candidate)
  );
}

export function sortReplyCandidatesForProcessing(candidates) {
  const priority = {
    [REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE]: 0,
    [REPLY_CANDIDATE_SOURCE.NEW_UNREAD]: 1,
    [REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED]: 2,
  };
  return (Array.isArray(candidates) ? candidates : [])
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) => {
      const leftPriority =
        priority[String(left.candidate?.candidateSource || "")] ??
        priority.NEW_UNREAD;
      const rightPriority =
        priority[String(right.candidate?.candidateSource || "")] ??
        priority.NEW_UNREAD;
      return leftPriority - rightPriority || left.index - right.index;
    })
    .map(({ candidate }) => candidate);
}

export function summarizeReplyCandidateClassifications(candidates) {
  const list = Array.isArray(candidates) ? candidates : [];
  const followUpCount = list.filter(
    (candidate) =>
      candidate?.candidateSource === REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE
  ).length;
  const newUnreadCount = list.filter(
    (candidate) =>
      candidate?.candidateSource === REPLY_CANDIDATE_SOURCE.NEW_UNREAD
  ).length;
  const closedCount = list.filter(
    (candidate) =>
      candidate?.candidateSource === REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED
  ).length;
  return {
    classifiedCount: list.length,
    followUpCount,
    newUnreadCount,
    closedCount,
    executionCandidateCount: followUpCount + newUnreadCount,
  };
}

export function accumulateReplyCandidateClassificationSummary(total, current) {
  const fields = [
    "classifiedCount",
    "followUpCount",
    "newUnreadCount",
    "closedCount",
    "executionCandidateCount",
  ];
  return Object.fromEntries(
    fields.map((field) => [
      field,
      Number(total?.[field] || 0) + Number(current?.[field] || 0),
    ])
  );
}

export function mergeReplyCandidateClassifications(
  scannedCandidates,
  classifications
) {
  const sourceByConversation = new Map();
  for (const classification of Array.isArray(classifications)
    ? classifications
    : []) {
    const conversationId = String(classification?.conversationId || "");
    if (!conversationId) continue;
    sourceByConversation.set(conversationId, {
      candidateSource: String(
        classification?.candidateSource || ""
      ).toUpperCase(),
      locatorHash: String(classification?.locatorHash || ""),
    });
  }
  return (Array.isArray(scannedCandidates) ? scannedCandidates : []).map(
    (candidate) => {
      const classification = sourceByConversation.get(
        String(candidate?.conversationId || "")
      );
      const candidateSource = [
        REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE,
        REPLY_CANDIDATE_SOURCE.NEW_UNREAD,
        REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED,
      ].includes(classification?.candidateSource)
        ? classification.candidateSource
        : REPLY_CANDIDATE_SOURCE.NEW_UNREAD;
      return {
        ...candidate,
        candidateSource,
        locatorHash:
          classification?.locatorHash || candidate?.locatorHash || "",
      };
    }
  );
}

export function bossUidFromConversationDataId(dataId) {
  const value = String(dataId || "").trim();
  if (!value) return "";
  const separator = value.indexOf("-");
  return separator > 0 ? value.slice(0, separator) : value;
}

export function extractBossGeekInfo(bodyJson) {
  if (!bodyJson || typeof bodyJson !== "object") return null;
  if (Number(bodyJson.code) !== 0 && bodyJson.code != null) return null;
  const data = bodyJson?.zpData?.data || bodyJson?.data?.zpData?.data || null;
  if (!data || typeof data !== "object") return null;
  return {
    uid: String(data.uid || ""),
    jobId: String(data.jobId || ""),
    toPositionId: String(data.toPositionId || ""),
    relationType: data.relationType ?? null,
    resumeVisible: data.resumeVisible ?? null,
    bothTalked: data.bothTalked ?? null,
  };
}

export function validateBossGeekInfo(bodyJson, expected = {}) {
  const info = extractBossGeekInfo(bodyJson);
  if (!info) {
    return {
      ok: false,
      code: "BOSS_GEEK_INFO_INVALID",
      message: "BOSS 候选人信息接口未返回有效数据",
    };
  }
  const expectedUid = String(expected.uid || "").trim();
  if (!expectedUid || !info.uid || info.uid !== expectedUid) {
    return {
      ok: false,
      code: "BOSS_GEEK_INFO_UID_MISMATCH",
      message: `BOSS 候选人身份不一致 expected=${expectedUid || "-"} actual=${
        info.uid || "-"
      }`,
    };
  }
  const expectedJobId = String(expected.jobId || "").trim();
  const expectedExternalJobId = String(expected.externalJobId || "").trim();
  const jobMatched =
    (!expectedJobId && !expectedExternalJobId) ||
    (Boolean(expectedJobId) && info.jobId === expectedJobId) ||
    (Boolean(expectedExternalJobId) &&
      info.toPositionId === expectedExternalJobId);
  if (!jobMatched) {
    return {
      ok: false,
      code: "BOSS_GEEK_INFO_JOB_MISMATCH",
      message: [
        "BOSS 候选人职位不一致",
        `expectedJobId=${expectedJobId || "-"}`,
        `expectedExternalJobId=${expectedExternalJobId || "-"}`,
        `actualJobId=${info.jobId || "-"}`,
        `actualToPositionId=${info.toPositionId || "-"}`,
      ].join(" "),
    };
  }
  return { ok: true, info };
}

export function buildReplyAttachmentSkippedAction(
  reason = "候选人已有可截图附件"
) {
  return {
    status: "SKIPPED",
    errorCode: "ATTACHMENT_AVAILABLE",
    errorMessage: `${reason}，跳过前置动作`,
  };
}

export function buildReplyActionKey({
  channelAccountId,
  externalCompanyId,
  conversationId,
  actionType,
}) {
  return [
    "reply",
    channelAccountId || "unknown-account",
    externalCompanyId || "unknown-company",
    conversationId,
    actionType,
  ].join(":");
}

export function createReplyAttemptKey({
  taskId,
  taskChannelId,
  conversationId,
  actionType,
  attemptNo,
}) {
  return [
    "reply-attempt",
    taskId,
    taskChannelId,
    conversationId,
    actionType,
    attemptNo,
  ].join(":");
}

export function createReplyRunNonce({
  taskId,
  now = Date.now,
  random = Math.random,
}) {
  const timestamp = Number(now()).toString(36);
  const entropy = Math.floor(
    Math.abs(Number(random()) || 0) * 0x100000000
  ).toString(36);
  return `${taskId || "task"}:${timestamp}:${entropy}`;
}

export function buildReplyActionIdempotencyKey({
  channelAccountId,
  externalCompanyId,
  taskId,
  taskChannelId,
  conversationId,
  actionType,
  attemptNo,
}) {
  if (actionType === "REPLY_MESSAGE") {
    return buildReplyActionKey({
      channelAccountId,
      externalCompanyId,
      conversationId,
      actionType,
    });
  }
  return createReplyAttemptKey({
    taskId,
    taskChannelId,
    conversationId,
    actionType,
    attemptNo,
  });
}

export function buildReplyTaskIdentity(context, session) {
  return {
    taskId: Number(context?.taskId),
    taskChannelId: Number(context?.taskChannelId),
    taskType: "REPLY",
    clientSessionId: String(
      context?.clientSessionId || session?.clientSessionId || ""
    ),
    sessionEpoch: Number(context?.sessionEpoch || session?.sessionEpoch || 0),
    taskLeaseEpoch: Number(
      context?.taskLeaseEpoch || session?.currentTaskLeaseEpoch || 0
    ),
  };
}

// suspendTasks 在进入休眠时将代次加一。迟到的清理只能停止前一代已经接收的租约。
export function isReplyLeaseInterruptedBySuspend(identity, suspendGeneration) {
  return isReplyTaskIdentityValid(identity) && identity.powerGeneration + 1 === suspendGeneration;
}

export function isReplyTaskIdentityValid(identity) {
  return Boolean(
    Number.isFinite(identity?.taskId) &&
      identity.taskId > 0 &&
      Number.isFinite(identity?.taskChannelId) &&
      identity.taskChannelId > 0 &&
      identity.clientSessionId &&
      identity.sessionEpoch > 0 &&
      identity.taskLeaseEpoch > 0
  );
}

export function isReplyTaskLeaseActive(session, taskId, taskLeaseEpoch) {
  if (!session || !taskId || !taskLeaseEpoch) return false;
  if (String(session.currentTaskId || "") !== String(taskId)) return false;
  if (Number(session.currentTaskLeaseEpoch) !== Number(taskLeaseEpoch))
    return false;
  return ["ACTIVE", ""].includes(String(session.taskLeaseState || "ACTIVE"));
}

export function buildReplyCandidatePayload(
  identity,
  conversation,
  actionType,
  result = {}
) {
  return {
    ...identity,
    conversationId: conversation.conversationId,
    candidateRef: conversation.candidateRef,
    actionType,
    status: result.status || "FAILED",
    idempotencyKey: result.idempotencyKey,
    externalMessageId: result.externalMessageId || null,
    errorCode: result.errorCode || null,
    errorMessage: result.errorMessage || null,
    occurredAt: result.occurredAt || new Date().toISOString(),
  };
}

export function buildReplyTaskFinishPayload(identity, status, error = null) {
  return {
    ...identity,
    status,
    errorCode: error?.code || null,
    errorMessage: error?.message || null,
  };
}

export function buildReplyScanPayload(
  identity,
  candidates,
  occurredAt = new Date().toISOString()
) {
  return {
    ...identity,
    occurredAt,
    candidates: (Array.isArray(candidates) ? candidates : []).map(
      (candidate) => {
        const payload = {
          conversationId: candidate.conversationId,
          candidateRef: candidate.candidateRef,
          unread: candidate.unread !== false,
          hasAttachment: candidate.hasAttachment === true,
        };
        for (const field of [
          "locatorHash",
          "legacyConversationId",
          "legacyCandidateRef",
        ]) {
          if (candidate?.[field]) payload[field] = String(candidate[field]);
        }
        return payload;
      }
    ),
  };
}
