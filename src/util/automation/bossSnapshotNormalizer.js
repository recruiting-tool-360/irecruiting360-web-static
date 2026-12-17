/**
 * BOSS 本地快照归一化。
 *
 * 这里只处理页面自然触发接口的响应白名单字段，不发起任何网络请求。输出同时保留
 * 少量旧职位下拉需要的兼容字段和后续 V2.1 可直接消费的标准化字段。
 */

import { isBossJobOpen } from "../bossSearchFilters.js";

export const BOSS_SNAPSHOT_SCHEMA_VERSION = 1;
export const BOSS_SNAPSHOT_ADAPTER_VERSION = "1.0.0-local";

export const BOSS_JOB_STATUS = Object.freeze({
  OPEN: "OPEN",
  NOT_OPEN: "NOT_OPEN",
  UNKNOWN: "UNKNOWN",
});

export const BOSS_RIGHTS_SOURCE = Object.freeze({
  PURCHASED: "PURCHASED",
  ACCOUNT_POOL: "ACCOUNT_POOL",
  CHANNEL_MANAGED: "CHANNEL_MANAGED",
  UNKNOWN: "UNKNOWN",
});

export const BOSS_RAW_RIGHTS_SOURCE = Object.freeze({
  PURCHASED: "PURCHASED",
  VIP_CREATED: "VIP_CREATED",
  CLOSED: "CLOSED",
  UNKNOWN: "UNKNOWN",
});

export class BossSnapshotParseError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "BossSnapshotParseError";
    this.code = code || "PARSE_ERROR";
  }
}

function asString(value) {
  if (value == null) return "";
  return String(value).trim();
}

function asNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function assertSameAccountId(values, primaryId) {
  const mismatched = values
    .map(asString)
    .filter(Boolean)
    .find((value) => value !== primaryId);
  if (mismatched) {
    throw new BossSnapshotParseError(
      "ACCOUNT_ID_MISMATCH",
      `BOSS account id mismatch: primary=${primaryId}, value=${mismatched}`
    );
  }
}

/** 取出 BOSS 标准 { code, message, zpData } 信封中的 zpData。 */
export function unwrapBossResponse(responseOrBody) {
  const body = responseOrBody?.bodyJson ?? responseOrBody;
  if (!body || typeof body !== "object") {
    throw new BossSnapshotParseError(
      "EMPTY_BODY",
      "BOSS response body is empty or not JSON"
    );
  }
  if (body.code != null && Number(body.code) !== 0) {
    throw new BossSnapshotParseError(
      "API_ERROR",
      `BOSS api code=${String(body.code)}, message=${
        asString(body.message) || "unknown"
      }`
    );
  }
  if (!body.zpData || typeof body.zpData !== "object") {
    throw new BossSnapshotParseError(
      "MISSING_ZP_DATA",
      "BOSS response missing zpData"
    );
  }
  return body.zpData;
}

/** 提取账号与公司白名单字段，并校验同一响应内的账号 ID 一致性。 */
export function normalizeBossAccountResponse(responseOrBody, opts = {}) {
  const zpData = unwrapBossResponse(responseOrBody);
  const userInfo = zpData.userInfo || {};
  const userBaseInfo = userInfo.userBaseInfo || {};
  const userExtra = zpData.userExtra || {};
  const brand = zpData.brand || {};

  const externalUserId = asString(userBaseInfo.id || userInfo.userId);
  if (!externalUserId) {
    throw new BossSnapshotParseError(
      "ACCOUNT_ID_MISSING",
      "BOSS account id is missing"
    );
  }
  assertSameAccountId([userInfo.userId, userExtra.userId], externalUserId);

  const externalCompanyId = asString(userExtra.comId);
  if (!externalCompanyId) {
    throw new BossSnapshotParseError(
      "COMPANY_ID_MISSING",
      "BOSS company id is missing"
    );
  }

  return {
    externalUserId,
    displayName: asString(userBaseInfo.name || userInfo.showName),
    externalCompanyId,
    externalCompanyName: asString(userExtra.companyFullName),
    brandId: asString(userExtra.brandId || brand.id),
    brandName: asString(brand.name),
    userTitle: asString(userExtra.title),
    capturedAt: Number(opts.capturedAt) || Date.now(),
  };
}

function parseBossBaUid(viewRightsUrl) {
  if (!viewRightsUrl) return "";
  try {
    const outer = new URL(viewRightsUrl);
    const rawBa = outer.searchParams.get("ba");
    if (!rawBa) return "";
    const parsed = JSON.parse(rawBa);
    return asString(parsed?.uid);
  } catch {
    return "";
  }
}

/** 解析 BOSS viewRightsUrl，只保留内层页面路径并区分原始/标准权益来源。 */
export function parseBossRightsPage(viewRightsUrl) {
  const result = {
    rawRightsSource: BOSS_RAW_RIGHTS_SOURCE.UNKNOWN,
    rightsSource: BOSS_RIGHTS_SOURCE.UNKNOWN,
    rightsH5Url: "",
    rightsPagePath: "",
    bossUid: parseBossBaUid(viewRightsUrl),
    reason: "VIEW_RIGHTS_URL_MISSING",
  };
  if (!viewRightsUrl) return result;

  try {
    result.reason = "OUTER_URL_INVALID";
    const outer = new URL(viewRightsUrl);
    result.reason = "H5_URL_MISSING";
    const h5Url = outer.searchParams.get("h5url");
    if (!h5Url) return result;
    result.reason = "INNER_URL_INVALID";
    const inner = new URL(h5Url);
    result.reason = "UNSUPPORTED_RIGHTS_PATH";
    result.rightsH5Url = h5Url;
    result.rightsPagePath = inner.pathname;
    if (inner.pathname.includes("/vip/paid_rights_use")) {
      result.rawRightsSource = BOSS_RAW_RIGHTS_SOURCE.PURCHASED;
      result.rightsSource = BOSS_RIGHTS_SOURCE.PURCHASED;
      result.reason = "PURCHASED";
    } else if (inner.pathname.includes("/vip/privilege/boss")) {
      result.rawRightsSource = BOSS_RAW_RIGHTS_SOURCE.VIP_CREATED;
      result.rightsSource = BOSS_RIGHTS_SOURCE.ACCOUNT_POOL;
      result.reason = "ACCOUNT_POOL";
    }
  } catch {
    // 无法解析时保持 UNKNOWN，调用方按未知权益处理。
  }
  return result;
}

export function normalizeBossJobStatus(value) {
  const status = Number(value);
  if (isBossJobOpen(value)) return BOSS_JOB_STATUS.OPEN;
  if (status === 1 || status === 3) return BOSS_JOB_STATUS.NOT_OPEN;
  return BOSS_JOB_STATUS.UNKNOWN;
}

/** 归一化单个 BOSS 职位，同时保留现有下拉读取的兼容字段。 */
export function normalizeBossJob(rawJob, opts = {}) {
  if (!rawJob || typeof rawJob !== "object") {
    throw new BossSnapshotParseError(
      "JOB_INVALID",
      "BOSS job is not an object"
    );
  }
  const externalJobId = asString(rawJob.encryptJobId || rawJob.encryptId);
  if (!externalJobId) {
    throw new BossSnapshotParseError(
      "JOB_ID_MISSING",
      "BOSS job encryptJobId is missing"
    );
  }

  const normalizedJobStatus = normalizeBossJobStatus(rawJob.jobStatus);
  const rights = parseBossRightsPage(rawJob.viewRightsUrl);
  const accountId = asString(
    opts.account?.externalUserId || opts.externalUserId
  );
  if (rights.bossUid) opts.rightsAccountIds?.add(rights.bossUid);
  if (accountId && rights.bossUid && rights.bossUid !== accountId) {
    throw new BossSnapshotParseError(
      "RIGHTS_UID_MISMATCH",
      `BOSS rights uid mismatch: account=${accountId}, rights=${rights.bossUid}`
    );
  }

  const isOpen = normalizedJobStatus === BOSS_JOB_STATUS.OPEN;
  const rawRightsSource = isOpen
    ? rights.rawRightsSource
    : BOSS_RAW_RIGHTS_SOURCE.CLOSED;
  const rightsSource = isOpen
    ? rights.rightsSource
    : BOSS_RIGHTS_SOURCE.UNKNOWN;
  const jobName = asString(rawJob.jobName || rawJob.positionName);
  const capturedAt = Number(opts.capturedAt) || Date.now();

  const job = {
    externalJobId,
    encryptJobId: externalJobId,
    encryptId: externalJobId,
    jobName,
    positionName: jobName,
    jobStatus: rawJob.jobStatus,
    normalizedJobStatus,
    status: normalizedJobStatus,
    rightsSource,
    rawRightsSource,
    rightsH5Url: rights.rightsH5Url,
    rightsPagePath: rights.rightsPagePath,
    jobAuditStatus: rawJob.jobAuditStatus,
    showType: rawJob.showType,
    deleted: rawJob.deleted,
    cityName: asString(rawJob.cityName || rawJob.city || rawJob.locationName),
    locationName: asString(rawJob.locationName || rawJob.city),
    city: rawJob.city,
    salaryDesc: asString(rawJob.salaryDesc),
    experienceName: asString(rawJob.experienceName),
    degreeName: asString(rawJob.degreeName),
    jobTypeName: asString(rawJob.jobTypeName),
    viewCount: asNumber(rawJob.viewCount),
    contactCount: asNumber(rawJob.concatCount ?? rawJob.contactCount),
    interestCount: asNumber(rawJob.interestCount),
    remainDays: asNumber(rawJob.remainDays),
    comId: rawJob.comId,
    brandId: rawJob.brandId,
    brandName: asString(rawJob.brandName),
    capturedAt,
  };
  // 仅保留本次采集的候选对象引用，等同一批账号权益返回再确定归属。
  if (
    isOpen &&
    (rawJob.viewRightsUrl == null || rawJob.viewRightsUrl === "") &&
    [1, "1"].includes(rawJob.proxyJob) &&
    [1, "1"].includes(rawJob.proxyType)
  ) {
    opts.proxyJobs?.add(job);
  }
  if (isOpen) opts.onOpenJob?.(job, rawJob, rights.reason);
  return job;
}

/** 只在写入 Vuex 前处理本批合并后的开放代理职位，保留 BOSS 原始分类。 */
export function applyBossProxyAccountPool(jobs, proxyJobs, accountPrivileges) {
  if (accountPrivileges?.quotaConfidence !== "EXACT") return;
  const { communicationQuotaTotal, communicationQuotaUsed } = accountPrivileges;
  if (![communicationQuotaTotal, communicationQuotaUsed].every(
    value => Number.isSafeInteger(value) && value >= 0
  )) return;
  for (const job of jobs) {
    if (proxyJobs.has(job) && job.rightsSource === BOSS_RIGHTS_SOURCE.UNKNOWN) {
      job.rightsSource = BOSS_RIGHTS_SOURCE.ACCOUNT_POOL;
      job.proxyAccountPool = true;
    }
  }
}

/** 归一化职位列表分页响应。 */
export function normalizeBossJobPageResponse(responseOrBody, opts = {}) {
  const zpData = unwrapBossResponse(responseOrBody);
  const rows = Array.isArray(zpData.data) ? zpData.data : [];
  const capturedAt = Number(opts.capturedAt) || Date.now();
  const jobs = rows.map((row) =>
    normalizeBossJob(row, { ...opts, capturedAt })
  );
  return {
    jobs,
    page: asNumber(zpData.page),
    pageSize: asNumber(zpData.pageSize),
    totalSize: asNumber(zpData.totalSize),
    hasMore: zpData.hasMore === true,
    capturedAt,
  };
}

/** 按 encryptJobId 合并分页，返回去重后的职位和本页新增数。 */
export function mergeBossJobs(existingJobs, incomingJobs) {
  const merged = Array.isArray(existingJobs) ? [...existingJobs] : [];
  const indexes = new Map(
    merged.map((job, index) => [asString(job?.externalJobId), index])
  );
  let addedCount = 0;

  for (const job of Array.isArray(incomingJobs) ? incomingJobs : []) {
    const key = asString(job?.externalJobId);
    if (!key) continue;
    const existingIndex = indexes.get(key);
    if (existingIndex == null) {
      indexes.set(key, merged.length);
      merged.push(job);
      addedCount += 1;
    } else {
      merged[existingIndex] = job;
    }
  }
  return { jobs: merged, addedCount };
}

/** 接口仍声明有更多数据时，再用累计职位数兜底判断是否需要翻页。 */
export function shouldContinueBossJobPagination(jobs, totalSize, apiHasMore) {
  if (apiHasMore !== true) return false;
  const expected = asNumber(totalSize);
  if (expected == null) return true;
  const collected = Array.isArray(jobs) ? jobs.length : 0;
  return collected < expected;
}

export function isBossJobListComplete(jobs, totalSize) {
  const expected = asNumber(totalSize);
  if (expected == null) return false;
  return Array.isArray(jobs) && jobs.length === expected;
}

/** 从 BOSS 展示文本中提取第一个整数，如“共20个”“0个（共20个）”。 */
export function parseBossDisplayCount(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const matched = asString(value)
    .replace(/,/g, "")
    .match(/-?\d+(?:\.\d+)?/);
  return matched ? Number(matched[0]) : null;
}

function normalizeAccountPrivilegeItem(item) {
  const used = parseBossDisplayCount(item?.used);
  // 查看权益的展示文案可能为“已用 4 个（不限）”。0 和字段缺失本身都不代表不限。
  const unlimited = asNumber(item?.countType) === 1 &&
    [item?.limit, item?.usedCount].some(text => /不限|无限制/.test(asString(text)));
  const total = unlimited ? null : parseBossDisplayCount(item?.limit);
  return {
    countType: asNumber(item?.countType),
    ...(unlimited ? { unlimited: true } : {}),
    name: asString(item?.name),
    used,
    total,
    remaining: used != null && total != null ? Math.max(0, total - used) : null,
    usedText: asString(item?.used),
    limitText: asString(item?.limit),
    usedCountText: asString(item?.usedCount),
    business: asNumber(item?.business),
  };
}

/** 归一化账号权益，重点按 countType=1/2/4/7 建索引。 */
export function normalizeBossAccountPrivilegesResponse(
  responseOrBody,
  opts = {}
) {
  const zpData = unwrapBossResponse(responseOrBody);
  const rows = zpData?.currentPrivilegeUsed?.privileges;
  if (!Array.isArray(rows)) {
    throw new BossSnapshotParseError(
      "ACCOUNT_PRIVILEGES_MISSING",
      "BOSS account privileges are missing"
    );
  }
  const items = rows.map(normalizeAccountPrivilegeItem);
  const byCountType = {};
  for (const item of items) {
    if (item.countType != null) byCountType[String(item.countType)] = item;
  }
  const communication = byCountType["2"] || null;
  const otherRows = Array.isArray(zpData?.otherPrivilegeUsed?.privileges)
    ? zpData.otherPrivilegeUsed.privileges.map(normalizeAccountPrivilegeItem)
    : [];
  const capturedAt = Number(opts.capturedAt) || Date.now();
  return {
    items,
    byCountType,
    view: byCountType["1"] || null,
    communication,
    onlineNormalJobs: byCountType["4"] || null,
    onlineCompetitiveJobs: byCountType["7"] || null,
    otherItems: otherRows,
    competitiveJobsOther: otherRows.find((item) => item.business === 9) || null,
    communicationQuotaTotal: communication?.total ?? null,
    communicationQuotaUsed: communication?.used ?? null,
    communicationQuotaRemaining: communication?.remaining ?? null,
    quotaConfidence:
      communication?.total != null && communication?.used != null
        ? "EXACT"
        : "UNKNOWN",
    onlineJobCount: asNumber(zpData.onlineJobCount),
    capturedAt,
  };
}

function normalizeJobPrivilegeUsage(item) {
  const total = asNumber(item?.privilegeCount);
  const used = asNumber(item?.privilegeUsedCount);
  return {
    privilegeDesc: asString(item?.privilegeDesc),
    privilegeCount: total,
    privilegeUsedCount: used,
    privilegeRemainingCount:
      total != null && used != null ? Math.max(0, total - used) : null,
    privilegeUnit: asString(item?.privilegeUnit),
    style: asNumber(item?.style),
    iconClass: asString(item?.iconClass),
  };
}

/** 归一化购买职位权益首屏响应。 */
export function normalizeBossPurchasedJobPrivilegesResponse(
  responseOrBody,
  opts = {}
) {
  const zpData = unwrapBossResponse(responseOrBody);
  const rows = Array.isArray(zpData.jobPrivilegeList)
    ? zpData.jobPrivilegeList
    : [];
  const capturedAt = Number(opts.capturedAt) || Date.now();
  return rows.map((row) => {
    const usages = Array.isArray(row?.jobDayUsedPrivilegeList)
      ? row.jobDayUsedPrivilegeList.map(normalizeJobPrivilegeUsage)
      : [];
    return {
      positionName: asString(row?.positionName),
      jobStatus: row?.jobStatus,
      normalizedJobStatus: normalizeBossJobStatus(row?.jobStatus),
      jobPriceTypeDescList: Array.isArray(row?.jobPriceTypeDescList)
        ? row.jobPriceTypeDescList.map(asString).filter(Boolean)
        : [],
      jobDayUsedPrivilegeList: usages,
      viewPrivilege:
        usages.find(
          (item) =>
            item.privilegeDesc.includes("查看") ||
            item.iconClass.includes("view")
        ) || null,
      communicationPrivilege:
        usages.find(
          (item) =>
            item.privilegeDesc.includes("沟通") ||
            item.iconClass.includes("goutong")
        ) || null,
      jobDetailUrl: asString(row?.jobDetailUrl),
      capturedAt,
    };
  });
}
