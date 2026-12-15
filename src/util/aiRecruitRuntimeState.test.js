import assert from "node:assert/strict";
import test from "node:test";
import {
  deriveAiRecruitRuntime,
  mergeReplyCandidate,
  normalizeDayPlanPositionQueue,
  normalizeReplyActionState,
  patchReplyCandidateAction,
  replyCandidateKey,
  replyCandidateRetryPolicy,
  replyActionDefinitions,
  shortCandidateLabel
} from "./aiRecruitRuntimeState.js";

test("runtime derives day plan, stop reason and masked candidates", () => {
  const candidate = mergeReplyCandidate(
    null,
    {
      replyTaskCandidateId: 301,
      conversationId: "boss_conv_123456789",
      candidateRef: "boss_candidate_abcdef123",
      jobName: "前端开发",
      resultStatus: "WAITING_ATTACHMENT",
      actionState: {
        message: { status: "SUCCESS" },
        requestResume: { status: "FAILED", errorMessage: "按钮未找到" }
      },
      attachmentStatus: "SCORED",
      score: 82,
      scoreLine: 75,
      scorePass: true,
      importStatus: "SUCCESS"
    },
    { taskId: 91, taskChannelId: 101 }
  );

  const runtime = deriveAiRecruitRuntime({
    client: {
      connectionState: "ONLINE",
      state: "RUNNING",
      channelLoginState: "LOGGED_IN",
      currentTaskId: 91,
      replyTaskState: "IDLE"
    },
    dayPlan: {
      businessDate: "2026-11-23",
      status: "REPLY_RUNNING",
      currentReplyTaskId: "91",
      lastErrorCode: ""
    },
    lastTaskEvent: {
      commandType: "TASK_CONTEXT",
      context: { jobContext: { jobName: "前端开发" } },
      step: { stepName: "扫描当前 BOSS 职位未读会话" }
    },
    replyCandidates: { [replyCandidateKey(candidate)]: candidate }
  });

  assert.equal(runtime.primaryLabel, "回复任务执行中");
  assert.equal(runtime.bossLabel, "BOSS 已登录");
  assert.equal(runtime.currentJobName, "前端开发");
  assert.equal(runtime.replies.total, 1);
  assert.equal(runtime.replies.processed, 1);
  assert.equal(runtime.replies.completed, 1);
  assert.equal(runtime.candidates[0].label, "候选人 abcdef12");
  assert.equal(runtime.candidates[0].statusLabel, "附件已导入");
});

test("action state and failure retry policy distinguish retry from manual confirmation", () => {
  const normalized = normalizeReplyActionState({
    message: { status: "success" },
    replyActions: {
      requestResume: { status: "failed", errorCode: "BUTTON_NOT_FOUND" }
    }
  });
  assert.equal(normalized.REPLY_MESSAGE.status, "SUCCESS");
  assert.equal(normalized.REQUEST_RESUME.status, "FAILED");
  assert.equal(normalized.EXCHANGE_PHONE, undefined);
  assert.equal(normalized.EXCHANGE_WECHAT, undefined);

  assert.deepEqual(
    replyActionDefinitions({
      missingActions: ["REPLY_MESSAGE", "REQUEST_RESUME"],
      actions: normalized
    }).map((action) => action.type),
    ["REPLY_MESSAGE", "REQUEST_RESUME"]
  );
  assert.deepEqual(
    replyActionDefinitions({}).map((action) => action.type),
    ["REPLY_MESSAGE", "REQUEST_RESUME"]
  );
  assert.deepEqual(
    replyActionDefinitions({
      actions: {
        REPLY_MESSAGE: { status: "SUCCESS" },
        REQUEST_RESUME: { status: "SUCCESS" },
        EXCHANGE_PHONE: { status: "FAILED" },
        EXCHANGE_WECHAT: { status: "PENDING" }
      }
    }).map((action) => action.type),
    ["REPLY_MESSAGE", "REQUEST_RESUME", "EXCHANGE_PHONE", "EXCHANGE_WECHAT"]
  );

  const retryable = patchReplyCandidateAction(
    mergeReplyCandidate(null, {
      conversationId: "boss_conv_retry",
      resultStatus: "MESSAGE_SENT"
    }),
    "REQUEST_RESUME",
    { status: "FAILED", errorMessage: "按钮未找到" }
  );
  assert.equal(replyCandidateRetryPolicy(retryable).label, "下次扫描重试");

  const pendingConfirm = mergeReplyCandidate(null, {
    conversationId: "boss_conv_confirm",
    resultStatus: "PENDING_CONFIRM",
    importStatus: "PENDING_CONFIRM"
  });
  assert.equal(replyCandidateRetryPolicy(pendingConfirm).label, "需人工确认");

  const belowLine = mergeReplyCandidate(null, {
    conversationId: "boss_conv_low_score",
    resultStatus: "SKIPPED",
    detailStatus: "SCORED",
    score: 52,
    scoreLine: 75,
    scorePass: false,
    importStatus: "SKIPPED",
    errorCode: "SCORE_BELOW_LINE"
  });
  assert.equal(replyCandidateRetryPolicy(belowLine).label, "");

  const lowScoreRuntime = deriveAiRecruitRuntime({
    replyCandidates: {
      [replyCandidateKey(belowLine)]: belowLine
    }
  });
  assert.equal(lowScoreRuntime.candidates[0].statusLabel, "分数未达标");
  assert.equal(lowScoreRuntime.candidates[0].retryPolicy.label, "");

  const skipped = mergeReplyCandidate(null, {
    conversationId: "boss_conv_skipped",
    resultStatus: "SKIPPED",
    importStatus: "SKIPPED"
  });
  assert.equal(replyCandidateRetryPolicy(skipped).label, "");
});

test("processed count comes from the active reply run when available", () => {
  const runtime = deriveAiRecruitRuntime({
    replyRun: {
      processedCount: 6
    },
    replyCandidates: {
      candidate: mergeReplyCandidate(null, {
        conversationId: "boss_conv_one",
        resultStatus: "WAITING_ATTACHMENT"
      })
    }
  });

  assert.equal(runtime.replies.processed, 6);
});

test("day plan position queue exposes current, queued and completed jobs", () => {
  const dayPlan = {
    status: "SEARCHING",
    currentHeadcountId: "102",
    positionOrder: [
      { headcountId: "101", jobName: "前端开发", status: "COMPLETED" },
      { headcountId: "102", jobName: "产品经理", status: "WAITING" },
      { headcountId: "103", jobName: "测试工程师" }
    ]
  };
  assert.deepEqual(normalizeDayPlanPositionQueue(dayPlan), [
    {
      key: "101",
      headcountId: "101",
      label: "前端开发",
      status: "COMPLETED",
      statusLabel: "已完成",
      waitingReason: "",
      errorCode: "",
      errorMessage: "",
      externalJobId: "",
      taskId: "",
      isCurrent: false
    },
    {
      key: "102",
      headcountId: "102",
      label: "产品经理",
      status: "RUNNING",
      statusLabel: "执行中",
      waitingReason: "",
      errorCode: "",
      errorMessage: "",
      externalJobId: "",
      taskId: "",
      isCurrent: true
    },
    {
      key: "103",
      headcountId: "103",
      label: "测试工程师",
      status: "QUEUED",
      statusLabel: "排队中",
      waitingReason: "",
      errorCode: "",
      errorMessage: "",
      externalJobId: "",
      taskId: "",
      isCurrent: false
    }
  ]);

  const runtime = deriveAiRecruitRuntime({
    dayPlan,
    client: { connectionState: "ONLINE", channelLoginState: "LOGGED_IN" }
  });
  assert.equal(runtime.positions.total, 3);
  assert.equal(runtime.positions.queued, 1);
  assert.equal(runtime.positions.running, 1);
  assert.equal(runtime.positions.completed, 1);
});

test("structured positions take precedence and expose partial failures", () => {
  const runtime = deriveAiRecruitRuntime({
    dayPlan: {
      status: "SEARCHING",
      positionOrder: ["101", "102", "103"],
      positions: [
        {
          headcountId: "101",
          jobName: "前端开发",
          status: "COMPLETED",
          current: false
        },
        {
          headcountId: "102",
          jobName: "产品经理",
          status: "RUNNING",
          current: true,
          waitingReason: "WAITING_FOR_PREVIOUS_JOB"
        },
        {
          headcountId: "103",
          jobName: "测试工程师",
          status: "FAILED",
          errorCode: "CHANNEL_FAILED",
          errorMessage: "BOSS 页面不可用"
        }
      ]
    },
    client: { connectionState: "ONLINE", channelLoginState: "LOGGED_IN" }
  });

  assert.equal(runtime.positionQueue.length, 3);
  assert.equal(runtime.positionQueue[1].status, "RUNNING");
  assert.equal(runtime.currentHeadcountId, "102");
  assert.equal(runtime.positionQueue[2].errorMessage, "BOSS 页面不可用");
  assert.equal(runtime.positions.failed, 1);
  assert.equal(runtime.positions.partial, true);
  assert.equal(runtime.positions.summaryLabel, "部分完成 1 / 3，失败或跳过 1");
});

test("short candidate labels never expose raw BOSS identifiers", () => {
  const label = shortCandidateLabel({
    candidateRef: "boss_candidate_0123456789abcdef"
  });
  assert.equal(label, "候选人 01234567");
  assert.equal(label.includes("boss_candidate"), false);
});

test("closed follow-up is shown as finished and keeps backend locator fields", () => {
  const candidate = mergeReplyCandidate(null, {
    replyTaskCandidateId: 401,
    conversationId: "boss_conv_follow_up",
    candidateRef: "boss_candidate_follow_up",
    candidateSource: "FOLLOW_UP_CLOSED",
    locatorHash: "locator-hash",
    followUpState: "FOLLOW_UP_CLOSED",
    followUpExpiresAt: "2026-12-31T10:00:00+08:00",
    lastFollowUpAt: "2026-12-01T10:00:00+08:00",
    followUpCount: 2,
    resultStatus: "FOLLOW_UP_CLOSED",
    missingActions: []
  });
  assert.equal(candidate.candidateSource, "FOLLOW_UP_CLOSED");
  assert.equal(candidate.locatorHash, "locator-hash");
  assert.equal(candidate.followUp.state, "FOLLOW_UP_CLOSED");
  assert.equal(candidate.followUp.followUpCount, 2);

  const runtime = deriveAiRecruitRuntime({ replyCandidates: { [candidate.key]: candidate } });
  assert.equal(runtime.candidates[0].statusLabel, "已结束回访");
  assert.equal(runtime.candidates[0].retryPolicy.label, "");
});

test("runtime uses the resident BOSS login state before channel snapshot state", () => {
  const loggedIn = deriveAiRecruitRuntime({
    client: { channelLoginState: "UNKNOWN" },
    bossLoginState: "LOGGED_IN",
    bossLoginStateKnown: true,
    bossLoginWatcherActive: true
  });
  assert.equal(loggedIn.bossLabel, "BOSS 已登录");

  const loggedOut = deriveAiRecruitRuntime({
    client: { channelLoginState: "LOGGED_IN" },
    bossLoginState: "NOT_LOGGED_IN",
    bossLoginStateKnown: true,
    bossLoginWatcherActive: true
  });
  assert.equal(loggedOut.bossLabel, "BOSS 未登录");

  const checking = deriveAiRecruitRuntime({
    client: { channelLoginState: "UNKNOWN" },
    bossLoginStateKnown: false,
    bossLoginWatcherActive: true
  });
  assert.equal(checking.bossLabel, "BOSS 登录态检测中");

  const channelFallback = deriveAiRecruitRuntime({
    client: { channelLoginState: "LOGGED_IN" },
    bossLoginStateKnown: false,
    bossLoginWatcherActive: false
  });
  assert.equal(channelFallback.bossLabel, "BOSS 已登录");
});

test("部分附件评分后保留不完整标记，再次完整采集可清除标记", () => {
  const partial = mergeReplyCandidate(null, { attachment: { fileName: "boss-reply-简历采集不完整-example.png" } });
  const scored = mergeReplyCandidate(partial, { attachment: { status: "SCORED", score: 72 } });
  assert.equal(scored.attachment.incomplete, true);
  assert.equal(scored.attachment.score, 72);
  assert.equal(mergeReplyCandidate(scored, { attachment: { incomplete: false } }).attachment.incomplete, false);
});
