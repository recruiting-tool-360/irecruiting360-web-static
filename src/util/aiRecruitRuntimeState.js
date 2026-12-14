export const REPLY_ACTION_DEFINITIONS = Object.freeze([
  { type: "REPLY_MESSAGE", field: "message", label: "回复文案" },
  { type: "REQUEST_RESUME", field: "requestResume", label: "求简历" },
  { type: "EXCHANGE_PHONE", field: "exchangePhone", label: "换电话" },
  { type: "EXCHANGE_WECHAT", field: "exchangeWechat", label: "换微信" }
]);

const DAY_PLAN_STATUS_LABELS = Object.freeze({
  CREATED: "计划已创建",
  WAITING_WINDOW: "等待执行时间",
  QUEUED: "排队中",
  SYNCING_CHANNEL_DATA: "同步渠道数据",
  SYNC_FAILED: "渠道数据同步失败",
  SEARCHING: "搜索任务执行中",
  SCANNING: "扫描候选人",
  DETAILING: "处理候选人详情",
  SCORING: "候选人评分中",
  RESTING: "任务微休息",
  SEARCH_COMPLETED: "搜索任务已完成",
  REPLY_WAITING: "等待回复任务",
  REPLY_RUNNING: "回复任务执行中",
  MANUAL_SEARCHING: "手动搜索执行中",
  COMPLETED: "今日任务已完成",
  STOPPED: "今日任务已停止",
  FAILED: "今日任务执行失败"
});

const POSITION_QUEUE_STATUS_LABELS = Object.freeze({
  QUEUED: "排队中",
  RUNNING: "执行中",
  RESTING: "休息中",
  COMPLETED: "已完成",
  STOPPED: "已停止",
  FAILED: "失败",
  SKIPPED: "已跳过"
});

const TASK_COMMAND_LABELS = Object.freeze({
  TASK_CONTEXT: "任务已接收",
  CHANNEL_CONTEXT: "渠道计划已就绪",
  STEP_COMMAND: "搜索步骤执行中",
  CHANNEL_DONE: "渠道执行完成",
  CHANNEL_FAILED: "渠道执行失败",
  TASK_DONE: "任务已完成",
  TASK_FAILED: "任务执行失败"
});

const CLIENT_STATE_LABELS = Object.freeze({
  OFFLINE: "客户端未连接",
  UNSTABLE: "客户端连接不稳定",
  CONNECTING: "客户端连接中",
  ONLINE: "客户端已连接",
  SSO_AUTHENTICATED: "已登录招聘侧",
  CHANNEL_PENDING: "等待渠道登录",
  READY: "可执行任务",
  RUNNING: "任务执行中",
  CLOSED: "客户端已关闭"
});

const ACTION_STATUS_LABELS = Object.freeze({
  PENDING: "待执行",
  RUNNING: "执行中",
  SUCCESS: "成功",
  FAILED: "失败",
  SKIPPED: "已跳过"
});

const IMPORT_STATUS_LABELS = Object.freeze({
  NOT_ATTEMPTED: "未导入",
  IMPORTING: "导入中",
  SUCCESS: "已导入",
  REPEATED: "重复候选人",
  FAILED: "导入失败",
  SKIPPED: "不导入",
  PENDING_CONFIRM: "待人工确认"
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function upper(value) {
  return text(value).toUpperCase();
}

export function normalizeReplyActionState(actionState) {
  const source = actionState && typeof actionState === "object" ? actionState : {};
  const replyActions =
    source.replyActions && typeof source.replyActions === "object"
      ? source.replyActions
      : source;

  return REPLY_ACTION_DEFINITIONS.reduce((result, definition) => {
    const action =
      source?.[definition.field] ||
      source?.[definition.type] ||
      replyActions?.[definition.field] ||
      replyActions?.[definition.type];
    if (!action || typeof action !== "object") return result;
    result[definition.type] = {
      status: upper(action?.status) || "PENDING",
      errorCode: text(action?.errorCode),
      errorMessage: text(action?.errorMessage),
      occurredAt: text(action?.sentAt || action?.completedAt || action?.occurredAt)
    };
    return result;
  }, {});
}

export function replyCandidateKey(candidate = {}) {
  return text(candidate.conversationId || candidate.candidateRef);
}

export function normalizeDayPlanPositionQueue(dayPlan = null) {
  let source =
    dayPlan?.positions ||
    dayPlan?.positionOrder ||
    dayPlan?.position_order_json ||
    [];
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      source = [];
    }
  }
  if (!Array.isArray(source)) return [];

  const currentHeadcountId = text(dayPlan?.currentHeadcountId);
  return source.map((entry, index) => {
    const item = entry && typeof entry === "object" ? entry : { headcountId: entry };
    const headcountId = text(
      item.headcountId || item.companyHeadcountId || item.id
    );
    const rawStatus = upper(
      item.status || item.taskStatus || item.executionStatus
    );
    const isCurrent =
      item.current === true ||
      (Boolean(currentHeadcountId) && headcountId === currentHeadcountId);
    const isWaiting = rawStatus === "WAITING" || rawStatus === "QUEUED";
    const status = isWaiting
      ? isCurrent
        ? "RUNNING"
        : "QUEUED"
      : rawStatus || (isCurrent ? "RUNNING" : "QUEUED");
    return {
      key: headcountId || `position-${index + 1}`,
      headcountId,
      label:
        text(
          item.jobName ||
            item.positionName ||
            item.headcountName ||
            item.title
        ) || (headcountId ? `职位 ${headcountId}` : `职位 ${index + 1}`),
      status,
      statusLabel: POSITION_QUEUE_STATUS_LABELS[status] || status || "排队中",
      waitingReason: text(item.waitingReason || item.waiting_reason),
      errorCode: text(item.errorCode || item.error_code),
      errorMessage: text(item.errorMessage || item.error_message),
      externalJobId: text(item.externalJobId || item.external_job_id),
      taskId: text(item.taskId || item.task_id),
      isCurrent
    };
  });
}

export function shortCandidateLabel(candidate = {}) {
  const candidateRef = text(candidate.candidateRef);
  const conversationId = text(candidate.conversationId);
  const raw = candidateRef || conversationId;
  if (!raw) return "候选人";
  const suffix = raw.replace(/^boss_(?:candidate|conv)_/, "").slice(0, 8);
  return `候选人 ${suffix || raw.slice(-8)}`;
}

export function normalizeReplyCandidate(candidate = {}, context = {}) {
  const attachment =
    candidate.attachment && typeof candidate.attachment === "object"
      ? candidate.attachment
      : {};
  const error =
    candidate.error ||
    (candidate.errorCode || candidate.errorMessage
      ? {
          code: text(candidate.errorCode),
          message: text(candidate.errorMessage)
        }
      : null);
  const followUp =
    candidate.followUp && typeof candidate.followUp === "object"
      ? candidate.followUp
      : {};

  return {
    key: replyCandidateKey({
      conversationId: candidate.conversationId || context.conversationId,
      candidateRef: candidate.candidateRef || context.candidateRef
    }),
    conversationId: text(candidate.conversationId || context.conversationId),
    candidateRef: text(candidate.candidateRef || context.candidateRef),
    replyTaskCandidateId:
      candidate.replyTaskCandidateId || context.replyTaskCandidateId || null,
    taskId: candidate.taskId || context.taskId || null,
    taskChannelId: candidate.taskChannelId || context.taskChannelId || null,
    jobName: text(candidate.jobName || context.jobName),
    resultStatus: text(candidate.resultStatus) || "DISCOVERED",
    candidateSource: upper(candidate.candidateSource),
    locatorHash: text(candidate.locatorHash),
    followUp: {
      state: upper(candidate.followUpState || followUp.state),
      lastFollowUpAt: text(candidate.lastFollowUpAt || followUp.lastFollowUpAt),
      followUpExpiresAt: text(
        candidate.followUpExpiresAt || followUp.followUpExpiresAt
      ),
      followUpCount: Number(candidate.followUpCount || followUp.followUpCount) || 0
    },
    missingActions: Array.isArray(candidate.missingActions)
      ? candidate.missingActions.map(upper)
      : [],
    actions: normalizeReplyActionState(candidate.actionState || candidate.actions),
    attachment: {
      status: text(
        attachment.status ||
          candidate.attachmentStatus ||
          (candidate.hasAttachment ? "DETECTED" : "NOT_RECEIVED")
      ).toUpperCase(),
      incomplete: Boolean(attachment.incomplete ?? (attachment.fileName || candidate.fileName || "").includes("boss-reply-简历采集不完整-")),
      fileName: text(attachment.fileName || candidate.fileName),
      score: attachment.score ?? candidate.score ?? null,
      scoreLine: attachment.scoreLine ?? candidate.scoreLine ?? null,
      scorePass: attachment.scorePass ?? candidate.scorePass ?? null,
      detailStatus: text(
        attachment.detailStatus || candidate.detailStatus
      ).toUpperCase(),
      importStatus: text(
        attachment.importStatus || candidate.importStatus
      ).toUpperCase(),
      errorCode: text(attachment.errorCode || candidate.errorCode),
      errorMessage: text(attachment.errorMessage || candidate.errorMessage)
    },
    error: error
      ? {
          code: text(error.code),
          message: text(error.message)
        }
      : null,
    updatedAt: candidate.updatedAt || context.updatedAt || new Date().toISOString()
  };
}

export function mergeReplyCandidate(existing, candidate = {}, context = {}) {
  const current = existing || {};
  const next = normalizeReplyCandidate(
    {
      ...current,
      ...candidate,
      attachment: {
        ...(current.attachment || {}),
        ...(candidate.attachment || {})
      }
    },
    context
  );
  if (candidate.actions || candidate.actionState) {
    next.actions = {
      ...(current.actions || {}),
      ...normalizeReplyActionState(candidate.actions || candidate.actionState)
    };
  }
  return next;
}

export function patchReplyCandidateAction(candidate, actionType, patch = {}) {
  const type = upper(actionType);
  const current = candidate?.actions?.[type] || { status: "PENDING" };
  return {
    ...(candidate || {}),
    actions: {
      ...(candidate?.actions || {}),
      [type]: {
        ...current,
        ...patch,
        status: upper(patch.status) || current.status
      }
    },
    updatedAt: new Date().toISOString()
  };
}

export function candidateNeedsManualConfirmation(candidate = {}) {
  const values = [
    candidate.resultStatus,
    candidate.attachment?.importStatus,
    candidate.error?.code,
    candidate.attachment?.errorCode
  ].map(upper);
  return values.some((value) => value.includes("PENDING_CONFIRM"));
}

export function candidateHasFailure(candidate = {}) {
  const actionFailed = Object.values(candidate.actions || {}).some(
    (action) => upper(action?.status) === "FAILED"
  );
  return Boolean(
    actionFailed ||
      candidate.error?.code ||
      upper(candidate.resultStatus) === "FAILED" ||
      upper(candidate.attachment?.importStatus) === "FAILED"
  );
}

export function replyCandidateRetryPolicy(candidate = {}) {
  if (candidateNeedsManualConfirmation(candidate)) {
    return {
      retryable: false,
      label: "需人工确认"
    };
  }
  const errorCode = upper(
    candidate.error?.code || candidate.attachment?.errorCode
  );
  if (
    errorCode === "SCORE_BELOW_LINE" ||
    upper(candidate.attachment?.importStatus) === "SKIPPED"
  ) {
    return {
      retryable: false,
      label: ""
    };
  }
  if (candidateHasFailure(candidate)) {
    return {
      retryable: true,
      label: "下次扫描重试"
    };
  }
  return {
    retryable: false,
    label: ""
  };
}

export function replyCandidateStatusLabel(candidate = {}) {
  const resultStatus = upper(candidate.resultStatus);
  const importStatus = upper(candidate.attachment?.importStatus);
  if (
    upper(candidate.candidateSource) === "FOLLOW_UP_CLOSED" ||
    resultStatus === "FOLLOW_UP_CLOSED" ||
    upper(candidate.followUp?.state) === "FOLLOW_UP_CLOSED"
  ) {
    return "已结束回访";
  }
  if (candidateNeedsManualConfirmation(candidate)) return "待人工确认";
  if (
    upper(candidate.attachment?.detailStatus) === "SCORED" &&
    candidate.attachment?.scorePass === false
  ) {
    return "分数未达标";
  }
  if (importStatus === "SUCCESS") return "附件已导入";
  if (importStatus === "REPEATED") return "重复候选人";
  if (importStatus === "SKIPPED") return "附件未导入";
  if (importStatus === "FAILED") return "附件导入失败";
  const runningAction = REPLY_ACTION_DEFINITIONS.find(
    (definition) =>
      upper(candidate.actions?.[definition.type]?.status) === "RUNNING"
  );
  if (runningAction) return `正在${runningAction.label}`;
  if (resultStatus === "WAITING_ATTACHMENT") return "等待附件";
  if (resultStatus === "MESSAGE_SENT") return "等待后续动作";
  if (resultStatus === "FAILED") return "执行失败";
  if (resultStatus === "COMPLETED") return "已完成";
  return "待处理";
}

export function stripCandidateIdentity(candidate = {}) {
  return {
    ...candidate,
    label: shortCandidateLabel(candidate),
    statusLabel: replyCandidateStatusLabel(candidate),
    retryPolicy: replyCandidateRetryPolicy(candidate)
  };
}

export function deriveAiRecruitRuntime({
  client = {},
  dayPlan = null,
  lastTaskEvent = null,
  replyCandidates = {},
  replyRun = {},
  bossLoginState = "",
  bossLoginStateKnown = false,
  bossLoginWatcherActive = false
} = {}) {
  const eventContext = lastTaskEvent?.context || {};
  const candidates = Object.values(replyCandidates || {}).map(
    stripCandidateIdentity
  );
  const failedCount = candidates.filter((candidate) =>
    candidateHasFailure(candidate)
  ).length;
  const pendingConfirmCount = candidates.filter((candidate) =>
    candidateNeedsManualConfirmation(candidate)
  ).length;
  const completedCount = candidates.filter((candidate) =>
    ["SUCCESS", "REPEATED", "SKIPPED"].includes(
      upper(candidate.attachment?.importStatus)
    )
  ).length;
  const processedCount = Math.max(
    Number(replyRun.processedCount) || 0,
    completedCount
  );
  const commandType = upper(lastTaskEvent?.commandType);
  const stoppedReason = lastTaskEvent?.error
    ? {
        code: text(
          lastTaskEvent.error.code || lastTaskEvent.error.errorCode
        ),
        message: text(
          lastTaskEvent.error.message || lastTaskEvent.error.errorMessage
        ),
        retryable: lastTaskEvent.error.retryable === true
      }
    : dayPlan?.lastErrorCode
      ? {
          code: text(dayPlan.lastErrorCode),
          message: "",
          retryable: dayPlan.retryable === true
        }
      : null;
  const firstCandidate = replyCandidates?.[
    Object.keys(replyCandidates || {})[0]
  ];
  const positionQueue = normalizeDayPlanPositionQueue(dayPlan);
  const currentQueueItem = positionQueue.find((item) =>
    item.isCurrent ||
    ["RUNNING", "SCANNING", "DETAILING", "SCORING", "RESTING"].includes(item.status)
  );
  const positionSummary = positionQueue.reduce(
    (result, item) => {
      if (item.status === "COMPLETED") result.completed += 1;
      else if (["RUNNING", "SCANNING", "DETAILING", "SCORING", "RESTING"].includes(item.status)) {
        result.running += 1;
      } else if (item.status === "QUEUED") result.queued += 1;
      else if (item.status === "SKIPPED") result.skipped += 1;
      else if (item.status === "FAILED" || item.status === "STOPPED") {
        result.failed += 1;
      }
      return result;
    },
    {
      total: positionQueue.length,
      queued: 0,
      running: 0,
      completed: 0,
      failed: 0,
      skipped: 0,
      partial: false,
      summaryLabel: ""
    }
  );
  positionSummary.partial =
    positionSummary.total > 0 &&
    positionSummary.failed + positionSummary.skipped > 0 &&
    positionSummary.completed > 0;
  positionSummary.summaryLabel = positionSummary.partial
    ? `部分完成 ${positionSummary.completed} / ${positionSummary.total}，失败或跳过 ${
        positionSummary.failed + positionSummary.skipped
      }`
    : `已完成 ${positionSummary.completed} / ${positionSummary.total}`;
  const resolvedBossLoginState = upper(bossLoginState);
  const clientBossLoginState = upper(client.channelLoginState);
  let bossLabel = "BOSS 登录态未知";
  if (bossLoginStateKnown === true && resolvedBossLoginState === "LOGGED_IN") {
    bossLabel = "BOSS 已登录";
  } else if (
    bossLoginStateKnown === true &&
    resolvedBossLoginState === "NOT_LOGGED_IN"
  ) {
    bossLabel = "BOSS 未登录";
  } else if (bossLoginWatcherActive === true) {
    bossLabel = "BOSS 登录态检测中";
  } else if (clientBossLoginState === "LOGGED_IN") {
    bossLabel = "BOSS 已登录";
  } else if (clientBossLoginState === "NOT_LOGGED_IN") {
    bossLabel = "BOSS 未登录";
  }

  return {
    primaryStatus:
      client.replyTaskState === "RUNNING"
        ? "RUNNING"
        : upper(
            dayPlan?.status ||
              client.state ||
              client.connectionState ||
              "OFFLINE"
          ),
    primaryLabel:
      client.replyTaskState === "RUNNING"
        ? "回复任务执行中"
        : DAY_PLAN_STATUS_LABELS[dayPlan?.status] ||
          CLIENT_STATE_LABELS[client.connectionState] ||
          DAY_PLAN_STATUS_LABELS[client.state] ||
          "等待任务",
    clientLabel:
      CLIENT_STATE_LABELS[client.connectionState] ||
      CLIENT_STATE_LABELS[client.state] ||
      "状态未知",
    bossLabel,
    businessDate: text(dayPlan?.businessDate),
    planLabel: DAY_PLAN_STATUS_LABELS[dayPlan?.status] || "暂无日计划",
    nextReplyAt: text(dayPlan?.nextReplyAt),
    currentJobName: text(
      eventContext.jobContext?.jobName ||
        eventContext.configSnapshot?.jobName ||
        currentQueueItem?.label ||
        firstCandidate?.jobName
    ),
    currentTaskId: text(
      eventContext.taskId ||
        client.currentTaskId ||
        dayPlan?.currentReplyTaskId
    ),
    taskCommandLabel:
      TASK_COMMAND_LABELS[commandType] ||
      (commandType ? "任务状态更新" : "暂无任务"),
    taskStepName: text(
      lastTaskEvent?.step?.stepName || lastTaskEvent?.message
    ),
    currentHeadcountId: text(
      dayPlan?.currentHeadcountId || currentQueueItem?.headcountId
    ),
    positionQueue,
    positions: positionSummary,
    stoppedReason,
    replies: {
      total: candidates.length,
      failed: failedCount,
      processed: processedCount,
      completed: completedCount,
      pendingConfirm: pendingConfirmCount
    },
    candidates
  };
}

export function actionStatusLabel(status) {
  return ACTION_STATUS_LABELS[upper(status)] || "待执行";
}

export function replyActionDefinitions(candidate = null) {
  const configuredTypes = new Set([
    ...(Array.isArray(candidate?.missingActions)
      ? candidate.missingActions.map(upper)
      : []),
    ...Object.keys(candidate?.actions || {}).map(upper)
  ]);
  if (!configuredTypes.size) {
    return REPLY_ACTION_DEFINITIONS.slice(0, 2);
  }
  return REPLY_ACTION_DEFINITIONS.filter((definition) =>
    configuredTypes.has(definition.type)
  );
}

export function importStatusLabel(status) {
  return IMPORT_STATUS_LABELS[upper(status)] || text(status) || "未导入";
}

export function attachmentStatusLabel(status) {
  const normalized = upper(status);
  if (normalized === "NOT_RECEIVED" || normalized === "NONE") {
    return "未收到附件";
  }
  if (normalized === "DETECTED" || normalized === "UPLOADED") {
    return "已识别附件";
  }
  if (normalized === "SCORING" || normalized === "PENDING") {
    return "附件评分中";
  }
  if (normalized === "SCORED") return "附件已评分";
  if (normalized === "SKIPPED") return "附件未通过";
  if (normalized === "FAILED") return "附件处理失败";
  return text(status) || "未收到附件";
}

export default {
  actionStatusLabel,
  attachmentStatusLabel,
  candidateHasFailure,
  candidateNeedsManualConfirmation,
  deriveAiRecruitRuntime,
  importStatusLabel,
  mergeReplyCandidate,
  normalizeReplyActionState,
  normalizeReplyCandidate,
  normalizeDayPlanPositionQueue,
  patchReplyCandidateAction,
  replyActionDefinitions,
  replyCandidateKey,
  replyCandidateRetryPolicy,
  replyCandidateStatusLabel
};
