export const BOSS_FILTER_DEFAULTS = Object.freeze({
  activeness: 1,
  viewResume: 0,
  exchangeResume: 1
});

export const AI_RECRUIT_BOSS_FILTER_DEFAULTS = Object.freeze({
  activeness: 0,
  viewResume: 0,
  exchangeResume: 0
});

export const BOSS_ACTIVE_OPTIONS = [
  { value: 0, label: "不限" },
  { value: 1, label: "刚刚活跃" },
  { value: 2, label: "今日活跃" },
  { value: 3, label: "3日内活跃" },
  { value: 4, label: "本周活跃" },
  { value: 5, label: "本月活跃" }
];

export const BOSS_NOT_VIEWED_OPTIONS = [
  { value: 0, label: "不限" },
  { value: 1, label: "近14天没有" }
];

export const BOSS_RESUME_EXCHANGE_OPTIONS = [
  { value: 0, label: "不限" },
  { value: 1, label: "近一个月没有" }
];

export function normalizeBossJobId(value) {
  const candidate = value && typeof value === "object"
    ? value.encryptJobId || value.encryptId || value.jobId
    : value;
  if (candidate === undefined || candidate === null) return null;
  const normalized = String(candidate).trim();
  if (!normalized || ["null", "undefined"].includes(normalized.toLowerCase())) return null;
  return normalized;
}

/**
 * BOSS「我的职位」是否处于开放招聘状态。
 * 优先使用快照标准状态，旧列表回退到 jobStatus 0/2。
 */
export function isBossJobOpen(jobOrStatus) {
  if (jobOrStatus?.normalizedJobStatus) {
    return jobOrStatus.normalizedJobStatus === "OPEN";
  }
  const status =
    jobOrStatus && typeof jobOrStatus === "object"
      ? jobOrStatus.jobStatus
      : jobOrStatus;
  if (status === undefined || status === null || status === "") return false;
  const normalized = Number(status);
  return normalized === 0 || normalized === 2;
}

const LEGACY_VALUE_MAP = {
  UNLIMITED: 0,
  JUST_ACTIVE: 1,
  ACTIVE_TODAY: 2,
  ACTIVE_3_DAYS: 3,
  ACTIVE_7_DAYS: 4,
  ACTIVE_30_DAYS: 5,
  NOT_VIEWED_14_DAYS: 1,
  NOT_EXCHANGED_1_MONTH: 1,
  YES: 1
};

function parseObject(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_e) {
    return null;
  }
}

function normalizeValue(value, allowedValues, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const mapped = typeof value === "string" && LEGACY_VALUE_MAP[value] !== undefined
    ? LEGACY_VALUE_MAP[value]
    : Number(value);
  return allowedValues.includes(mapped) ? mapped : fallback;
}

function normalizeBossFiltersWithDefaults(source, defaults) {
  const raw = parseObject(source) || {};
  const criteria = parseObject(raw.criteria) || {};
  const merged = { ...criteria, ...raw };
  return {
    activeness: normalizeValue(
      merged.activeness !== undefined ? merged.activeness : merged.bossActiveLevel,
      BOSS_ACTIVE_OPTIONS.map((option) => option.value),
      defaults.activeness
    ),
    viewResume: normalizeValue(
      merged.viewResume !== undefined ? merged.viewResume : merged.bossNotViewed,
      BOSS_NOT_VIEWED_OPTIONS.map((option) => option.value),
      defaults.viewResume
    ),
    exchangeResume: normalizeValue(
      merged.exchangeResume !== undefined ? merged.exchangeResume : merged.bossResumeExchange,
      BOSS_RESUME_EXCHANGE_OPTIONS.map((option) => option.value),
      defaults.exchangeResume
    )
  };
}

export function normalizeBossFilters(source) {
  return normalizeBossFiltersWithDefaults(source, BOSS_FILTER_DEFAULTS);
}

/**
 * AI 寻聘职位配置明确支持“三项均不限”。
 * 缺失上下文的默认值单独使用全 0，避免恢复失败时回退到历史 BOSS 默认筛选并打开筛选弹窗。
 */
export function normalizeAiRecruitBossFilters(source) {
  return normalizeBossFiltersWithDefaults(source, AI_RECRUIT_BOSS_FILTER_DEFAULTS);
}

export function buildBossFilterLabels(filters) {
  const normalized = normalizeBossFilters(filters);
  return [
    ["活跃度", normalized.activeness, ["不限", "刚刚活跃", "今日活跃", "3日内活跃", "本周活跃", "本月活跃"]],
    ["近期没有看过", normalized.viewResume, ["不限", "近14天没有"]],
    ["是否与同事交换简历", normalized.exchangeResume, ["不限", "近一个月没有"]]
  ]
    .filter(([, value]) => Number(value) !== 0)
    .map(([name, value, labels]) => ({ name, value: labels[Number(value)] || "" }))
    .filter((item) => item.value);
}

export function extractBossFilters(condition) {
  const root = parseObject(condition) || {};
  const channels = Array.isArray(root.channelSearchConditions)
    ? root.channelSearchConditions
    : [];
  const bossCondition = channels.find((item) =>
    String(item?.channel || item?.channelName || item?.channelSubType || "")
      .toUpperCase()
      .includes("BOSS")
  );
  const conditionData = parseObject(bossCondition?.conditionData);
  return normalizeBossFilters({
    ...(root.criteria || {}),
    ...root,
    ...(conditionData || {})
  });
}

