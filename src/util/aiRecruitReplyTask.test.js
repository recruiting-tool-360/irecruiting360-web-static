import assert from "node:assert/strict";
import test from "node:test";
import {
  accumulateReplyCandidateClassificationSummary,
  BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR,
  BOSS_REPLY_ATTACHMENT_SHELL_SELECTOR,
  BOSS_REPLY_CHAT_PAGE_NOT_READY,
  BOSS_REPLY_COMMON_PHRASE_NOT_READY,
  buildReplyActionIdempotencyKey,
  buildReplyActionKey,
  buildReplyCandidatePayload,
  buildReplyTaskFinishPayload,
  buildMaskedReplyIdentity,
  buildReplyScanPayload,
  buildReplyAttachmentSkippedAction,
  bossUidFromConversationDataId,
  createReplyRunNonce,
  DEFAULT_REPLY_MESSAGE,
  extractBossGeekInfo,
  isReplyFollowUpClosed,
  isReplyPlanManuallyTriggerable,
  isReplyPlanRecoverableStopCode,
  isReplyPlanStoppable,
  isReplyTaskIdentityValid,
  isReplyLeaseInterruptedBySuspend,
  isReplyTaskLeaseActive,
  isFatalReplyTaskErrorCode,
  isReplyTaskUserStoppedErrorCode,
  isBossReplyChatPageUrl,
  inspectBossReplyAttachmentDomState,
  inspectBossReplyCandidateListReadiness,
  inspectBossReplyChatPageReadiness,
  inspectBossReplyClickableDomState,
  inspectBossReplyCommonPhraseDomState,
  inspectBossReplyConversationReadiness,
  inspectBossReplyToolbarActionDomState,
  inspectBossOnlineResumeDomState,
  mergeReplyCandidateClassifications,
  normalizeMissingActions,
  normalizeReplyActions,
  normalizeReplyScanMaxCandidates,
  pollBossReplyDomState,
  pickReplyMessage,
  randomOnlineResumeDwellMs,
  resolveReplyToolbarAvailabilityWaitMs,
  resolveOnlineResumeScrollProgress,
  REPLY_MESSAGE_POOL,
  REPLY_CANDIDATE_SOURCE,
  REPLY_SCAN_MAX_CANDIDATES,
  ONLINE_RESUME_DWELL_MS_RANGE,
  shouldProcessReplyCandidate,
  shouldSkipReplyActionsForAttachment,
  planUnavailableAttachmentActions,
  buildDirectResumeSkippedReplyAction,
  sortReplyCandidatesForProcessing,
  summarizeReplyCandidateClassifications,
  validateBossGeekInfo,
  stableReplyHash,
} from "./aiRecruitReplyTask.js";

const identity = {
  taskId: 91,
  taskChannelId: 101,
  taskType: "REPLY",
  clientSessionId: "session-1",
  sessionEpoch: 3,
  taskLeaseEpoch: 7,
};

test("reply scanning caps every job at 100 candidates", () => {
  assert.equal(REPLY_SCAN_MAX_CANDIDATES, 100);
  assert.equal(normalizeReplyScanMaxCandidates(undefined), 100);
  assert.equal(normalizeReplyScanMaxCandidates(50), 50);
  assert.equal(normalizeReplyScanMaxCandidates(100), 100);
  assert.equal(normalizeReplyScanMaxCandidates(500), 100);
});

test("reply message pool is unique and selected when the message is sent", () => {
  assert.equal(REPLY_MESSAGE_POOL.length, 20);
  assert.equal(new Set(REPLY_MESSAGE_POOL).size, REPLY_MESSAGE_POOL.length);
  assert.equal(
    REPLY_MESSAGE_POOL.every(
      (message) => message === message.trim() && message.length > 0
    ),
    true
  );
  assert.equal(pickReplyMessage({ random: () => 0 }), REPLY_MESSAGE_POOL[0]);
  assert.equal(
    pickReplyMessage({ random: () => 0.999999 }),
    REPLY_MESSAGE_POOL[REPLY_MESSAGE_POOL.length - 1]
  );
  assert.equal(
    pickReplyMessage({
      configuredMessage: DEFAULT_REPLY_MESSAGE,
      random: () => 0.5,
    }),
    REPLY_MESSAGE_POOL[Math.floor(REPLY_MESSAGE_POOL.length / 2)]
  );
  assert.equal(
    pickReplyMessage({ configuredMessage: "  自定义文案  ", random: () => 0 }),
    "自定义文案"
  );
});

test("reply actions keep protocol order and reject unknown values", () => {
  assert.deepEqual(
    normalizeReplyActions(["EXCHANGE_WECHAT", "REPLY_MESSAGE", "UNKNOWN"]),
    ["REPLY_MESSAGE", "EXCHANGE_WECHAT"]
  );
  assert.deepEqual(normalizeMissingActions({}), [
    "REPLY_MESSAGE",
    "REQUEST_RESUME",
  ]);
});

test("available attachment takes precedence over missing reply actions", () => {
  assert.equal(
    shouldSkipReplyActionsForAttachment({ found: true, state: "AVAILABLE" }),
    true
  );
  assert.equal(
    shouldSkipReplyActionsForAttachment({ found: false, state: "DISABLED" }),
    false
  );
  assert.deepEqual(buildReplyAttachmentSkippedAction(), {
    status: "SKIPPED",
    errorCode: "ATTACHMENT_AVAILABLE",
    errorMessage: "候选人已有可截图附件，跳过前置动作",
  });
});

test("online resume requires a clickable button and loaded dialog content", () => {
  assert.deepEqual(
    inspectBossOnlineResumeDomState({
      found: true,
      visible: true,
      dialogVisible: true,
      contentVisible: true,
    }),
    {
      found: true,
      visible: true,
      disabled: false,
      available: true,
      dialogVisible: true,
      contentVisible: true,
      loading: false,
      ready: true,
    }
  );
  assert.equal(
    inspectBossOnlineResumeDomState({
      found: true,
      visible: true,
      dialogVisible: true,
      contentVisible: true,
      loading: true,
    }).ready,
    false
  );
  assert.equal(
    inspectBossOnlineResumeDomState({
      found: true,
      visible: true,
      disabled: true,
    }).available,
    false
  );
});

test("online resume dwell stays within four to eight seconds", () => {
  assert.deepEqual(ONLINE_RESUME_DWELL_MS_RANGE, [4000, 8000]);
  assert.equal(randomOnlineResumeDwellMs(() => 0), 4000);
  assert.equal(randomOnlineResumeDwellMs(() => 0.999999), 8000);
  assert.equal(randomOnlineResumeDwellMs(() => Number.NaN), 4000);
});

test("online resume scroll requires verified scroll position progress", () => {
  assert.deepEqual(
    resolveOnlineResumeScrollProgress(
      {
        targets: [
          { key: "document:0", scrollTop: 0 },
          { key: "document/iframe-0:1", scrollTop: 120 },
        ],
      },
      {
        targets: [
          { key: "document:0", scrollTop: 0 },
          { key: "document/iframe-0:1", scrollTop: 460 },
        ],
      }
    ),
    {
      scrolled: true,
      changedTargets: [
        {
          key: "document/iframe-0:1",
          from: 120,
          to: 460,
          delta: 340,
        },
      ],
    }
  );
  assert.deepEqual(
    resolveOnlineResumeScrollProgress(
      { targets: [{ key: "document:0", scrollTop: 20 }] },
      { targets: [{ key: "document:0", scrollTop: 20 }] }
    ),
    { scrolled: false, changedTargets: [] }
  );
});

test("在线简历只接受同一容器沿请求方向至少 1 像素的位移", () => {
  const state = (outer, inner) => ({
    targets: [
      { key: "outer", scrollTop: outer },
      { key: "inner", scrollTop: inner },
    ],
  });
  const before = state(120, 20);
  const after = state(80, 20.5);
  assert.equal(resolveOnlineResumeScrollProgress(before, after, 320).scrolled, false);
  assert.equal(resolveOnlineResumeScrollProgress(before, after, -320).scrolled, true);
  const mixed = resolveOnlineResumeScrollProgress(before, state(80, 21), 320);
  assert.equal(mixed.scrolled, true);
  assert.deepEqual(mixed.changedTargets.map(target => target.delta), [1, -40]);
});

test("request-resume toolbar waits for an available action state", () => {
  assert.deepEqual(
    inspectBossReplyToolbarActionDomState({
      found: false,
      state: "UNAVAILABLE",
    }),
    {
      found: false,
      state: "UNAVAILABLE",
      available: false,
    }
  );
  assert.deepEqual(
    inspectBossReplyToolbarActionDomState({
      found: true,
      state: "AVAILABLE",
    }),
    {
      found: true,
      state: "AVAILABLE",
      available: true,
    }
  );
});

test("available request-resume action skips the fixed reply message", () => {
  assert.deepEqual(
    planUnavailableAttachmentActions(["REPLY_MESSAGE", "REQUEST_RESUME"], {
      found: true,
      state: "AVAILABLE",
      available: true,
    }),
    {
      actions: ["REQUEST_RESUME"],
      skippedActions: ["REPLY_MESSAGE"],
    }
  );
  assert.deepEqual(buildDirectResumeSkippedReplyAction(), {
    status: "SKIPPED",
    errorCode: "REQUEST_RESUME_AVAILABLE",
    errorMessage: "求简历可直接操作，跳过固定回复文案",
  });
});

test("only a request-resume action after the fixed message waits for toolbar refresh", () => {
  assert.equal(
    resolveReplyToolbarAvailabilityWaitMs({
      actionType: "REQUEST_RESUME",
      previousActionType: "REPLY_MESSAGE",
    }),
    6000
  );
  assert.equal(
    resolveReplyToolbarAvailabilityWaitMs({
      actionType: "REQUEST_RESUME",
      previousActionType: "",
    }),
    0
  );
  assert.equal(
    resolveReplyToolbarAvailabilityWaitMs({
      actionType: "EXCHANGE_PHONE",
      previousActionType: "REPLY_MESSAGE",
    }),
    0
  );
});

test("unavailable request-resume keeps fixed reply before retrying request resume", () => {
  assert.deepEqual(
    planUnavailableAttachmentActions(["REPLY_MESSAGE", "REQUEST_RESUME"], {
      found: true,
      state: "UNAVAILABLE",
      available: false,
    }),
    {
      actions: ["REPLY_MESSAGE", "REQUEST_RESUME"],
      skippedActions: [],
    }
  );
});

test("reply task identity requires task and client lease context", () => {
  assert.equal(isReplyTaskIdentityValid(identity), true);
  assert.equal(
    isReplyTaskIdentityValid({ ...identity, taskLeaseEpoch: 0 }),
    false
  );
  assert.equal(
    isReplyTaskIdentityValid({ ...identity, sessionEpoch: 0 }),
    false
  );
});

test("reply lease must match current task and epoch", () => {
  assert.equal(
    isReplyTaskLeaseActive(
      {
        currentTaskId: 91,
        currentTaskLeaseEpoch: 7,
        taskLeaseState: "ACTIVE",
      },
      91,
      7
    ),
    true
  );
  assert.equal(
    isReplyTaskLeaseActive(
      {
        currentTaskId: 91,
        currentTaskLeaseEpoch: 7,
        taskLeaseState: "LOST",
      },
      91,
      7
    ),
    false
  );
});

test("reply entitlement exhaustion stops the current position as a fatal error", () => {
  assert.equal(isFatalReplyTaskErrorCode("BOSS_ENTITLEMENT_REQUIRED"), true);
  assert.equal(isFatalReplyTaskErrorCode(BOSS_REPLY_CHAT_PAGE_NOT_READY), true);
  assert.equal(isFatalReplyTaskErrorCode("BOSS_REPLY_TASK_STOPPED_USER"), true);
  assert.equal(
    isFatalReplyTaskErrorCode("BOSS_GEEK_INFO_LISTENER_UNAVAILABLE"),
    true
  );
  assert.equal(isFatalReplyTaskErrorCode("AUTH_EXPIRED"), true);
  assert.equal(isFatalReplyTaskErrorCode("RECRUIT_AUTH_EXPIRED"), true);
  assert.equal(isFatalReplyTaskErrorCode("BOSS_REPLY_SEND_UNCONFIRMED"), false);
  assert.equal(
    isReplyTaskUserStoppedErrorCode("BOSS_REPLY_TASK_STOPPED_USER"),
    true
  );
  assert.equal(isReplyTaskUserStoppedErrorCode("CANCELLED"), false);
});

test("reply chat readiness requires both real tab URL and document URL to match", () => {
  assert.equal(
    isBossReplyChatPageUrl("https://www.zhipin.com/web/chat/index?from=reply"),
    true
  );
  assert.equal(
    isBossReplyChatPageUrl("https://www.zhipin.com/web/chat/index/"),
    true
  );
  assert.equal(
    isBossReplyChatPageUrl("https://www.zhipin.com/web/chat/recommend?jobid=1"),
    false
  );
  assert.equal(
    isBossReplyChatPageUrl("https://www.zhipin.com.evil.test/web/chat/index"),
    false
  );

  assert.deepEqual(
    inspectBossReplyChatPageReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/index",
      tabLoading: false,
      documentUrl: "https://www.zhipin.com/web/chat/index?from=reply",
      hasChatShell: true,
    }),
    {
      tabUrlMatched: true,
      documentUrlMatched: true,
      loading: false,
      hasChatShell: true,
      ready: true,
    }
  );
  assert.equal(
    inspectBossReplyChatPageReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/recommend?jobid=1",
      documentUrl: "https://www.zhipin.com/web/chat/index",
      hasChatShell: true,
    }).ready,
    false
  );
  assert.equal(
    inspectBossReplyChatPageReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/index",
      documentUrl: "https://www.zhipin.com/web/chat/index",
      tabLoading: true,
      hasChatShell: true,
    }).ready,
    false
  );
});

test("reply candidate list readiness waits for URL, unread filter and mounted list", () => {
  const ready = inspectBossReplyCandidateListReadiness({
    tabUrl: "https://www.zhipin.com/web/chat/index",
    tabLoading: false,
    documentUrl: "https://www.zhipin.com/web/chat/index?from=reply",
    hasChatShell: true,
    hasCandidateList: true,
    unreadFilterActive: true,
  });
  assert.equal(ready.ready, true);
  assert.equal(ready.hasCandidateList, true);
  assert.equal(ready.unreadFilterActive, true);

  assert.equal(
    inspectBossReplyCandidateListReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/index",
      documentUrl: "https://www.zhipin.com/web/chat/index",
      hasChatShell: true,
      hasCandidateList: false,
      unreadFilterActive: true,
    }).ready,
    false
  );
  assert.equal(
    inspectBossReplyCandidateListReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/index",
      documentUrl: "https://www.zhipin.com/web/chat/index",
      hasChatShell: true,
      hasCandidateList: true,
      unreadFilterActive: false,
    }).ready,
    false
  );
  assert.equal(
    inspectBossReplyCandidateListReadiness({
      tabUrl: "https://www.zhipin.com/web/chat/recommend",
      documentUrl: "https://www.zhipin.com/web/chat/index",
      hasChatShell: true,
      hasCandidateList: true,
      unreadFilterActive: true,
    }).ready,
    false
  );
});

test("reply conversation waits for the selected candidate when BOSS exposes active data-id", () => {
  assert.equal(
    inspectBossReplyConversationReadiness({
      hasConversation: true,
      activeDataId: "old-candidate",
      expectedDataId: "new-candidate",
    }).ready,
    false
  );
  assert.equal(
    inspectBossReplyConversationReadiness({
      hasConversation: true,
      activeDataId: "new-candidate",
      expectedDataId: "new-candidate",
    }).ready,
    true
  );
  assert.equal(
    inspectBossReplyConversationReadiness({
      hasConversation: true,
      activeDataId: "",
      expectedDataId: "new-candidate",
    }).ready,
    true
  );
});

test("attachment DOM waits for a rendered button before returning MISSING or DISABLED", () => {
  assert.deepEqual(inspectBossReplyAttachmentDomState({ shellFound: true }), {
    ready: false,
    found: false,
    state: "LOADING",
  });
  assert.deepEqual(
    inspectBossReplyAttachmentDomState({
      shellFound: true,
      buttonCount: 1,
      disabled: true,
    }),
    {
      ready: true,
      found: false,
      state: "DISABLED",
    }
  );
  assert.deepEqual(
    inspectBossReplyAttachmentDomState({
      shellFound: true,
      buttonCount: 1,
      available: true,
    }),
    {
      ready: true,
      found: true,
      state: "AVAILABLE",
    }
  );
  assert.equal(
    inspectBossReplyClickableDomState({
      found: true,
      visible: true,
      disabled: true,
    }).ready,
    false
  );
});

test("attachment selectors cover available and disabled BOSS DOM shells", () => {
  assert.equal(
    BOSS_REPLY_ATTACHMENT_SHELL_SELECTOR,
    ".resume-file-content,.resume-btn-content"
  );
  assert.match(BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR, /\.resume-file-content/);
  assert.match(BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR, /\.resume-btn-content/);
  assert.equal(
    shouldSkipReplyActionsForAttachment(
      inspectBossReplyAttachmentDomState({
        shellFound: true,
        buttonCount: 1,
        disabled: true,
      })
    ),
    false
  );
});

test("common phrase readiness requires the visible first phrase", () => {
  assert.deepEqual(
    inspectBossReplyCommonPhraseDomState({
      triggerFound: true,
      triggerVisible: true,
      panelVisible: true,
      itemCount: 4,
      firstItemVisible: true,
      firstItemText: "  方便发一份你的简历过来吗？  ",
      sendButtonFound: true,
      sendButtonVisible: false,
    }),
    {
      triggerFound: true,
      triggerVisible: true,
      panelVisible: true,
      itemCount: 4,
      firstItemVisible: true,
      firstItemText: "方便发一份你的简历过来吗？",
      sendButtonFound: true,
      sendButtonVisible: false,
      ready: true,
    }
  );
  assert.equal(
    inspectBossReplyCommonPhraseDomState({
      triggerFound: true,
      triggerVisible: true,
      panelVisible: false,
      itemCount: 0,
    }).ready,
    false
  );
  assert.equal(
    inspectBossReplyCommonPhraseDomState({
      triggerFound: true,
      triggerVisible: true,
      panelVisible: true,
      itemCount: 1,
      firstItemVisible: true,
      firstItemText: " ",
    }).ready,
    false
  );
  assert.equal(
    isFatalReplyTaskErrorCode(BOSS_REPLY_COMMON_PHRASE_NOT_READY),
    true
  );
});

test("DOM polling retries transient reads and stops at the first ready state", async () => {
  let reads = 0;
  const result = await pollBossReplyDomState({
    attempts: 4,
    intervalMs: 0,
    delay: async () => {},
    read: async () => {
      reads += 1;
      if (reads === 1) throw new Error("DOM is remounting");
      return { ready: reads >= 3, value: reads };
    },
    isReady: (state) => state?.ready === true,
  });

  assert.equal(result.ready, true);
  assert.equal(result.attempts, 3);
  assert.equal(result.result.value, 3);
  assert.equal(reads, 3);
});

test("follow-up candidates are processed first and closed candidates are skipped", () => {
  const sorted = sortReplyCandidatesForProcessing([
    {
      conversationId: "new",
      candidateSource: REPLY_CANDIDATE_SOURCE.NEW_UNREAD,
    },
    {
      conversationId: "closed",
      candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED,
    },
    {
      conversationId: "follow",
      candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE,
    },
  ]);
  assert.deepEqual(
    sorted.map((candidate) => candidate.conversationId),
    ["follow", "new", "closed"]
  );
  assert.equal(isReplyFollowUpClosed(sorted[2]), true);
  assert.equal(shouldProcessReplyCandidate(sorted[1]), true);
  assert.equal(shouldProcessReplyCandidate(sorted[2]), false);
});

test("full classification keeps follow-ups ahead and excludes closed candidates", () => {
  const scanned = Array.from({ length: 25 }, (_, index) => ({
    conversationId: `conversation-${index + 1}`,
    candidateRef: `candidate-${index + 1}`,
    locatorHash: `locator-${index + 1}`,
  }));
  const classifications = scanned.map((candidate, index) => ({
    conversationId: candidate.conversationId,
    candidateSource:
      index === 24
        ? REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED
        : index === 23
        ? REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE
        : REPLY_CANDIDATE_SOURCE.NEW_UNREAD,
  }));

  const sorted = sortReplyCandidatesForProcessing(
    mergeReplyCandidateClassifications(scanned, classifications)
  );
  const executable = sorted.filter(shouldProcessReplyCandidate);

  assert.equal(sorted[0].conversationId, "conversation-24");
  assert.equal(sorted.at(-1).conversationId, "conversation-25");
  assert.equal(executable.length, 24);
  assert.equal(
    executable[0].candidateSource,
    REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE
  );
  assert.equal(
    executable.some(
      (candidate) =>
        candidate.candidateSource === REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED
    ),
    false
  );
});

test("missing classification falls back to new unread without dropping candidates", () => {
  const merged = mergeReplyCandidateClassifications(
    [{ conversationId: "conversation-1", candidateRef: "candidate-1" }],
    []
  );

  assert.deepEqual(merged, [
    {
      conversationId: "conversation-1",
      candidateRef: "candidate-1",
      candidateSource: REPLY_CANDIDATE_SOURCE.NEW_UNREAD,
      locatorHash: "",
    },
  ]);
});

test("classification summary separates executable and closed candidates", () => {
  assert.deepEqual(
    summarizeReplyCandidateClassifications([
      { candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE },
      { candidateSource: REPLY_CANDIDATE_SOURCE.NEW_UNREAD },
      { candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED },
    ]),
    {
      classifiedCount: 3,
      followUpCount: 1,
      newUnreadCount: 1,
      closedCount: 1,
      executionCandidateCount: 2,
    }
  );
});

test("classification summaries accumulate one candidate at a time", () => {
  const first = summarizeReplyCandidateClassifications([
    { candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_RESPONSE },
  ]);
  const second = summarizeReplyCandidateClassifications([
    { candidateSource: REPLY_CANDIDATE_SOURCE.FOLLOW_UP_CLOSED },
  ]);

  assert.deepEqual(
    accumulateReplyCandidateClassificationSummary(first, second),
    {
      classifiedCount: 2,
      followUpCount: 1,
      newUnreadCount: 0,
      closedCount: 1,
      executionCandidateCount: 1,
    }
  );
});

test("manual reply trigger can skip completed or scheduled wait plans", () => {
  assert.equal(isReplyPlanManuallyTriggerable("COMPLETED"), true);
  assert.equal(isReplyPlanManuallyTriggerable("REPLY_WAITING"), true);
  assert.equal(
    isReplyPlanManuallyTriggerable("STOPPED", "CLIENT_CLOSED"),
    true
  );
  assert.equal(
    isReplyPlanManuallyTriggerable("stopped", "client_closed"),
    true
  );
  assert.equal(
    isReplyPlanManuallyTriggerable("STOPPED", "TASK_LEASE_LOST"),
    true
  );
  assert.equal(
    isReplyPlanManuallyTriggerable("stopped", "task_lease_lost"),
    true
  );
  assert.equal(
    isReplyPlanManuallyTriggerable("STOPPED", "SESSION_SUPERSEDED"),
    true
  );
  assert.equal(
    isReplyPlanManuallyTriggerable("stopped", "session_superseded"),
    true
  );
  assert.equal(isReplyPlanManuallyTriggerable("STOPPED", "INTERRUPTED"), false);
  assert.equal(isReplyPlanManuallyTriggerable("REPLY_RUNNING"), false);
  assert.equal(isReplyPlanManuallyTriggerable("SEARCHING"), false);
  assert.equal(isReplyPlanRecoverableStopCode("CLIENT_CLOSED"), true);
  assert.equal(isReplyPlanRecoverableStopCode("task_lease_lost"), true);
  assert.equal(
    isReplyPlanRecoverableStopCode("BOSS_ENTITLEMENT_REQUIRED"),
    false
  );
});

test("only a running reply plan exposes the current-round stop action", () => {
  assert.equal(isReplyPlanStoppable("REPLY_RUNNING"), true);
  assert.equal(isReplyPlanStoppable("reply_running"), true);
  assert.equal(isReplyPlanStoppable("REPLY_WAITING"), false);
  assert.equal(isReplyPlanStoppable("COMPLETED"), false);
  assert.equal(isReplyPlanStoppable(""), false);
});

test("BOSS geek info validates raw UID prefix and current job identity", () => {
  assert.equal(bossUidFromConversationDataId("7070861-0"), "7070861");
  const body = {
    code: 0,
    zpData: {
      data: {
        uid: 7070861,
        jobId: "491721509",
        toPositionId: "7f2392448ed78b4a03173N-8FVJZ",
      },
    },
  };
  assert.deepEqual(extractBossGeekInfo(body), {
    uid: "7070861",
    jobId: "491721509",
    toPositionId: "7f2392448ed78b4a03173N-8FVJZ",
    relationType: null,
    resumeVisible: null,
    bothTalked: null,
  });
  assert.deepEqual(
    validateBossGeekInfo(body, {
      uid: "7070861",
      jobId: "491721509",
      externalJobId: "7f2392448ed78b4a03173N-8FVJZ",
    }),
    { ok: true, info: extractBossGeekInfo(body) }
  );
  assert.equal(
    validateBossGeekInfo(body, { uid: "7070862", jobId: "491721509" }).code,
    "BOSS_GEEK_INFO_UID_MISMATCH"
  );
  assert.equal(
    validateBossGeekInfo(body, { uid: "7070861", jobId: "999" }).code,
    "BOSS_GEEK_INFO_JOB_MISMATCH"
  );
});

test("scan and action payloads contain context without candidate names", () => {
  const scan = buildReplyScanPayload(identity, [
    {
      conversationId: "conversation-1",
      candidateRef: "candidate-masked",
      unread: true,
      hasAttachment: false,
      locatorHash: "locator-hash",
      legacyConversationId: "legacy-conversation",
      legacyCandidateRef: "legacy-candidate",
      uid: "raw-uid",
      dataId: "raw-uid-0",
      candidateName: "must-not-leak",
    },
  ]);
  assert.equal(scan.taskLeaseEpoch, 7);
  assert.equal(scan.candidates[0].candidateName, undefined);
  assert.equal(scan.candidates[0].uid, undefined);
  assert.equal(scan.candidates[0].dataId, undefined);
  assert.equal(scan.candidates[0].locatorHash, "locator-hash");
  assert.equal(scan.candidates[0].legacyConversationId, "legacy-conversation");
  assert.equal(scan.candidates[0].legacyCandidateRef, "legacy-candidate");

  const action = buildReplyCandidatePayload(
    identity,
    scan.candidates[0],
    "REPLY_MESSAGE",
    {
      status: "SUCCESS",
      idempotencyKey: "message-key",
    }
  );
  assert.equal(action.taskType, "REPLY");
  assert.equal(action.conversationId, "conversation-1");
  assert.equal(action.candidateRef, "candidate-masked");
});

test("reply finish payload carries client session and task lease context", () => {
  const finish = buildReplyTaskFinishPayload(identity, "FAILED", {
    code: "BOSS_REPLY_TASK_LEASE_LOST",
    message: "回复任务租约已失效",
  });
  assert.equal(finish.taskType, "REPLY");
  assert.equal(finish.clientSessionId, "session-1");
  assert.equal(finish.sessionEpoch, 3);
  assert.equal(finish.taskLeaseEpoch, 7);
  assert.equal(finish.status, "FAILED");
  assert.equal(finish.errorCode, "BOSS_REPLY_TASK_LEASE_LOST");
});

test("reply action key is stable", () => {
  assert.equal(
    buildReplyActionKey({
      channelAccountId: "channel-account-1",
      externalCompanyId: "company-1",
      conversationId: "conversation-1",
      actionType: "REPLY_MESSAGE",
    }),
    "reply:channel-account-1:company-1:conversation-1:REPLY_MESSAGE"
  );
});

test("fixed reply message key is permanent while retriable actions use run attempts", () => {
  const base = {
    channelAccountId: "channel-account-1",
    externalCompanyId: "company-1",
    taskId: 91,
    taskChannelId: 101,
    conversationId: "conversation-1",
    actionType: "REPLY_MESSAGE",
  };
  assert.equal(
    buildReplyActionIdempotencyKey({ ...base, attemptNo: "run-1" }),
    buildReplyActionIdempotencyKey({ ...base, attemptNo: "run-2" })
  );
  assert.notEqual(
    buildReplyActionIdempotencyKey({
      ...base,
      actionType: "REQUEST_RESUME",
      attemptNo: "run-1",
    }),
    buildReplyActionIdempotencyKey({
      ...base,
      actionType: "REQUEST_RESUME",
      attemptNo: "run-2",
    })
  );
});

test("reply run nonce is deterministic with injected clock and random source", () => {
  const first = createReplyRunNonce({
    taskId: 91,
    now: () => 1000,
    random: () => 0.25,
  });
  const second = createReplyRunNonce({
    taskId: 91,
    now: () => 1000,
    random: () => 0.25,
  });
  const nextRun = createReplyRunNonce({
    taskId: 91,
    now: () => 2000,
    random: () => 0.25,
  });
  assert.equal(first, second);
  assert.notEqual(first, nextRun);
});

test("masked reply identity is stable and does not contain the raw key", () => {
  const rawKey = "candidate-name-and-geek-id";
  const first = buildMaskedReplyIdentity(rawKey);
  const second = buildMaskedReplyIdentity(rawKey);
  assert.deepEqual(first, second);
  assert.equal(stableReplyHash(rawKey), stableReplyHash(rawKey));
  assert.equal(first.conversationId.includes(rawKey), false);
  assert.equal(first.candidateRef.includes(rawKey), false);
});

test("休眠只停止上一代正在执行的精确回复租约，空闲与唤醒后同任务号均跳过", () => {
  const running = { taskId: 1983, taskChannelId: 2559, clientSessionId: "old", sessionEpoch: 1,
    taskLeaseEpoch: 6, powerGeneration: 0 };
  assert.equal(isReplyLeaseInterruptedBySuspend(null, 1), false);
  assert.equal(isReplyLeaseInterruptedBySuspend({ ...running, taskLeaseEpoch: 0 }, 1), false);
  assert.equal(isReplyLeaseInterruptedBySuspend(running, 1), true);
  assert.equal(isReplyLeaseInterruptedBySuspend({
    ...running, clientSessionId: "new", sessionEpoch: 2, taskLeaseEpoch: 7, powerGeneration: 1
  }, 1), false);
});
