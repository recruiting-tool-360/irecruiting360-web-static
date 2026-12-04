const TRUE_FLAG_VALUES = new Set(["1", "true", "yes", "on"]);
const TEST_ENVIRONMENT_NAMES = new Set([
  "dev",
  "development",
  "test",
  "qa",
  "qa2",
  "sit",
  "staging"
]);

/** 解析部署环境中的布尔开关；未配置时使用安全默认值 false。 */
export function parseAiRecruitBooleanFlag(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return TRUE_FLAG_VALUES.has(String(value).trim().toLowerCase());
}

function normalizeEnvironmentName(value) {
  return String(value || "").trim().toLowerCase();
}

/** 手动回复只作为开发/测试入口，正式包默认隐藏。 */
export function resolveAiRecruitManualReplyTriggerVisible({
  nodeEnv,
  appEnv,
  configuredFlag
} = {}) {
  const isDevelopment = normalizeEnvironmentName(nodeEnv) !== "production";
  const isTestDeployment = TEST_ENVIRONMENT_NAMES.has(
    normalizeEnvironmentName(appEnv)
  );
  return parseAiRecruitBooleanFlag(
    configuredFlag,
    isDevelopment || isTestDeployment
  );
}

/** V2.1 迁移完成后，旧 i快招配置入口默认隐藏，仅回滚时恢复。 */
export const AI_RECRUIT_LEGACY_SETTINGS_VISIBLE = parseAiRecruitBooleanFlag(
  process.env.VUE_APP_AI_RECRUIT_LEGACY_SETTINGS_VISIBLE,
  false
);

export const AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE =
  resolveAiRecruitManualReplyTriggerVisible({
    nodeEnv: process.env.NODE_ENV,
    appEnv: process.env.VUE_APP_ENV,
    configuredFlag:
      process.env.VUE_APP_AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE
  });

export default {
  AI_RECRUIT_LEGACY_SETTINGS_VISIBLE,
  AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE,
  parseAiRecruitBooleanFlag,
  resolveAiRecruitManualReplyTriggerVisible
};
