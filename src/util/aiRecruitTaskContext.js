import { normalizeAiRecruitBossFilters } from "./bossSearchFilters.js";

function text(value) {
  return value == null ? "" : String(value).trim();
}

function parseObject(value) {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_error) {
    return {};
  }
}

function firstText(...values) {
  for (const value of values) {
    const normalized = text(value);
    if (normalized) return normalized;
  }
  return "";
}

function firstNumber(...values) {
  for (const value of values) {
    if (value === "" || value === null || value === undefined) continue;
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}

function firstPositiveNumber(...values) {
  for (const value of values) {
    if (value === "" || value === null || value === undefined) continue;
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return null;
}

function firstBoolean(...values) {
  for (const value of values) {
    if (typeof value === "boolean") return value;
    const normalized = text(value).toLowerCase();
    if (["true", "1"].includes(normalized)) return true;
    if (["false", "0"].includes(normalized)) return false;
  }
  return null;
}

function resolveAiRecruitFlag(task = {}, configSnapshot = {}, executionSnapshot = {}) {
  const explicit = firstBoolean(
    task.aiRecruit,
    task.ai_recruit,
    executionSnapshot.ai_recruit
  );
  if (explicit !== null) return explicit;
  return Boolean(
    firstText(task.dayPlanId, task.day_plan_id) ||
      firstText(
        task.channelAccountId,
        task.channel_account_id,
        executionSnapshot.channelAccountId,
        executionSnapshot.channel_account_id
      ) ||
      Object.keys(configSnapshot).length > 0
  );
}

export const AI_RECRUIT_TASK_KIND = Object.freeze({
  SEARCH: "SEARCH",
  REPLY: "REPLY"
});

export const AI_RECRUIT_TRIGGER_SOURCE = Object.freeze({
  SYSTEM: "SYSTEM",
  USER_CLICK: "USER_CLICK"
});

export function normalizeAiRecruitTaskKind(value) {
  return text(value).toUpperCase() === AI_RECRUIT_TASK_KIND.REPLY
    ? AI_RECRUIT_TASK_KIND.REPLY
    : AI_RECRUIT_TASK_KIND.SEARCH;
}

export function normalizeAiRecruitTriggerSource(value) {
  return text(value).toUpperCase() === AI_RECRUIT_TRIGGER_SOURCE.SYSTEM
    ? AI_RECRUIT_TRIGGER_SOURCE.SYSTEM
    : AI_RECRUIT_TRIGGER_SOURCE.USER_CLICK;
}

export function buildAiRecruitTaskLeaseContext(task = {}, client = {}, taskId = null) {
  const normalizedTaskId = firstText(
    taskId,
    task.taskId,
    task.task_id
  );
  const clientTaskId = firstText(client.currentTaskId, client.current_task_id);
  const clientTaskMatches =
    !normalizedTaskId ||
    !clientTaskId ||
    String(clientTaskId) === String(normalizedTaskId);

  return {
    clientSessionId: firstText(
      task.clientSessionId,
      task.client_session_id,
      client.clientSessionId
    ),
    sessionEpoch:
      firstPositiveNumber(
        task.sessionEpoch,
        task.session_epoch,
        client.sessionEpoch
      ) || 0,
    taskLeaseEpoch:
      firstPositiveNumber(
        task.taskLeaseEpoch,
        task.task_lease_epoch,
        task.leaseEpoch,
        task.lease_epoch,
        clientTaskMatches ? client.currentTaskLeaseEpoch : null
      ) || 0,
    leaseExpiresAt: firstText(
      task.leaseExpiresAt,
      task.lease_expires_at,
      clientTaskMatches ? client.taskLeaseExpiresAt : ""
    )
  };
}

export function mergeAiRecruitTaskLease(task = {}, leaseData = {}, client = {}) {
  const fallback = buildAiRecruitTaskLeaseContext(task, client);
  return {
    ...task,
    clientSessionId: firstText(
      leaseData.clientSessionId,
      leaseData.client_session_id,
      fallback.clientSessionId
    ),
    sessionEpoch:
      firstPositiveNumber(
        leaseData.sessionEpoch,
        leaseData.session_epoch,
        fallback.sessionEpoch
      ) || 0,
    taskLeaseEpoch:
      firstPositiveNumber(
        leaseData.taskLeaseEpoch,
        leaseData.task_lease_epoch,
        leaseData.leaseEpoch,
        leaseData.lease_epoch,
        fallback.taskLeaseEpoch
      ) || 0,
    leaseExpiresAt: firstText(
      leaseData.leaseExpiresAt,
      leaseData.lease_expires_at,
      fallback.leaseExpiresAt
    )
  };
}

/** 合并 /current 响应与本地已有任务元数据，接口缺字段时保留本地冻结上下文。 */
export function mergeAiRecruitTaskMetadata(existing = {}, incoming = {}) {
  const configSnapshotValue =
    incoming.configSnapshotJson ||
    incoming.config_snapshot_json ||
    incoming.configSnapshot ||
    existing.configSnapshotJson ||
    existing.config_snapshot_json ||
    existing.configSnapshot;
  const configSnapshotJson =
    configSnapshotValue && typeof configSnapshotValue === "object"
      ? configSnapshotValue
      : firstText(configSnapshotValue);
  const merged = {
    ...existing,
    ...incoming,
    configSnapshotJson
  };
  const explicitAiRecruit = firstBoolean(
    incoming.aiRecruit,
    incoming.ai_recruit,
    existing.aiRecruit,
    existing.ai_recruit
  );
  return {
    aiRecruit:
      explicitAiRecruit === null
        ? resolveAiRecruitFlag(merged, parseObject(configSnapshotJson))
        : explicitAiRecruit,
    triggerSource: normalizeAiRecruitTriggerSource(
      incoming.triggerSource ||
        incoming.trigger_source ||
        existing.triggerSource ||
        existing.trigger_source
    ),
    dayPlanId:
      firstText(
        incoming.dayPlanId,
        incoming.day_plan_id,
        existing.dayPlanId,
        existing.day_plan_id
      ) || null,
    headcountId:
      firstText(
        incoming.headcountId,
        incoming.headcount_id,
        existing.headcountId,
        existing.headcount_id
      ) || null,
    channelAccountId:
      firstText(
        incoming.channelAccountId,
        incoming.channel_account_id,
        existing.channelAccountId,
        existing.channel_account_id
      ) || null,
    externalCompanyId:
      firstText(
        incoming.externalCompanyId,
        incoming.external_company_id,
        existing.externalCompanyId,
        existing.external_company_id
      ) || null,
    businessDate:
      firstText(
        incoming.businessDate,
        incoming.business_date,
        existing.businessDate,
        existing.business_date
      ) || null,
    sourceTaskId:
      firstText(
        incoming.sourceTaskId,
        incoming.source_task_id,
        existing.sourceTaskId,
        existing.source_task_id
      ) || null,
    configSnapshotJson: configSnapshotJson || null
  };
}

/** /execute 冻结快照后立即回填任务和当前渠道，首次执行无需再等一次 /current。 */
export function mergeAiRecruitExecutionResult(task = {}, channel = {}, data = {}, client = {}) {
  const aiRecruit =
    firstBoolean(data.aiRecruit, data.ai_recruit, task.aiRecruit, task.ai_recruit) ??
    resolveAiRecruitFlag(
      task,
      parseObject(task.configSnapshotJson || task.configSnapshot),
      parseObject(channel.executionSnapshotJson || channel.executionSnapshot)
    );
  const taskWithSnapshot = mergeAiRecruitTaskLease(
    {
      ...task,
      aiRecruit,
      configSnapshotJson:
        firstText(
          data.configSnapshotJson,
          data.config_snapshot_json,
          task.configSnapshotJson
        ) || null
    },
    data,
    client
  );
  return {
    task: taskWithSnapshot,
    channel: {
      ...channel,
      executionSnapshotJson:
        firstText(
          data.executionSnapshotJson,
          data.execution_snapshot_json,
          channel.executionSnapshotJson,
          channel.executionSnapshot
        ) || null
    }
  };
}

export function isAiRecruitHeartbeatSessionCurrent(request = {}, client = {}) {
  const requestSessionId = firstText(
    request.clientSessionId,
    request.client_session_id
  );
  const currentSessionId = firstText(
    client.clientSessionId,
    client.client_session_id
  );
  const requestSessionEpoch = firstPositiveNumber(
    request.sessionEpoch,
    request.session_epoch
  );
  const currentSessionEpoch = firstPositiveNumber(
    client.sessionEpoch,
    client.session_epoch
  );
  return Boolean(
    requestSessionId &&
      currentSessionId &&
      requestSessionId === currentSessionId &&
      requestSessionEpoch !== null &&
      currentSessionEpoch !== null &&
      requestSessionEpoch === currentSessionEpoch
  );
}

export function isAiRecruitHeartbeatLeaseResponseCurrent(request = {}, client = {}) {
  if (!isAiRecruitHeartbeatSessionCurrent(request, client)) return false;
  const requestTaskId = firstText(
    request.currentTaskId,
    request.current_task_id,
    request.taskId,
    request.task_id
  );
  const currentTaskId = firstText(
    client.currentTaskId,
    client.current_task_id
  );
  if (requestTaskId !== currentTaskId) return false;
  if (!requestTaskId) return true;
  const requestLeaseEpoch = firstPositiveNumber(
    request.taskLeaseEpoch,
    request.task_lease_epoch
  );
  const currentLeaseEpoch = firstPositiveNumber(
    client.currentTaskLeaseEpoch,
    client.current_task_lease_epoch
  );
  return Boolean(
    requestLeaseEpoch !== null &&
      currentLeaseEpoch !== null &&
      requestLeaseEpoch === currentLeaseEpoch
  );
}

export function buildAiRecruitHeartbeatLeasePatch(client = {}, heartbeat = {}) {
  const taskId = firstText(
    client.currentTaskId,
    client.current_task_id,
    heartbeat.currentTaskId,
    heartbeat.current_task_id,
    heartbeat.taskId,
    heartbeat.task_id
  );
  const taskLeaseState = text(
    heartbeat.taskLeaseState || heartbeat.task_lease_state
  ).toUpperCase();
  const taskLeaseEpoch = firstPositiveNumber(
    heartbeat.taskLeaseEpoch,
    heartbeat.task_lease_epoch
  );
  const leaseExpiresAt = firstText(
    heartbeat.leaseExpiresAt,
    heartbeat.lease_expires_at
  );
  if (
    !taskId ||
    taskLeaseState !== "ACTIVE" ||
    taskLeaseEpoch === null ||
    !leaseExpiresAt
  ) {
    return null;
  }
  return {
    taskId,
    patch: {
      taskLeaseEpoch,
      leaseExpiresAt
    }
  };
}

export function buildAiRecruitSearchExecutionContext(task = {}, channel = {}, client = {}) {
  const taskKind = normalizeAiRecruitTaskKind(task.taskKind || task.task_kind);
  const triggerSource = normalizeAiRecruitTriggerSource(
    task.triggerSource || task.trigger_source
  );
  const configSnapshot = parseObject(
    task.configSnapshotJson ||
      task.configSnapshot ||
      task.config_snapshot_json
  );
  const executionSnapshot = parseObject(
    channel.executionSnapshotJson ||
      channel.executionSnapshot ||
      channel.execution_snapshot_json
  );
  const aiRecruit = resolveAiRecruitFlag(task, configSnapshot, executionSnapshot);
  const legacyTaskConfig = parseObject(channel.searchTaskConfig);
  const automatic = triggerSource === AI_RECRUIT_TRIGGER_SOURCE.SYSTEM;
  const taskConfig = automatic ? configSnapshot : {};
  const operationSnapshot = automatic ? {} : executionSnapshot;
  const bossConfig = taskConfig.channelConfig?.BOSS || taskConfig.channelConfigs?.BOSS || {};
  const legacyMatchedPosition = legacyTaskConfig.matchedPosition;
  const allocatedLimit = firstNumber(
    executionSnapshot.allocatedLimit,
    bossConfig.allocatedLimit,
    taskConfig.allocatedLimit
  );
  const aiUsedCount =
    firstNumber(
      executionSnapshot.aiUsedCount,
      bossConfig.aiUsedCount,
      taskConfig.aiUsedCount
    ) || 0;
  const accountRemainingCount = firstNumber(
    executionSnapshot.accountRemainingCount,
    bossConfig.accountRemainingCount,
    taskConfig.accountRemainingCount
  );
  const explicitEffectiveRemainingCount = firstNumber(
    executionSnapshot.effectiveRemainingCount,
    bossConfig.effectiveRemainingCount,
    taskConfig.effectiveRemainingCount
  );
  const leaseContext = buildAiRecruitTaskLeaseContext(task, client);
  const jobRemainingCount =
    allocatedLimit === null ? null : Math.max(allocatedLimit - aiUsedCount, 0);
  const effectiveRemainingCount =
    explicitEffectiveRemainingCount !== null
      ? explicitEffectiveRemainingCount
      : jobRemainingCount === null
      ? accountRemainingCount
      : accountRemainingCount === null
      ? jobRemainingCount
      : Math.min(jobRemainingCount, accountRemainingCount);

  const resolvedBossFilters =
    (automatic
      ? taskConfig.channelFilters?.BOSS || bossConfig.bossFilters
      : executionSnapshot.channelFilters?.BOSS ||
        executionSnapshot.bossFilters ||
        taskConfig.channelFilters?.BOSS ||
        configSnapshot.channelFilters?.BOSS) ||
    legacyTaskConfig.bossFilters ||
    null;

  return {
    taskKind,
    triggerSource,
    automatic,
    aiRecruit,
    channelCode: firstText(
      executionSnapshot.channelCode,
      channel.channelSubType,
      channel.channel_sub_type,
      "BOSS"
    ).toUpperCase(),
    headcountId: firstText(
      executionSnapshot.headcountId,
      task.headcountId,
      legacyTaskConfig.headcountId
    ),
    dayPlanId: firstText(task.dayPlanId, task.day_plan_id),
    channelAccountId: firstText(
      executionSnapshot.channelAccountId,
      task.channelAccountId,
      task.channel_account_id
    ),
    externalCompanyId: firstText(
      executionSnapshot.externalCompanyId,
      task.externalCompanyId,
      task.external_company_id
    ),
    externalJobId: firstText(
      channel.externalJobId,
      executionSnapshot.externalJobId,
      taskConfig.externalJobId,
      legacyTaskConfig.relatedPositionValue,
      legacyTaskConfig.matchedBossJobId,
      typeof legacyMatchedPosition === "string" ? legacyMatchedPosition : "",
      legacyMatchedPosition?.encryptJobId
    ),
    expectedResumeCount:
      Number(
        configSnapshot.expectedResumeCount ??
          taskConfig.expectedResumeCount ??
          executionSnapshot.expectedResumeCount ??
          bossConfig.expectedResumeCount ??
          legacyTaskConfig.maxResumeCount
      ) || 0,
    filterMode: firstText(
      taskConfig.filterMode,
      executionSnapshot.filterMode,
      bossConfig.filterMode,
      legacyTaskConfig.filterMode,
      "FILTER_AND_GREET"
    ).toUpperCase(),
    bossFilters: aiRecruit
      ? normalizeAiRecruitBossFilters(resolvedBossFilters)
      : resolvedBossFilters,
    configVersion: Number(task.configVersion || task.config_version) || 0,
    bindingVersion: Number(
      executionSnapshot.bindingVersion ||
        task.bindingVersion ||
        task.binding_version
    ) || 0,
    rightsSource: firstText(
      executionSnapshot.rightsSource,
      bossConfig.rightsSource,
      taskConfig.rightsSource
    ),
    quotaConfidence: firstText(
      executionSnapshot.quotaConfidence,
      bossConfig.quotaConfidence,
      taskConfig.quotaConfidence
    ),
    allocatedLimit,
    aiUsedCount,
    accountRemainingCount,
    effectiveRemainingCount,
    leaseExpiresAt: leaseContext.leaseExpiresAt,
    taskLeaseEpoch: leaseContext.taskLeaseEpoch,
    clientSessionId: leaseContext.clientSessionId,
    sessionEpoch: leaseContext.sessionEpoch,
    executionAttemptId: firstText(
      executionSnapshot.executionAttemptId,
      task.executionAttemptId,
      task.execution_attempt_id
    ),
    channelJobSnapshotId: firstText(
      channel.channelJobSnapshotId,
      channel.channel_job_snapshot_id,
      executionSnapshot.channelJobSnapshotId
    )
  };
}

export default {
  AI_RECRUIT_TASK_KIND,
  AI_RECRUIT_TRIGGER_SOURCE,
  buildAiRecruitHeartbeatLeasePatch,
  buildAiRecruitTaskLeaseContext,
  buildAiRecruitSearchExecutionContext,
  isAiRecruitHeartbeatLeaseResponseCurrent,
  isAiRecruitHeartbeatSessionCurrent,
  mergeAiRecruitExecutionResult,
  mergeAiRecruitTaskMetadata,
  mergeAiRecruitTaskLease,
  normalizeAiRecruitTaskKind,
  normalizeAiRecruitTriggerSource
};
