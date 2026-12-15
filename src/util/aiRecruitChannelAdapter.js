import {
  BOSS_JOB_STATUS,
  BOSS_RIGHTS_SOURCE,
  BOSS_SNAPSHOT_ADAPTER_VERSION,
  BOSS_SNAPSHOT_SCHEMA_VERSION,
} from "./automation/bossSnapshotNormalizer.js";

export const AI_RECRUIT_ADAPTER_CONTRACT_VERSION = 1;

export const AI_RECRUIT_CHANNEL_CODE = Object.freeze({
  BOSS: "BOSS",
});

export const AI_RECRUIT_CHANNEL_CAPABILITY = Object.freeze({
  AUTO_SEARCH: "AUTO_SEARCH",
  LIST_PREFILTER: "LIST_PREFILTER",
  CANDIDATE_DETAIL: "CANDIDATE_DETAIL",
  AUTO_GREET: "AUTO_GREET",
  REPLY_RESUME: "REPLY_RESUME",
  UNREAD_SCAN: "UNREAD_SCAN",
  ATTACHMENT_RESUME: "ATTACHMENT_RESUME",
  ACTION_ACK: "ACTION_ACK",
  ACCOUNT_ENTITLEMENT: "ACCOUNT_ENTITLEMENT",
  JOB_ENTITLEMENT: "JOB_ENTITLEMENT",
  MULTI_COMPANY_CONTEXT: "MULTI_COMPANY_CONTEXT",
});

export const AI_RECRUIT_ADAPTER_DEFAULT_COMPATIBILITY = Object.freeze({
  majorVersion: 1,
  extSchemaVersion: AI_RECRUIT_ADAPTER_CONTRACT_VERSION,
});

const ALL_CAPABILITIES = new Set(Object.values(AI_RECRUIT_CHANNEL_CAPABILITY));

function text(value) {
  return value == null ? "" : String(value).trim();
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : 0;
}

function parseMajorVersion(version) {
  const match = text(version).match(/^(\d+)(?:\.\d+){0,2}(?:[-+].*)?$/);
  return match ? Number(match[1]) : 0;
}

/**
 * Validate the metadata shared by every desktop channel adapter. The adapter
 * object stays data-only so each channel can keep its existing execution
 * modules behind the same capability contract.
 */
export function validateAiRecruitChannelAdapter(adapter) {
  const errors = [];
  if (!adapter || typeof adapter !== "object") {
    return { ok: false, errors: ["adapter must be an object"] };
  }
  if (!text(adapter.channelCode)) errors.push("channelCode is required");
  if (!text(adapter.adapterVersion)) errors.push("adapterVersion is required");
  if (!positiveInteger(adapter.extSchemaVersion)) {
    errors.push("extSchemaVersion must be a positive integer");
  }
  if (!positiveInteger(adapter.contractVersion)) {
    errors.push("contractVersion must be a positive integer");
  }
  if (!Array.isArray(adapter.capabilities)) {
    errors.push("capabilities must be an array");
  } else {
    const seen = new Set();
    for (const capability of adapter.capabilities) {
      const normalized = text(capability).toUpperCase();
      if (!ALL_CAPABILITIES.has(normalized)) {
        errors.push(`unknown capability: ${capability}`);
      }
      if (seen.has(normalized)) errors.push(`duplicate capability: ${normalized}`);
      seen.add(normalized);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function assertAiRecruitChannelAdapter(adapter) {
  const validation = validateAiRecruitChannelAdapter(adapter);
  if (!validation.ok) {
    const error = new Error(`Invalid AI Recruit channel adapter: ${validation.errors.join("; ")}`);
    error.code = "AI_RECRUIT_ADAPTER_INVALID";
    throw error;
  }
  return adapter;
}

export function getAiRecruitAdapterCompatibility(
  adapter,
  policy = AI_RECRUIT_ADAPTER_DEFAULT_COMPATIBILITY
) {
  const majorVersion = parseMajorVersion(adapter?.adapterVersion);
  const extSchemaVersion = positiveInteger(adapter?.extSchemaVersion);
  const reasons = [];
  if (!majorVersion || majorVersion !== positiveInteger(policy.majorVersion)) {
    reasons.push("ADAPTER_VERSION_UNSUPPORTED");
  }
  if (!extSchemaVersion || extSchemaVersion !== positiveInteger(policy.extSchemaVersion)) {
    reasons.push("EXT_SCHEMA_VERSION_UNSUPPORTED");
  }
  return {
    compatible: reasons.length === 0,
    majorVersion,
    extSchemaVersion,
    reasons,
  };
}

export function assertAiRecruitAdapterCompatible(
  adapter,
  policy = AI_RECRUIT_ADAPTER_DEFAULT_COMPATIBILITY
) {
  assertAiRecruitChannelAdapter(adapter);
  const result = getAiRecruitAdapterCompatibility(adapter, policy);
  if (!result.compatible) {
    const error = new Error(`Unsupported AI Recruit channel adapter: ${result.reasons.join(", ")}`);
    error.code = result.reasons[0];
    error.compatibility = result;
    throw error;
  }
  return result;
}

export function supportsAiRecruitCapability(adapter, capability) {
  const normalized = text(capability).toUpperCase();
  return Boolean(
    normalized &&
      Array.isArray(adapter?.capabilities) &&
      adapter.capabilities.includes(normalized)
  );
}

export const BOSS_AI_RECRUIT_ADAPTER = Object.freeze(
  assertAiRecruitChannelAdapter({
    channelCode: AI_RECRUIT_CHANNEL_CODE.BOSS,
    displayName: "BOSS直聘",
    adapterVersion: BOSS_SNAPSHOT_ADAPTER_VERSION,
    extSchemaVersion: BOSS_SNAPSHOT_SCHEMA_VERSION,
    contractVersion: AI_RECRUIT_ADAPTER_CONTRACT_VERSION,
    jobStatusEnum: BOSS_JOB_STATUS,
    rightsSourceEnum: BOSS_RIGHTS_SOURCE,
    capabilities: Object.freeze([
      AI_RECRUIT_CHANNEL_CAPABILITY.AUTO_SEARCH,
      AI_RECRUIT_CHANNEL_CAPABILITY.LIST_PREFILTER,
      AI_RECRUIT_CHANNEL_CAPABILITY.CANDIDATE_DETAIL,
      AI_RECRUIT_CHANNEL_CAPABILITY.AUTO_GREET,
      AI_RECRUIT_CHANNEL_CAPABILITY.REPLY_RESUME,
      AI_RECRUIT_CHANNEL_CAPABILITY.UNREAD_SCAN,
      AI_RECRUIT_CHANNEL_CAPABILITY.ATTACHMENT_RESUME,
      AI_RECRUIT_CHANNEL_CAPABILITY.ACTION_ACK,
      AI_RECRUIT_CHANNEL_CAPABILITY.ACCOUNT_ENTITLEMENT,
      AI_RECRUIT_CHANNEL_CAPABILITY.JOB_ENTITLEMENT,
    ]),
  })
);

export default {
  AI_RECRUIT_ADAPTER_CONTRACT_VERSION,
  AI_RECRUIT_ADAPTER_DEFAULT_COMPATIBILITY,
  AI_RECRUIT_CHANNEL_CAPABILITY,
  AI_RECRUIT_CHANNEL_CODE,
  BOSS_AI_RECRUIT_ADAPTER,
  assertAiRecruitAdapterCompatible,
  assertAiRecruitChannelAdapter,
  getAiRecruitAdapterCompatibility,
  supportsAiRecruitCapability,
  validateAiRecruitChannelAdapter,
};
