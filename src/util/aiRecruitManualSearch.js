const BLOCKING_REASONS = Object.freeze({
  AUTO_SEARCH_NOT_COMPLETED: "AUTO_SEARCH_NOT_COMPLETED",
  AI_DISABLED: "AI_DISABLED",
  EXPECTED_RESUME_COUNT_EMPTY: "EXPECTED_RESUME_COUNT_EMPTY",
  BINDING_INACTIVE: "BINDING_INACTIVE",
  CHANNEL_ACCOUNT_MISMATCH: "CHANNEL_ACCOUNT_MISMATCH",
  EXTERNAL_COMPANY_MISMATCH: "EXTERNAL_COMPANY_MISMATCH",
  JOB_NOT_FOUND: "JOB_NOT_FOUND",
  JOB_NOT_OPEN: "JOB_NOT_OPEN",
  JOB_STATUS_UNKNOWN: "JOB_STATUS_UNKNOWN",
  CHANNEL_NOT_LOGGED_IN: "CHANNEL_NOT_LOGGED_IN",
  CONFIG_NOT_SYNCED: "CONFIG_NOT_SYNCED",
  CLIENT_SESSION_NOT_READY: "CLIENT_SESSION_NOT_READY"
});

const EXECUTABLE_CLIENT_SESSION_STATES = new Set(["READY", "BUSY"]);

const BINDING_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  CHANNEL_ACCOUNT_MISMATCH: "CHANNEL_ACCOUNT_MISMATCH",
  EXTERNAL_COMPANY_MISMATCH: "EXTERNAL_COMPANY_MISMATCH",
  JOB_NOT_FOUND: "JOB_NOT_FOUND",
  JOB_NOT_OPEN: "JOB_NOT_OPEN",
  JOB_STATUS_UNKNOWN: "JOB_STATUS_UNKNOWN",
  CHANNEL_NOT_LOGGED_IN: "CHANNEL_NOT_LOGGED_IN",
  CLIENT_SESSION_NOT_READY: "CLIENT_SESSION_NOT_READY"
});

const SPECIFIC_BINDING_REASONS = new Set([
  BLOCKING_REASONS.CHANNEL_ACCOUNT_MISMATCH,
  BLOCKING_REASONS.EXTERNAL_COMPANY_MISMATCH,
  BLOCKING_REASONS.JOB_NOT_FOUND,
  BLOCKING_REASONS.JOB_NOT_OPEN,
  BLOCKING_REASONS.JOB_STATUS_UNKNOWN,
  BLOCKING_REASONS.CHANNEL_NOT_LOGGED_IN
]);

const BINDING_MESSAGES = Object.freeze({
  [BINDING_STATUS.CHANNEL_ACCOUNT_MISMATCH]:
    "BOSS 账号已切换，请重新选择当前账号下的职位",
  [BINDING_STATUS.EXTERNAL_COMPANY_MISMATCH]:
    "BOSS 公司已切换，请重新选择当前公司下的职位",
  [BINDING_STATUS.JOB_NOT_FOUND]:
    "当前 BOSS 账号下未找到原关联职位，请重新选择",
  [BINDING_STATUS.JOB_NOT_OPEN]: "原关联 BOSS 职位当前不可执行，请重新选择",
  [BINDING_STATUS.JOB_STATUS_UNKNOWN]: "原关联 BOSS 职位状态待确认，请重新选择",
  [BINDING_STATUS.CHANNEL_NOT_LOGGED_IN]: "BOSS 未登录，请登录后重新选择职位",
  [BINDING_STATUS.CLIENT_SESSION_NOT_READY]:
    "BOSS 当前账号仍在同步，关联职位将在会话就绪后校验",
  [BLOCKING_REASONS.BINDING_INACTIVE]: "当前 BOSS 职位关联无效，请重新选择"
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function upper(value) {
  return text(value).toUpperCase();
}

export function isManualSearchClientSessionReady(clientState) {
  return EXECUTABLE_CLIENT_SESSION_STATES.has(upper(clientState));
}

export function shouldLoadManualSearchContext(options = {}) {
  return Boolean(
    options.desktopMode === true &&
      options.disabled !== true &&
      options.actionExecuted !== true &&
      text(options.headcountId) &&
      text(options.chatId) &&
      isManualSearchClientSessionReady(options.clientState)
  );
}

/**
 * 只读展示不要求会话已进入 READY/BUSY，便于先回显招聘侧配置和原关联；
 * 搜索是否可执行仍由接口返回的 manualSearchAllowed 与绑定状态决定。
 */
export function shouldLoadManualSearchDisplayContext(options = {}) {
  return Boolean(
    options.desktopMode === true &&
      options.disabled !== true &&
      options.actionExecuted !== true &&
      text(options.headcountId) &&
      text(options.chatId)
  );
}

function fallbackCurrentAccount(context = {}) {
  const current = context.currentAccount || {};
  return {
    channelAccountId: text(current.channelAccountId || context.channelAccountId),
    externalUserId: text(current.externalUserId),
    externalCompanyId: text(current.externalCompanyId)
  };
}

export function resolveManualSearchAccount(context = {}, localAccount = {}) {
  const current = fallbackCurrentAccount(context);
  return {
    channelAccountId: text(current.channelAccountId || localAccount.channelAccountId),
    externalUserId: text(current.externalUserId || localAccount.externalUserId),
    externalCompanyId: text(current.externalCompanyId || localAccount.externalCompanyId)
  };
}

/** 展示态可回显原关联；账号明确变化后不再把旧账号职位伪装成当前关联。 */
export function resolveManualBindingEchoJobId(context = {}, localAccount = {}) {
  const binding = context?.binding || {};
  const bindingStatus = upper(binding.bindingStatus);
  const externalJobId = text(binding.externalJobId);
  if (!externalJobId) return "";
  if (bindingStatus === BINDING_STATUS.ACTIVE) return externalJobId;
  if (bindingStatus !== BINDING_STATUS.CLIENT_SESSION_NOT_READY) return "";

  const account = resolveManualSearchAccount(context, localAccount);
  if (!account.externalUserId || !account.externalCompanyId) return "";
  return text(binding.externalUserId) === account.externalUserId &&
    text(binding.externalCompanyId) === account.externalCompanyId
    ? externalJobId
    : "";
}

/** 返回当前 BOSS 账号下已被其他系统职位占用的渠道职位 ID。 */
export function resolveManualBindingLockedJobIds(
  context = {},
  localAccount = {}
) {
  const currentHeadcountId = text(context?.headcountId);
  const currentAccount = resolveManualSearchAccount(context, localAccount);
  const locked = new Set();
  for (const lock of context?.bindingLocks || []) {
    const externalJobId = text(lock?.externalJobId);
    if (!externalJobId || text(lock?.channelCode).toUpperCase() !== "BOSS") continue;
    if (currentHeadcountId && text(lock?.headcountId) === currentHeadcountId) continue;

    const lockUserId = text(lock?.externalUserId);
    const lockCompanyId = text(lock?.externalCompanyId);
    const lockChannelAccountId = text(lock?.channelAccountId);
    const sameExternalAccount =
      Boolean(currentAccount.externalUserId) &&
      Boolean(currentAccount.externalCompanyId) &&
      lockUserId === currentAccount.externalUserId &&
      lockCompanyId === currentAccount.externalCompanyId;
    const sameChannelAccount =
      Boolean(currentAccount.channelAccountId) &&
      lockChannelAccountId === currentAccount.channelAccountId;

    if (sameExternalAccount || sameChannelAccount) locked.add(externalJobId);
  }
  return locked;
}

export function filterManualBossJobOptions(options = [], context = {}, localAccount = {}) {
  const locked = resolveManualBindingLockedJobIds(context, localAccount);
  if (locked.size === 0) return [...options];
  return options.filter((option) => !locked.has(text(option?.value)));
}

export function isManualSearchJobSnapshotCurrent(snapshotAccount = {}, currentAccount = {}) {
  const currentExternalUserId = text(currentAccount.externalUserId);
  const currentExternalCompanyId = text(currentAccount.externalCompanyId);
  if (!currentExternalUserId || !currentExternalCompanyId) return true;
  return (
    text(snapshotAccount.externalUserId) === currentExternalUserId &&
    text(snapshotAccount.externalCompanyId) === currentExternalCompanyId
  );
}

export function canDisplayManualSearchBossJobs(options = {}) {
  const snapshotAccount = options.snapshotAccount || {};
  const currentAccount = options.currentAccount || {};
  if (
    options.collecting === true ||
    options.jobsComplete !== true ||
    Number(options.optionCount) <= 0
  ) {
    return false;
  }
  if (
    !text(snapshotAccount.externalUserId) ||
    !text(snapshotAccount.externalCompanyId)
  ) {
    return false;
  }
  if (
    text(currentAccount.externalUserId) &&
    text(currentAccount.externalCompanyId)
  ) {
    return isManualSearchJobSnapshotCurrent(snapshotAccount, currentAccount);
  }
  return true;
}

export function deriveManualBindingState(context = {}) {
  const binding = context?.binding || {};
  const bindingStatus = upper(binding.bindingStatus) || BLOCKING_REASONS.BINDING_INACTIVE;
  const active = bindingStatus === BINDING_STATUS.ACTIVE;
  const previousJobName = text(binding.jobName);
  const previousJobId = text(binding.externalJobId);
  const previousBindingMessage = previousJobName
    ? `原关联职位：${previousJobName}`
    : previousJobId
      ? "原关联职位已失效"
      : "";
  return {
    bindingStatus,
    bindingActive: active,
    bindingSelectionRequired: !active,
    bindingMessage: active
      ? ""
      : BINDING_MESSAGES[bindingStatus] || BINDING_MESSAGES.BINDING_INACTIVE,
    previousBinding: {
      externalJobId: previousJobId,
      jobName: previousJobName,
      channelAccountId: text(binding.channelAccountId),
      externalUserId: text(binding.externalUserId),
      externalCompanyId: text(binding.externalCompanyId),
      bindingVersion: Number(binding.bindingVersion) || 0
    },
    previousBindingMessage,
    currentAccount: fallbackCurrentAccount(context)
  };
}

export function createAiRecruitManualSearchRequestId(randomSource = null) {
  if (randomSource) return text(randomSource).replace(/[^a-zA-Z0-9_-]/g, "");
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `manual_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function manualSearchContextRefreshDelay(context = {}, now = Date.now()) {
  const allowedUntil = Date.parse(text(context.manualSearchAllowedUntil));
  if (!Number.isFinite(allowedUntil) || !Number.isFinite(Number(now))) return null;
  return Math.max(0, allowedUntil - Number(now)) + 1000;
}

export function deriveManualSearchState(context = {}) {
  const config = context?.config || {};
  const binding = context?.binding || {};
  const bindingState = deriveManualBindingState(context);
  const filterMode = upper(config.filterMode) || "FILTER_AND_GREET";
  const manualSearchAllowed =
    context.manualSearchAllowed === true ||
    (context.manualSearchAllowed == null && context.autoSearchCompleted === true);
  const reasons = [];
  if (!manualSearchAllowed) {
    reasons.push(
      text(context.manualSearchBlockedReason) ||
        BLOCKING_REASONS.AUTO_SEARCH_NOT_COMPLETED
    );
  }
  if (config.aiEnabled !== true) reasons.push(BLOCKING_REASONS.AI_DISABLED);
  if (filterMode === "FILTER_ONLY" && Number(config.expectedResumeCount) <= 0) {
    reasons.push(BLOCKING_REASONS.EXPECTED_RESUME_COUNT_EMPTY);
  }
  if (
    !bindingState.bindingActive &&
    bindingState.bindingStatus !== BINDING_STATUS.CLIENT_SESSION_NOT_READY
  ) {
    reasons.push(
      SPECIFIC_BINDING_REASONS.has(bindingState.bindingStatus)
        ? bindingState.bindingStatus
        : BLOCKING_REASONS.BINDING_INACTIVE
    );
  }
  if (text(config.syncStatus).toUpperCase() !== "SYNCED") {
    reasons.push(BLOCKING_REASONS.CONFIG_NOT_SYNCED);
  }
  if (
    context.clientSessionReady === false &&
    !reasons.includes(BLOCKING_REASONS.CLIENT_SESSION_NOT_READY)
  ) {
    reasons.push(BLOCKING_REASONS.CLIENT_SESSION_NOT_READY);
  }
  return {
    ready: reasons.length === 0,
    blockingReasons: reasons,
    manualSearchAllowed,
    manualSearchAllowedUntil: text(context.manualSearchAllowedUntil),
    manualSearchBlockedReason: text(context.manualSearchBlockedReason),
    headcountId: text(context.headcountId),
    chatId: text(context.chatId),
    channelCode: text(context.channelCode || binding.channelCode || "BOSS").toUpperCase(),
    channelAccountId: bindingState.currentAccount.channelAccountId,
    externalCompanyId: bindingState.currentAccount.externalCompanyId,
    externalUserId: bindingState.currentAccount.externalUserId,
    externalJobId: bindingState.bindingActive ? text(binding.externalJobId) : "",
    bindingVersion: bindingState.bindingActive ? Number(binding.bindingVersion) || 0 : 0,
    bindingStatus: bindingState.bindingStatus,
    bindingActive: bindingState.bindingActive,
    bindingSelectionRequired: bindingState.bindingSelectionRequired,
    bindingMessage: bindingState.bindingMessage,
    previousBinding: bindingState.previousBinding,
    previousBindingMessage: bindingState.previousBindingMessage,
    currentAccount: bindingState.currentAccount,
    filterMode,
    expectedResumeCount: Number(config.expectedResumeCount) || 0
  };
}

export default {
  canDisplayManualSearchBossJobs,
  createAiRecruitManualSearchRequestId,
  deriveManualBindingState,
  deriveManualSearchState,
  filterManualBossJobOptions,
  isManualSearchClientSessionReady,
  isManualSearchJobSnapshotCurrent,
  manualSearchContextRefreshDelay,
  resolveManualBindingEchoJobId,
  resolveManualBindingLockedJobIds,
  resolveManualSearchAccount,
  shouldLoadManualSearchDisplayContext,
  shouldLoadManualSearchContext
};
