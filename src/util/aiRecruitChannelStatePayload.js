import {
  AI_RECRUIT_CHANNEL_CODE,
  BOSS_AI_RECRUIT_ADAPTER,
  assertAiRecruitAdapterCompatible
} from "./aiRecruitChannelAdapter.js";
import { BOSS_JOB_STATUS, BOSS_RIGHTS_SOURCE } from "./automation/bossSnapshotNormalizer.js";

const BOSS = AI_RECRUIT_CHANNEL_CODE.BOSS;

function text(value) {
  return value == null ? "" : String(value).trim();
}

function numberOrNull(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function currentBusinessDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
}

function normalizedPositionName(value) {
  return text(value).replace(/^(?:竞招|集招)职位\s*[-－—:：]\s*/, "");
}

function purchasedByName(purchasedJobPrivileges) {
  const result = new Map();
  for (const item of Array.isArray(purchasedJobPrivileges) ? purchasedJobPrivileges : []) {
    const names = new Set([
      text(item?.positionName),
      normalizedPositionName(item?.positionName)
    ]);
    for (const name of names) {
      if (name && !result.has(name)) result.set(name, item);
    }
  }
  return result;
}

function jobPrivilege(purchased, explicitField, keyword, iconKeyword) {
  const explicit = purchased?.[explicitField];
  if (explicit) return explicit;
  return (Array.isArray(purchased?.jobDayUsedPrivilegeList)
    ? purchased.jobDayUsedPrivilegeList
    : []
  ).find(
    (item) =>
      text(item?.privilegeDesc).includes(keyword) ||
      text(item?.iconClass).includes(iconKeyword)
  ) || null;
}

function quotaPayload(privilege) {
  return {
    usedCount: numberOrNull(privilege?.privilegeUsedCount),
    totalCount: numberOrNull(privilege?.privilegeCount),
    remainingCount: numberOrNull(privilege?.privilegeRemainingCount)
  };
}

function buildJobPayload(job, purchased, jobSnapshotVersion) {
  const externalJobId = text(job?.externalJobId || job?.encryptJobId);
  const normalizedJobStatus = text(job?.normalizedJobStatus || "UNKNOWN");
  if (!externalJobId || normalizedJobStatus !== BOSS_JOB_STATUS.OPEN) return null;
  const communication = jobPrivilege(
    purchased,
    "communicationPrivilege",
    "沟通",
    "goutong"
  );
  const view = jobPrivilege(purchased, "viewPrivilege", "查看", "view");
  return {
    channelJobSnapshotId: `${externalJobId}:${jobSnapshotVersion}`,
    externalJobId,
    jobName: text(job?.jobName || job?.positionName),
    normalizedJobStatus,
    rightsSource: text(job?.rightsSource || "UNKNOWN"),
    jobPrivilegeCount: numberOrNull(communication?.privilegeCount),
    jobPrivilegeUsedCount: numberOrNull(communication?.privilegeUsedCount),
    channelRemainingCount: numberOrNull(communication?.privilegeRemainingCount),
    quotaConfidence: communication ? "EXACT" : "UNKNOWN",
    channelExt: {
      boss: {
        rawJobStatus: job?.jobStatus ?? null,
        rawRightsSource: text(job?.rawRightsSource || "UNKNOWN"),
        ...(job?.proxyAccountPool ? { proxyAccountPool: true } : {}),
        viewQuota: quotaPayload(view),
        jobPriceTypeDescList: Array.isArray(purchased?.jobPriceTypeDescList)
          ? purchased.jobPriceTypeDescList
          : []
      }
    }
  };
}

/**
 * 把 BOSS 本地白名单快照转换为 channel-state 请求。纯函数不读取 store，
 * 便于校验字段裁剪、权益匹配和版本号。
 */
export function buildAiRecruitChannelStatePayload(options = {}) {
  const {
    session,
    channelLoginState,
    snapshot,
    channelStateVersion,
    jobSnapshotVersion,
    occurredAt = new Date().toISOString()
  } = options;

  const payload = {
    clientSessionId: text(session?.clientSessionId),
    sessionEpoch: numberOrNull(session?.sessionEpoch),
    channelStateVersion: numberOrNull(channelStateVersion),
    channelCode: BOSS,
    channelLoginState: text(channelLoginState || "UNKNOWN"),
    occurredAt
  };

  if (channelLoginState !== "LOGGED_IN" || !snapshot?.account) return payload;

  const account = snapshot.account;
  const adapter = {
    ...BOSS_AI_RECRUIT_ADAPTER,
    adapterVersion: text(snapshot.adapterVersion || BOSS_AI_RECRUIT_ADAPTER.adapterVersion),
    extSchemaVersion:
      numberOrNull(snapshot.extSchemaVersion) || BOSS_AI_RECRUIT_ADAPTER.extSchemaVersion
  };
  assertAiRecruitAdapterCompatible(adapter);
  const privileges = snapshot.accountPrivileges || {};
  const viewPrivilege = privileges.view || privileges.byCountType?.["1"] || null;
  const onlineCompetitiveJobPrivilege =
    privileges.onlineCompetitiveJobs || privileges.byCountType?.["7"] || null;
  const purchased = purchasedByName(snapshot.purchasedJobPrivileges);
  const jobs = (Array.isArray(snapshot.jobs) ? snapshot.jobs : [])
    .map((job) =>
      buildJobPayload(
        job,
        job?.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
          ? purchased.get(text(job?.jobName || job?.positionName))
          : undefined,
        jobSnapshotVersion
      )
    )
    .filter(Boolean);

  payload.externalUserId = text(account.externalUserId);
  payload.externalCompanyId = text(account.externalCompanyId);
  payload.jobSnapshotVersion = numberOrNull(jobSnapshotVersion);
  payload.adapterVersion = adapter.adapterVersion;
  payload.extSchemaVersion = adapter.extSchemaVersion;
  payload.snapshot = {
    account: {
      externalUserId: payload.externalUserId,
      displayName: text(account.displayName),
      externalCompanyId: payload.externalCompanyId,
      externalCompanyName: text(account.externalCompanyName),
      rightsSource: "ACCOUNT_POOL",
      communicationQuotaTotal: numberOrNull(privileges.communicationQuotaTotal) ?? 0,
      communicationQuotaUsed: numberOrNull(privileges.communicationQuotaUsed) ?? 0,
      communicationQuotaRemaining: numberOrNull(privileges.communicationQuotaRemaining) ?? 0,
      quotaConfidence: text(privileges.quotaConfidence || "UNKNOWN"),
      businessDate: currentBusinessDate(new Date(occurredAt)),
      entitlementCapturedAt: privileges.capturedAt
        ? new Date(privileges.capturedAt).toISOString()
        : occurredAt,
      channelExt: {
        boss: {
          userTitle: text(account.userTitle),
          brandId: text(account.brandId),
          brandName: text(account.brandName),
          accountPrivileges: {
            viewQuota: {
              usedCount: numberOrNull(viewPrivilege?.used),
              ...(viewPrivilege?.unlimited ? { unlimited: true } : {}),
              totalCount: numberOrNull(viewPrivilege?.total),
              remainingCount: numberOrNull(viewPrivilege?.remaining)
            },
            onlineCompetitiveJobQuota: {
              usedCount: numberOrNull(onlineCompetitiveJobPrivilege?.used),
              totalCount: numberOrNull(onlineCompetitiveJobPrivilege?.total),
              remainingCount: numberOrNull(onlineCompetitiveJobPrivilege?.remaining)
            }
          }
        }
      }
    },
    jobs
  };
  return payload;
}

export default { buildAiRecruitChannelStatePayload, currentBusinessDate };
