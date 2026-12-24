import { beginJobDiagnostics } from "../bossJobDiagnostics.js";
import { runtimeEvent } from "../runtimeLog.js";
/**
 * BOSS 本地快照采集器。
 *
 * 约束：
 *   - 只监听 BOSS 页面自然触发的接口，不调用 fetch / universalRequest 主动请求；
 *   - 由 BOSS 登录态和客户端会话建立后的自动同步流程触发；
 *   - 所有导航、点击和滚动前先建立 siteNetwork.waitForResponse；
 *   - 只在 Electron 客户端运行，单飞执行，分阶段记录结果；
 *   - 不接 V2.1 后端会话或上报接口。
 */

import {
  BOSS_JOB_STATUS,
  BOSS_RAW_RIGHTS_SOURCE,
  BOSS_RIGHTS_SOURCE,
  BossSnapshotParseError,
  isBossJobListComplete,
  mergeBossJobs,
  shouldContinueBossJobPagination,
  normalizeBossAccountPrivilegesResponse,
  normalizeBossAccountResponse,
  normalizeBossJobPageResponse,
  normalizeBossPurchasedJobPrivilegesResponse,
} from "./bossSnapshotNormalizer.js";
import {
  BOSS_NAVIGATION_TARGET,
  ensureBossMainTab,
  navigateBossMenuTarget,
} from "./bossMenuNavigation.js";
import { dismissBossDownloadAd } from "./bossDownloadAd.js";
import { closeBossRightsDrawer, readBossRightsDrawer } from "./bossRightsDrawer.js";
import {
  BOSS_VERIFICATION_REQUIRED,
  BOSS_VERIFICATION_MESSAGE,
  isBossVerificationDocument,
  monitorBossVerification,
} from "./bossVerificationPage.js";

export const BOSS_COLLECTION_LOG_PREFIX = "[BOSS采集]";

const BOSS_SITE_KEY = "boss";
const BOSS_ACCOUNT_PRIVILEGES_SELECTOR = '[ka="header_nav_rights"]';
const BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS = Object.freeze([
  "/web/chat/job/list",
  "/web/chat/user-center",
]);

const BOSS_API = Object.freeze({
  ACCOUNT: "/wapi/zpboss/h5/chat/config",
  JOBS: "/wapi/zpjob/job/data/list",
  ACCOUNT_PRIVILEGES: "/wapi/zpblock/privilege/my/detail",
  PURCHASED_JOB_PRIVILEGES: "/wapi/zpblock/privilege/paid/detail",
});

const BOSS_SNAPSHOT_STAGE = Object.freeze({
  ACCOUNT: "account",
  JOBS: "jobs",
  ACCOUNT_PRIVILEGES: "accountPrivileges",
  PURCHASED_JOB_PRIVILEGES: "purchasedJobPrivileges",
});

const STAGE_STATUS = Object.freeze({
  RUNNING: "RUNNING",
  SUCCESS: "SUCCESS",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED",
});

const DEFAULT_STALE_MS = 10 * 60 * 1000;
const DEFAULT_PAGE_READY_TIMEOUT_MS = 45 * 1000;
const DEFAULT_API_TIMEOUT_MS = 30 * 1000;
const DEFAULT_TOTAL_TIMEOUT_MS = 180 * 1000;
const BOSS_PAGE_SETTLE_POLL_MS = 120;
// 分页按钮可稳定推进时最多采集 50 页；超出后保留 PARTIAL，避免无限运行。
const JOB_LIST_PAGE_LIMIT = 50;
const BOSS_JOB_NEXT_PAGE_SELECTOR = 'bzl-pagination >>> button[part~="next"]';

let inflight = null;

function sleep(ms) {
  return new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, Number(ms) || 0))
  );
}

function toErrorInfo(error) {
  return {
    code: error?.code || "UNKNOWN",
    message: error?.message || error || "unknown error",
  };
}

function fail(code, message) {
  throw new BossSnapshotParseError(code, message);
}

function normalizePositiveTimeout(value, fallback, minValue) {
  if (value == null || value === "") return fallback;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(minValue, Math.round(numeric));
}

export function resolveBossSnapshotTimeouts(opts = {}) {
  return {
    pageReadyTimeoutMs: normalizePositiveTimeout(
      opts.pageReadyTimeoutMs,
      DEFAULT_PAGE_READY_TIMEOUT_MS,
      5000
    ),
    apiTimeoutMs: normalizePositiveTimeout(
      opts.timeoutMs,
      DEFAULT_API_TIMEOUT_MS,
      3000
    ),
    totalTimeoutMs: normalizePositiveTimeout(
      opts.totalTimeoutMs,
      DEFAULT_TOTAL_TIMEOUT_MS,
      10000
    ),
  };
}

let collectionId;
function logBossCollectionStep(step, phase, details = {}) {
  if (step !== "trigger.precheck" && phase !== "PROBE") runtimeEvent("collection", step, phase, { ...details, collectionId, errorCode: details.error?.code });
  const logger = phase === "FAILED" ? console.warn : console.info;
  logger.call(
    console,
    `${BOSS_COLLECTION_LOG_PREFIX} step=${step} phase=${phase}`,
    details
  );
}

async function runBossCollectionStep(step, fn, details = {}) {
  const startedAt = Date.now();
  logBossCollectionStep(step, "START", details);
  try {
    const value = await fn();
    logBossCollectionStep(step, "SUCCESS", {
      ...details,
      durationMs: Date.now() - startedAt,
    });
    return value;
  } catch (error) {
    logBossCollectionStep(step, "FAILED", {
      ...details,
      durationMs: Date.now() - startedAt,
      error: toErrorInfo(error),
    });
    throw error;
  }
}

function createAbortError(message = "BOSS snapshot collection was aborted") {
  const error = new BossSnapshotParseError("COLLECTION_ABORTED", message);
  error.canceled = true;
  return error;
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw createAbortError(
    String(signal.reason || "BOSS snapshot collection was aborted")
  );
}

function raceWithAbort(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      throwIfAborted(signal);
      return;
    }

    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const onAbort = () => {
      try {
        throwIfAborted(signal);
      } catch (error) {
        settle(reject, error);
      }
    };

    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => settle(resolve, value),
      (error) => settle(reject, error)
    );
  });
}

function commitIfActive(ctx, type, payload) {
  if (ctx.signal?.aborted) return false;
  ctx.store.commit(type, payload);
  return true;
}

function getSiteNetworkBridge() {
  if (typeof window === "undefined") return null;
  return window.api?.siteNetwork || null;
}

function getAutomationBridge() {
  if (typeof window === "undefined") return null;
  return window.api?.automation || null;
}

function getTabsBridge() {
  if (typeof window === "undefined") return null;
  return window.api?.tabs || null;
}

function isInElectronClient() {
  return Boolean(
    typeof window !== "undefined" &&
      window.api?.recruitBridge?.openSiteWindow &&
      getSiteNetworkBridge()?.waitForResponse &&
      getAutomationBridge()?.evalOnTab &&
      getAutomationBridge()?.clickOnTab &&
      getAutomationBridge()?.mouseWheel &&
      getTabsBridge()?.list
  );
}

async function showBossSnapshotOverlay(ownerId, signal) {
  const automation = getAutomationBridge();
  if (!automation?.showOverlay) return false;
  try {
    const alreadyVisible = await automation.isOverlayVisible?.();
    if (alreadyVisible || signal.aborted) return false;
    const result = await automation.showOverlay({
      ownerId,
      title: "正在查看渠道权益",
      message:
        '客户端正在查看 <span class="channel">BOSS直聘</span> 渠道账号、职位和权益，请耐心等待，请勿同步操作。',
      channelName: "BOSS直聘",
      coverChannels: ["boss"],
    });
    return result?.ok !== false;
  } catch (error) {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} 权益采集蒙层显示失败，继续执行`,
      toErrorInfo(error)
    );
    return false;
  }
}

async function hideBossSnapshotOverlay(ownerId) {
  try {
    await getAutomationBridge()?.hideOverlay?.({ ownerId });
  } catch (error) {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} 权益采集蒙层关闭失败`,
      toErrorInfo(error)
    );
  }
}

export function isBossEnabled(store) {
  const list = store.getters.getUserChannelConfig;
  if (!Array.isArray(list) || list.length === 0) return true;
  const entry = list.find((item) => item && item.key === "BOSS");
  return entry ? !!entry.enableConfig : true;
}

function isBossLoggedIn(store) {
  const conf = store.getters.getChannelConf;
  return !!(conf && conf.BOSS && conf.BOSS.login === true);
}

function isFreshSnapshot(store, staleMs) {
  const state = store.state.BossData || {};
  const lastCollectedAt = Number(state.lastCollectedAt) || 0;
  if (!lastCollectedAt || Date.now() - lastCollectedAt >= staleMs) return false;
  const needsPurchasedJobPrivileges = (
    Array.isArray(state.jobList) ? state.jobList : []
  ).some(
    (job) =>
      job?.normalizedJobStatus === BOSS_JOB_STATUS.OPEN &&
      job?.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
  );
  const purchasedJobPrivilegesReady =
    !needsPurchasedJobPrivileges ||
    state.stageStatus?.purchasedJobPrivileges?.status === STAGE_STATUS.SUCCESS;
  return Boolean(
    state.snapshotStatus === "SUCCESS" &&
      state.jobsComplete === true &&
      state.account?.externalUserId &&
      state.accountPrivileges?.capturedAt &&
      purchasedJobPrivilegesReady
  );
}

function resolvePurchasedJobPrivilege(job, field, keyword, iconKeyword) {
  if (job?.[field]) return job[field];
  return (Array.isArray(job?.jobDayUsedPrivilegeList)
    ? job.jobDayUsedPrivilegeList
    : []
  ).find(
    (item) =>
      String(item?.privilegeDesc || "").includes(keyword) ||
      String(item?.iconClass || "").includes(iconKeyword)
  ) || null;
}

function normalizeJobDisplayName(value) {
  return String(value || "")
    .replace(/^(?:竞招|集招)职位\s*[-－—:：]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPurchasedPrivilegeIndex(items) {
  const index = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    const names = new Set([
      String(item?.positionName || "").trim(),
      normalizeJobDisplayName(item?.positionName),
    ]);
    for (const name of names) {
      if (!name) continue;
      if (!index.has(name)) index.set(name, []);
      index.get(name).push(item);
    }
  }
  return index;
}

function formatLogQuota(privilege, scope) {
  if (!privilege) return "";
  const used = privilege.privilegeUsedCount ?? privilege.used;
  if (privilege.unlimited) return `${scope} ${used ?? "?"}/不限`;
  const total = privilege.privilegeCount ?? privilege.total;
  const remaining =
    privilege.privilegeRemainingCount ?? privilege.remaining;
  if (used == null && total == null) return "";
  return `${scope} ${used ?? "?"}/${total ?? "?"}${
    remaining == null ? "" : `，剩余${remaining}`
  }`;
}

export function buildBossSnapshotLogPayload(snapshot) {
  return {
    ...snapshot,
    account: snapshot.account ? { ...snapshot.account } : null,
    jobs: (Array.isArray(snapshot.jobs) ? snapshot.jobs : []).map((job) => ({
      ...job,
    })),
    accountPrivileges: snapshot.accountPrivileges
      ? { ...snapshot.accountPrivileges }
      : null,
    purchasedJobPrivileges: (
      Array.isArray(snapshot.purchasedJobPrivileges)
        ? snapshot.purchasedJobPrivileges
        : []
    ).map((job) => ({ ...job })),
    jobsComplete: snapshot.jobsComplete === true,
    totalSize: snapshot.totalSize ?? null,
    snapshotStatus: snapshot.snapshotStatus || "UNKNOWN",
    stageStatus: snapshot.stageStatus || {},
    collectionStartedAt: snapshot.collectionStartedAt || null,
    lastFetchedAt: snapshot.lastFetchedAt || null,
    lastCollectedAt: snapshot.lastCollectedAt || null,
    snapshotVersion: snapshot.snapshotVersion ?? null,
    adapterVersion: snapshot.adapterVersion || "",
    extSchemaVersion: snapshot.extSchemaVersion || "",
  };
}

function logBossSnapshotDetails(store, result, durationMs) {
  const snapshot = store.getters.getBossSnapshot || {};
  const jobs = Array.isArray(snapshot.jobs) ? snapshot.jobs : [];
  const accountPrivilegeRows = Array.isArray(snapshot.accountPrivileges?.items)
    ? snapshot.accountPrivileges.items
    : [];
  const purchasedJobPrivileges = Array.isArray(snapshot.purchasedJobPrivileges)
    ? snapshot.purchasedJobPrivileges
    : [];
  const purchasedPrivilegeIndex = buildPurchasedPrivilegeIndex(
    purchasedJobPrivileges
  );
  const openJobs = jobs.filter(
    (job) => job.normalizedJobStatus === BOSS_JOB_STATUS.OPEN
  );
  const accountPoolOpenJobCount = openJobs.filter(
    (job) => job.rightsSource === BOSS_RIGHTS_SOURCE.ACCOUNT_POOL
  ).length;
  const purchasedOpenJobCount = openJobs.filter(
    (job) => job.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
  ).length;
  const account = snapshot.account || null;

  console.group(
    `${BOSS_COLLECTION_LOG_PREFIX} done status=${
      result.status || snapshot.snapshotStatus || "UNKNOWN"
    } duration=${durationMs}ms`
  );
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 采集结果`, {
    ok: result.ok,
    status: result.status,
    errors: result.errors,
    skipped: result.skipped,
  });
  if (result.status !== "SUCCESS") {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} 本轮未形成完整快照；下方账号、职位和权益仅代表本地最近一次成功快照，禁止作为本轮结果或后续权益点击依据`
    );
  }
  console.log(
    `${BOSS_COLLECTION_LOG_PREFIX} 阶段状态`,
    snapshot.stageStatus || {}
  );
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 账号摘要`, account
    ? account
    : null);
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 账号权益摘要`, {
    capturedAt: snapshot.accountPrivileges?.capturedAt || null,
    itemCount: accountPrivilegeRows.length,
  });
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 账号权益明细`);
  console.table(
    accountPrivilegeRows.map((item, index) => ({
      index: index + 1,
      countType: item.countType ?? null,
      name: item.name || "",
      used: item.used ?? null,
      total: item.unlimited ? "不限" : item.total ?? null,
      remaining: item.remaining ?? null,
      usedCountText: item.usedCountText || "",
    }))
  );
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 购买职位权益摘要`, {
    itemCount: purchasedJobPrivileges.length,
    accountPoolOpenJobCount,
    purchasedOpenJobCount,
    reason:
      purchasedJobPrivileges.length > 0
        ? "paid_detail_collected"
        : purchasedOpenJobCount > 0
          ? "purchased_job_privileges_unavailable"
          : snapshot.jobsComplete === true
            ? "no_purchased_jobs"
            : "collected_pages_have_no_purchased_jobs",
  });
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 购买职位权益字段摘要`);
  console.table(
    purchasedJobPrivileges.map((job, index) => {
      const viewPrivilege = resolvePurchasedJobPrivilege(
        job,
        "viewPrivilege",
        "查看",
        "view"
      );
      const communicationPrivilege = resolvePurchasedJobPrivilege(
        job,
        "communicationPrivilege",
        "沟通",
        "goutong"
      );
      return {
        index: index + 1,
        positionName: normalizeJobDisplayName(job.positionName),
        externalJobId: job.encryptJobId || job.externalJobId,
        normalizedJobStatus: job.normalizedJobStatus || "",
        viewPrivilege: viewPrivilege
          ? `${viewPrivilege.privilegeUsedCount ?? "?"}/${
              viewPrivilege.privilegeCount ?? "?"
            }`
          : "",
        communicationPrivilege: communicationPrivilege
          ? `${communicationPrivilege.privilegeUsedCount ?? "?"}/${
              communicationPrivilege.privilegeCount ?? "?"
            }`
          : "",
        jobPriceTypeDescList: (job.jobPriceTypeDescList || []).join(";"),
      };
    })
  );
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 职位列表摘要`, {
    total: jobs.length,
    totalSize: snapshot.totalSize ?? null,
    complete: snapshot.jobsComplete === true,
    openCount: jobs.filter(
      (job) => job.normalizedJobStatus === BOSS_JOB_STATUS.OPEN
    ).length,
    purchasedCount: jobs.filter(
      (job) => job.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
    ).length,
    accountPoolCount: jobs.filter(
      (job) => job.rightsSource === BOSS_RIGHTS_SOURCE.ACCOUNT_POOL
    ).length,
    vipCreatedCount: jobs.filter(
      (job) => job.rawRightsSource === BOSS_RAW_RIGHTS_SOURCE.VIP_CREATED
    ).length,
    countScope: snapshot.jobsComplete === true ? "ACCOUNT" : "FIRST_PAGE",
  });
  console.log(`${BOSS_COLLECTION_LOG_PREFIX} 职位与权益摘要`);
  console.table(
    jobs.map((job, index) => {
      const jobName = normalizeJobDisplayName(
        job.jobName || job.positionName
      );
      const purchasedJob = job.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
        ? purchasedPrivilegeIndex.get(jobName)?.[0]
        : null;
      const jobViewPrivilege = resolvePurchasedJobPrivilege(
        purchasedJob,
        "viewPrivilege",
        "查看",
        "view"
      );
      const jobCommunicationPrivilege = resolvePurchasedJobPrivilege(
        purchasedJob,
        "communicationPrivilege",
        "沟通",
        "goutong"
      );
      const usesAccountPool =
        job.rightsSource === BOSS_RIGHTS_SOURCE.ACCOUNT_POOL;
      const accountViewPrivilege = usesAccountPool
        ? snapshot.accountPrivileges?.view
        : null;
      const accountCommunicationPrivilege = usesAccountPool
        ? snapshot.accountPrivileges?.communication
        : null;
      return {
        index: index + 1,
        jobName,
        externalJobId: job.encryptJobId || job.externalJobId,
        cityName: job.cityName || job.city || "",
        salaryDesc: job.salaryDesc || "",
        experienceName: job.experienceName || "",
        degreeName: job.degreeName || "",
        jobTypeName: job.jobTypeName || "",
        viewCount: job.viewCount ?? null,
        contactCount: job.contactCount ?? null,
        interestCount: job.interestCount ?? null,
        normalizedJobStatus: job.normalizedJobStatus || "",
        rightsSource: job.rightsSource || "",
        rawRightsSource: job.rawRightsSource || "",
        rightsPagePath: job.rightsPagePath || "",
        viewPrivilege:
          formatLogQuota(jobViewPrivilege, "职位") ||
          formatLogQuota(accountViewPrivilege, "账号共享"),
        communicationPrivilege:
          formatLogQuota(jobCommunicationPrivilege, "职位") ||
          formatLogQuota(accountCommunicationPrivilege, "账号共享"),
      };
    })
  );
  console.log(
    `${BOSS_COLLECTION_LOG_PREFIX} 完整快照集合`,
    buildBossSnapshotLogPayload(snapshot)
  );
  console.groupEnd();
}

function markStage(ctx, stage, status, details = {}) {
  if (ctx.signal?.aborted) return false;
  const capturedAt = Number(details.capturedAt) || 0;
  ctx.stageStatus = {
    ...ctx.stageStatus,
    [stage]: {
      status,
      capturedAt,
      error: details.error ? String(details.error) : "",
    },
  };
  return commitIfActive(ctx, "setBossSnapshotStage", {
    stage,
    status,
    capturedAt,
    error: details.error || "",
  });
}

async function runStage(ctx, stage, fn) {
  throwIfAborted(ctx.signal);
  const startedAt = Date.now();
  logBossCollectionStep(stage, "START");
  markStage(ctx, stage, STAGE_STATUS.RUNNING);
  try {
    const value = await fn();
    throwIfAborted(ctx.signal);
    if (
      !markStage(ctx, stage, STAGE_STATUS.SUCCESS, {
        capturedAt: value?.capturedAt || Date.now(),
      })
    ) {
      throwIfAborted(ctx.signal);
    }
    logBossCollectionStep(stage, "SUCCESS", {
      durationMs: Date.now() - startedAt,
      capturedAt: value?.capturedAt || Date.now(),
    });
    return { ok: true, value };
  } catch (error) {
    if (ctx.signal?.aborted) {
      logBossCollectionStep(stage, "CANCELED", {
        durationMs: Date.now() - startedAt,
        reason: ctx.signal.reason?.message || String(ctx.signal.reason || ""),
      });
      return {
        ok: false,
        canceled: true,
        error: toErrorInfo(ctx.signal.reason || error),
      };
    }
    const info = toErrorInfo(error);
    markStage(ctx, stage, STAGE_STATUS.FAILED, {
      error: `${info.code}: ${info.message}`,
    });
    ctx.errors.push({ stage, ...info });
    logBossCollectionStep(stage, "FAILED", {
      durationMs: Date.now() - startedAt,
      error: info,
    });
    console.warn(`${BOSS_COLLECTION_LOG_PREFIX} stage=${stage} failed`, info);
    return { ok: false, error: info };
  }
}

function startBossResponseWait(pattern, sinceTs, timeoutMs, query) {
  return getSiteNetworkBridge().waitForResponse({
    siteKey: BOSS_SITE_KEY,
    urlPattern: pattern,
    ...(query && { query }),
    timeoutMs,
    sinceTs,
  });
}

export function startBossResponseWaitStep(
  step,
  pattern,
  sinceTs,
  timeoutMs,
  details = {}
) {
  const startedAt = Date.now();
  const logDetails = {
    ...details,
    api: pattern,
    timeoutMs,
  };
  logBossCollectionStep(step, "START", logDetails);
  try {
    const wait = Promise.resolve(
      startBossResponseWait(pattern, sinceTs, timeoutMs, details.query)
    );
    logBossCollectionStep(step, "SUCCESS", {
      ...logDetails,
      durationMs: Date.now() - startedAt,
    });
    return wait;
  } catch (error) {
    logBossCollectionStep(step, "FAILED", {
      ...logDetails,
      durationMs: Date.now() - startedAt,
      error: toErrorInfo(error),
    });
    throw error;
  }
}

export function isBossJobListUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "zhipin.com" && !hostname.endsWith(".zhipin.com")) {
      return false;
    }
    return parsed.pathname.replace(/\/+$/, "") === "/web/chat/job/list";
  } catch (_error) {
    return false;
  }
}

export function isBossChatPath(url, expectedPath) {
  try {
    const parsed = new URL(String(url || ""));
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "zhipin.com" && !hostname.endsWith(".zhipin.com")) {
      return false;
    }
    return parsed.pathname.replace(/\/+$/, "") ===
      String(expectedPath || "").replace(/\/+$/, "");
  } catch (_error) {
    return false;
  }
}

export function isBossChatPathIn(url, expectedPaths) {
  return (Array.isArray(expectedPaths) ? expectedPaths : [expectedPaths]).some(
    (expectedPath) => isBossChatPath(url, expectedPath)
  );
}

export function isBossPageReadySnapshot({
  tabUrl,
  documentUrl,
  expectedPaths,
  readyState,
  hasBody = true,
  selectorResults = [],
} = {}) {
  if (!isBossChatPathIn(tabUrl, expectedPaths)) return false;
  if (documentUrl && !isBossChatPathIn(documentUrl, expectedPaths)) return false;
  if (!["interactive", "complete"].includes(String(readyState || ""))) {
    return false;
  }
  if (!hasBody) return false;
  return (Array.isArray(selectorResults) ? selectorResults : []).every(
    (matched) => matched === true
  );
}

export function getBossSnapshotStageSkipReason(stage, state = {}) {
  const accountReady = state.account?.ok === true || state.accountDeferred === true;
  const jobsReady =
    state.jobs?.ok === true && state.jobs?.value?.complete === true;

  if (stage === BOSS_SNAPSHOT_STAGE.JOBS && !accountReady) {
    return "account_stage_failed";
  }
  if (
    [BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES, BOSS_SNAPSHOT_STAGE.ACCOUNT_PRIVILEGES].includes(
      stage
    )
  ) {
    if (!accountReady) return "account_stage_failed";
    // 账号级权益通过独立入口读取，延后确认账号时无需等待完整职位列表。
    if (stage === BOSS_SNAPSHOT_STAGE.ACCOUNT_PRIVILEGES && state.accountDeferred) return "";
    if (state.jobs?.ok !== true) return "jobs_stage_failed";
    if (!jobsReady) return "jobs_incomplete";
  }
  return "";
}

export function buildBossPageReadyProbeScript({ readySelectors = [] } = {}) {
  const selectors = (Array.isArray(readySelectors) ? readySelectors : [])
    .filter((selector) => typeof selector === "string" && selector.trim())
    .slice(0, 5);
  return `(function(){
    var selectors = ${JSON.stringify(selectors)};
    function docs() {
      var list = [document];
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        try {
          if (frames[i].contentDocument) list.push(frames[i].contentDocument);
        } catch (error) {}
      }
      return list;
    }
    var documents = docs();
    var selectorResults = selectors.map(function(selector) {
      return documents.some(function(doc) {
        try {
          return doc.querySelector(selector) != null;
        } catch (error) {
          return false;
        }
      });
    });
    return {
      url: String(window.location && window.location.href || ''),
      readyState: String(document.readyState || ''),
      hasBody: !!document.body,
      selectorResults: selectorResults,
      title: String(document.title || '').slice(0, 120)
    };
  })()`;
}

async function waitForBossPageReady(
  tabId,
  expectedPaths,
  timeoutMs,
  signal,
  { readySelectors = [] } = {}
) {
  const paths = Array.isArray(expectedPaths) ? expectedPaths : [expectedPaths];
  const startedAt = Date.now();
  let lastTabUrl = "";
  let lastProbe = null;
  let lastError = null;

  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    try {
      const tabs = await getTabsBridge().list();
      const tab = (Array.isArray(tabs) ? tabs : []).find(
        (item) => item?.id === tabId
      );
      lastTabUrl = tab?.url || "";
      if (tab && isBossChatPathIn(tab.url, paths)) {
        const result = await getAutomationBridge().evalOnTab({
          tabId,
          code: buildBossPageReadyProbeScript({ readySelectors }),
        });
        if (!result?.ok) {
          lastError = result?.error || null;
        } else {
          lastProbe = result.result || null;
          lastError = null;
          if (
            isBossPageReadySnapshot({
              tabUrl: tab.url,
              documentUrl: lastProbe?.url,
              expectedPaths: paths,
              readyState: lastProbe?.readyState,
              hasBody: lastProbe?.hasBody,
              selectorResults: lastProbe?.selectorResults,
            })
          ) {
            return {
              ...lastProbe,
              tabUrl: tab.url,
              durationMs: Date.now() - startedAt,
            };
          }
        }
      }
    } catch (error) {
      lastError = toErrorInfo(error);
    }
    await sleep(BOSS_PAGE_SETTLE_POLL_MS);
  }

  throwIfAborted(signal);
  const probeError = lastError
    ? ` probeError=${lastError.message || JSON.stringify(lastError)}`
    : "";
  fail(
    "BOSS_PAGE_READY_TIMEOUT",
    `BOSS page did not become ready within ${timeoutMs}ms; expected=${paths.join(
      " or "
    )} actual=${lastTabUrl || "tab-not-found"} readyState=${
      lastProbe?.readyState || "unknown"
    } hasBody=${lastProbe?.hasBody === true}${probeError}`
  );
}

async function ensureBossTabPath(tabId, expectedPaths, errorCode) {
  const paths = Array.isArray(expectedPaths)
    ? expectedPaths
    : [expectedPaths];
  const tabs = await getTabsBridge().list();
  const tab = (Array.isArray(tabs) ? tabs : []).find(
    (item) => item?.id === tabId
  );
  if (!tab || !isBossChatPathIn(tab.url, paths)) {
    fail(
      errorCode,
      `BOSS tab left ${paths.join(" or ")}: ${tab?.url || "tab-not-found"}`
    );
  }
}

async function bossPageHasBlockingOverlay(tabId) {
  if (!tabId) return false;
  try {
    const result = await getAutomationBridge().evalOnTab({
      tabId,
      code: buildBossPageOverlayProbeScript(),
    });
    return result?.ok === true && result.result?.blocked === true;
  } catch (_error) {
    return false;
  }
}

async function restoreBossJobListPage(tabId, { force = false } = {}) {
  if (!tabId) return false;
  try {
    const tabs = await getTabsBridge().list();
    const tab = (Array.isArray(tabs) ? tabs : []).find(
      (item) => item?.id === tabId
    );
    if (!tab) return false;
    const hasBlockingOverlay = await bossPageHasBlockingOverlay(tabId);
    if (!force && isBossJobListUrl(tab.url) && !hasBlockingOverlay) {
      return false;
    }
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} restoring BOSS tab to job list after collection ` +
        `force=${force} overlay=${hasBlockingOverlay}`
    );
    await navigateBossMenuTarget(tabId, BOSS_NAVIGATION_TARGET.JOBS, {
      force: force || hasBlockingOverlay,
      timeoutMs: 10_000,
    });
    try {
      await waitForBossPageOverlayToClear(tabId, null, 5000);
    } catch (error) {
      console.warn(
        `${BOSS_COLLECTION_LOG_PREFIX} restored BOSS job list still has an overlay`,
        toErrorInfo(error)
      );
    }
    return true;
  } catch (error) {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} restore BOSS job list failed`,
      toErrorInfo(error)
    );
    return false;
  }
}

async function waitForBossResponse(waitPromise, pattern, signal) {
  const result = await raceWithAbort(waitPromise, signal);
  if (!result?.ok) {
    const code = result?.code === "TIMEOUT" ? "API_TIMEOUT" : result?.code;
    fail(
      code || "API_TIMEOUT",
      result?.message || `wait ${pattern} failed`
    );
  }
  if (Number(result.data?.status) >= 400) {
    fail("API_HTTP_ERROR", `${pattern} returned HTTP ${result.data.status}`);
  }
  if (!result.data?.bodyJson || typeof result.data.bodyJson !== "object") {
    fail("API_BODY_EMPTY", `${pattern} returned an empty/non-JSON body`);
  }
  return result.data;
}

async function waitForBossResponseWithin(
  waitPromise,
  pattern,
  timeoutMs,
  signal
) {
  const responsePromise = waitForBossResponse(waitPromise, pattern, signal);
  responsePromise.catch(() => {});
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new BossSnapshotParseError(
          "API_TIMEOUT",
          `no response matched "${pattern}" within ${timeoutMs}ms after page ready`
        )
      );
    }, timeoutMs);
  });
  try {
    return await raceWithAbort(
      Promise.race([responsePromise, timeoutPromise]),
      signal
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function waitForBossResponseOnPath(
  tabId,
  waitPromise,
  pattern,
  expectedPaths,
  errorCode,
  timeoutMs,
  signal,
  onPoll
) {
  let stopped = false;
  const responsePromise = waitForBossResponseWithin(
    waitPromise,
    pattern,
    timeoutMs,
    signal
  );
  responsePromise.catch(() => {});
  const pathMonitor = (async () => {
    while (!stopped) {
      await sleep(180);
      if (stopped) return;
      throwIfAborted(signal);
      await ensureBossTabPath(tabId, expectedPaths, errorCode);
      if (!stopped && onPoll) await onPoll(() => stopped);
    }
  })();
  pathMonitor.catch(() => {});
  try {
    return await Promise.race([responsePromise, pathMonitor]);
  } finally {
    stopped = true;
  }
}

export function buildFindTextTargetScript({
  text,
  modalText = "",
  attr,
  token,
  allowContains = true,
  rejectNavigation = false,
  allowedNavigationPaths = [],
  preferredSelectors = [],
  scopeSelectors = [],
}) {
  const safePreferredSelectors = (Array.isArray(preferredSelectors)
    ? preferredSelectors
    : []
  ).filter((selector) => typeof selector === "string" && selector.trim());
  const safeScopeSelectors = (Array.isArray(scopeSelectors)
    ? scopeSelectors
    : []
  ).filter((selector) => typeof selector === "string" && selector.trim());
  const safeAllowedNavigationPaths = (Array.isArray(allowedNavigationPaths)
    ? allowedNavigationPaths
    : []
  ).filter((path) => typeof path === "string" && path.trim());
  return `(function(){
    var targetText = ${JSON.stringify(text)};
    var modalText = ${JSON.stringify(modalText)};
    var attr = ${JSON.stringify(attr)};
    var token = ${JSON.stringify(token)};
    var allowContains = ${allowContains ? "true" : "false"};
    var rejectNavigation = ${rejectNavigation ? "true" : "false"};
    var allowedNavigationPaths = ${JSON.stringify(
      safeAllowedNavigationPaths
    )};
    var preferredSelectors = ${JSON.stringify(safePreferredSelectors)};
    var scopeSelectors = ${JSON.stringify(safeScopeSelectors)};
    function norm(el) {
      return String((el && (el.innerText || el.textContent)) || '').replace(/\\s+/g, '').trim();
    }
    function visible(el) {
      if (!el) return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
    }
    function navigatesAway(el) {
      if (!rejectNavigation || !el) return false;
      var currentHref = '';
      try { currentHref = String(window.location && window.location.href || ''); } catch (e) {}
      var node = el;
      for (var level = 0; level < 6 && node; level += 1) {
        if (String(node.tagName || '').toLowerCase() === 'a') {
          var href = String(
            (node.getAttribute && node.getAttribute('href')) || ''
          ).trim();
          if (href && href.charAt(0) !== '#' && !/^javascript:/i.test(href)) {
            try {
              var targetUrl = new URL(href, currentHref || 'https://www.zhipin.com/');
              var currentUrl = new URL(currentHref || 'https://www.zhipin.com/');
              if (
                targetUrl.origin !== currentUrl.origin ||
                targetUrl.pathname !== currentUrl.pathname
              ) {
                var targetPath = targetUrl.pathname.replace(/\\/+$/, "");
                var allowed = allowedNavigationPaths.some(function(path) {
                  return String(path).replace(/\\/+$/, "") === targetPath;
                });
                if (!allowed) return true;
              }
            } catch (e) {
              return true;
            }
          }
        }
        node = node.parentElement;
      }
      return false;
    }
    function docs() {
      var list = [document];
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        try { if (frames[i].contentDocument) list.push(frames[i].contentDocument); } catch (e) {}
      }
      return list;
    }
    var allDocs = docs();
    allDocs.forEach(function(doc) {
      doc.querySelectorAll('[' + attr + ']').forEach(function(el) { el.removeAttribute(attr); });
    });
    var roots = [];
    allDocs.forEach(function(doc) {
      if (!scopeSelectors.length) {
        roots.push(doc);
        return;
      }
      for (var selectorIndex = 0; selectorIndex < scopeSelectors.length; selectorIndex += 1) {
        var scopes = doc.querySelectorAll(scopeSelectors[selectorIndex]);
        for (var scopeIndex = 0; scopeIndex < scopes.length; scopeIndex += 1) {
          roots.push(scopes[scopeIndex]);
        }
      }
    });
    if (!roots.length) {
      return { found: false, reason: 'target-scope-not-found' };
    }
    var preferred = [];
    var exact = [];
    var contains = [];
    roots.forEach(function(root) {
      for (var selectorIndex = 0; selectorIndex < preferredSelectors.length; selectorIndex += 1) {
        var preferredNodes = root.querySelectorAll(preferredSelectors[selectorIndex]);
        for (var preferredIndex = 0; preferredIndex < preferredNodes.length; preferredIndex += 1) {
          var preferredNode = preferredNodes[preferredIndex];
          if (
            norm(preferredNode) !== targetText ||
            !visible(preferredNode) ||
            navigatesAway(preferredNode)
          ) continue;
          var preferredRect = preferredNode.getBoundingClientRect();
          preferred.push({
            el: preferredNode,
            area: preferredRect.width * preferredRect.height
          });
        }
      }
      var nodes = root.querySelectorAll('button,a,[role="button"],li,span,div');
      for (var i = 0; i < nodes.length; i += 1) {
        var el = nodes[i];
        var textValue = norm(el);
        if (!textValue || !visible(el)) continue;
        if (navigatesAway(el)) continue;
        var r = el.getBoundingClientRect();
        var item = { el: el, area: r.width * r.height };
        if (textValue === targetText) exact.push(item);
        else if (allowContains && textValue.indexOf(targetText) >= 0) contains.push(item);
      }
    });
    var list = preferredSelectors.length ? preferred : exact.length ? exact : contains;
    if (!list.length) return { found: false };
    list.sort(function(a, b) { return a.area - b.area; });
    var target = list[0].el;
    for (var level = 0; !preferred.length && level < 5 && target; level += 1) {
      var tag = String(target.tagName || '').toLowerCase();
      var role = String(target.getAttribute && target.getAttribute('role') || '').toLowerCase();
      if (tag === 'button' || tag === 'a' || role === 'button') break;
      var p = target.parentElement;
      if (!p || !norm(p) || norm(p).length > targetText.length + 12) break;
      target = p;
    }
    if (modalText && norm(target).indexOf(modalText) < 0) {
      var modal = allDocs.map(function(doc) {
        var nodes = doc.querySelectorAll('div,section,article');
        var best = null;
        for (var i = 0; i < nodes.length; i += 1) {
          var value = norm(nodes[i]);
          if (value.indexOf(modalText) < 0 || !visible(nodes[i])) continue;
          var r = nodes[i].getBoundingClientRect();
          if (!best || r.width * r.height < best.area) best = { el: nodes[i], area: r.width * r.height };
        }
        return best;
      }).filter(Boolean).sort(function(a, b) { return a.area - b.area; })[0];
      if (!modal) return { found: false, reason: 'modal-not-found' };
    }
    try { target.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) {}
    target.setAttribute(attr, token);
    // 仅记录可信点击命中的已知样式和埋点，不读取页面文案或账号信息。
    if (preferred.length && target.getAttribute('ka') === 'header_nav_rights' && target.addEventListener) {
      var observe = function(event) {
        if (!event.isTrusted) return;
        var hit = event.target;
        var label = hit.classList && hit.classList.contains('label-name');
        var rights = hit.getAttribute && hit.getAttribute('ka') === 'header_nav_rights';
        target.__ikzRightsHit = (label ? 'LABEL_NAME' : 'OTHER') +
          (rights ? '_HEADER_NAV_RIGHTS' : '_OTHER');
        target.removeEventListener('click', observe, true);
      };
      delete target.__ikzRightsHit;
      target.addEventListener('click', observe, true);
      setTimeout(function(){ target.removeEventListener('click', observe, true); }, 3000);
    }
    var targetRect = target.getBoundingClientRect();
    return {
      found: true,
      selector: '[' + attr + '="' + token + '"]',
      text: norm(target),
      visible: visible(target),
      x: Math.max(1, Math.min(window.innerWidth - 2, targetRect.left + targetRect.width / 2)),
      y: Math.max(1, Math.min(window.innerHeight - 2, targetRect.top + targetRect.height / 2))
    };
  })()`;
}

async function markBossTextTarget(tabId, text, opts = {}) {
  const attr = "data-ikz-boss-snapshot-target";
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const result = await getAutomationBridge().evalOnTab({
    tabId,
    code: buildFindTextTargetScript({
      text,
      modalText: opts.modalText || "",
      attr,
      token,
      allowContains: opts.allowContains !== false,
      rejectNavigation: opts.rejectNavigation === true,
      allowedNavigationPaths: opts.allowedNavigationPaths || [],
      preferredSelectors: opts.preferredSelectors || [],
      scopeSelectors: opts.scopeSelectors || [],
    }),
  });
  if (!result?.ok) {
    fail(
      result?.error?.code || "EVAL_FAILED",
      result?.error?.message || `find ${text} failed`
    );
  }
  if (!result.result?.found) {
    fail("TARGET_NOT_FOUND", `BOSS target not found: ${text}`);
  }
  return result.result;
}

export function buildBossPageOverlayProbeScript({
  selector = ".iframe-box-shade",
} = {}) {
  return `(function(){
    var selector = ${JSON.stringify(String(selector || ".iframe-box-shade"))};
    function docs() {
      var list = [{ doc: document, label: "main" }];
      var frames = document.querySelectorAll("iframe");
      for (var i = 0; i < frames.length; i += 1) {
        try {
          if (frames[i].contentDocument) {
            list.push({
              doc: frames[i].contentDocument,
              label: frames[i].src || ("iframe[" + i + "]"),
            });
          }
        } catch (e) {}
      }
      return list;
    }
    function visible(el) {
      if (!el) return false;
      var rect = el.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return false;
      var style = null;
      try {
        var view = el.ownerDocument && el.ownerDocument.defaultView;
        style = view && view.getComputedStyle(el);
      } catch (e) {}
      if (!style) return true;
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.visibility !== "collapse" &&
        Number(style.opacity == null ? 1 : style.opacity) > 0 &&
        style.pointerEvents !== "none"
      );
    }
    var overlays = [];
    docs().forEach(function(entry) {
      entry.doc.querySelectorAll(selector).forEach(function(el) {
        if (!visible(el)) return;
        var rect = el.getBoundingClientRect();
        overlays.push({
          frame: entry.label,
          className: String(el.className || "").slice(0, 120),
          rect: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
        });
      });
    });
    return {
      blocked: overlays.length > 0,
      count: overlays.length,
      overlays: overlays.slice(0, 3),
    };
  })()`;
}

async function waitForBossPageOverlayToClear(
  tabId,
  signal,
  timeoutMs = DEFAULT_API_TIMEOUT_MS
) {
  const startedAt = Date.now();
  let lastProbe = null;
  let probeError = null;
  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    try {
      const result = await getAutomationBridge().evalOnTab({
        tabId,
        code: buildBossPageOverlayProbeScript(),
      });
      if (!result?.ok) {
        probeError = result?.error || null;
        await sleep(BOSS_PAGE_SETTLE_POLL_MS);
        continue;
      }
      lastProbe = result.result || null;
      probeError = null;
      if (!lastProbe?.blocked) return lastProbe;
    } catch (error) {
      probeError = toErrorInfo(error);
    }
    await sleep(BOSS_PAGE_SETTLE_POLL_MS);
  }
  throwIfAborted(signal);
  const overlaySummary = (lastProbe?.overlays || [])
    .map((item) => `${item.frame || "unknown"}:${item.className || "unknown"}`)
    .join(",");
  fail(
    "BOSS_PAGE_OCCLUDED",
    `BOSS page loading overlay did not clear within ${timeoutMs}ms; ` +
      `count=${lastProbe?.count || 0}` +
      (overlaySummary ? ` overlays=${overlaySummary}` : "") +
      (probeError ? ` probeError=${probeError.message || probeError}` : "")
  );
}

async function closeBossRightsDrawerOrFail(tabId, step, signal, allowedPaths) {
  return runBossCollectionStep(step, async () => {
    const result = await closeBossRightsDrawer(tabId, {
      signal,
      allowedPaths,
      onDiagnostic: (details) => logBossCollectionStep(step, "PROBE", details),
      openWaitMs: 1_200,
      closeTimeoutMs: 3_000,
      pollMs: 100,
    });
    if (!result?.closed) {
      fail(
        result?.errorCode || "BOSS_RIGHTS_DRAWER_CLOSE_FAILED",
        result?.errorMessage || "关闭 BOSS 权益抽屉失败"
      );
    }
    return result;
  });
}

// 只清理已存在的权益抽屉。清理错误独立记录，不覆盖引发清理的采集错误。
export async function clearResidualBossRights(tabId, ctx, step, allowedPaths) {
  const { signal, store } = ctx;
  const checkSession = () => {
    throwIfAborted(signal);
    if (!isBossLoggedIn(store)) fail("BOSS_LOGIN_CYCLE_ENDED", "BOSS 已退出登录");
  };
  return runBossCollectionStep(step, async () => {
    checkSession();
    let lastState;
    const result = await closeBossRightsDrawer(tabId, {
      signal,
      onlyIfPresent: true,
      allowedPaths,
      onInspect(probe) {
        checkSession();
        const state = probe.drawerType || (probe.shadeVisible ? "SHADE_ONLY" : "CLEAR");
        if (state !== lastState) logBossCollectionStep(step, "OBSERVED", { state });
        lastState = state;
      },
      onAction(state, attempt) {
        checkSession();
        logBossCollectionStep(step, "CLICK", { state, batchNo: attempt });
      },
    });
    checkSession();
    if (!result.closed) fail(result.errorCode, result.errorMessage);
    logBossCollectionStep(step, "RESULT", {
      status: result.skipped ? "NO_DRAWER" : "CLOSED",
    });
  });
}

export async function recoverBossRightsFailure(tabId, ctx, step, original, paths) {
  throwIfAborted(ctx.signal);
  const { code, message } = original;
  // 常规关闭已包含一次安全补点，不能再次对同一残留抽屉连续点击。
  if (code === "SYSTEM_SUSPEND" || code === BOSS_VERIFICATION_REQUIRED ||
      String(code).endsWith("_ROUTE_CHANGED") || String(code).startsWith("BOSS_RIGHTS_DRAWER_")) {
    fail(code, message);
  }
  try {
    await clearResidualBossRights(tabId, ctx, step, paths);
  } catch {
    throwIfAborted(ctx.signal);
    fail(code, message);
  }
}

export function buildFindBossJobOperationTriggerScript({
  jobName,
  cardAttr,
  cardToken,
  triggerAttr,
  triggerToken,
}) {
  return `(function(){
    var jobName = ${JSON.stringify(jobName)};
    var cardAttr = ${JSON.stringify(cardAttr)};
    var cardToken = ${JSON.stringify(cardToken)};
    var triggerAttr = ${JSON.stringify(triggerAttr)};
    var triggerToken = ${JSON.stringify(triggerToken)};
    function norm(el) {
      return String((el && (el.innerText || el.textContent)) || '').replace(/\\s+/g, '').trim();
    }
    function visible(el) {
      if (!el || el.isConnected === false) return false;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      var style = null;
      try {
        var ownerView = el.ownerDocument && el.ownerDocument.defaultView;
        style = ownerView && ownerView.getComputedStyle
          ? ownerView.getComputedStyle(el)
          : null;
      } catch (e) {}
      var opacity = style && style.opacity !== '' ? Number(style.opacity) : 1;
      if (
        style && (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.visibility === 'collapse' ||
          style.pointerEvents === 'none' ||
          (Number.isFinite(opacity) && opacity <= 0)
        )
      ) return false;
      try {
        if (
          el.checkVisibility &&
          !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        ) return false;
      } catch (e) {}
      return (
        r.right > 0 &&
        r.bottom > 0 &&
        r.left < window.innerWidth &&
        r.top < window.innerHeight
      );
    }
    function docs() {
      var list = [document];
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        try { if (frames[i].contentDocument) list.push(frames[i].contentDocument); } catch (e) {}
      }
      return list;
    }
    function findTrigger(root) {
      // 只接受真实的“更多”按钮。职位卡片容器或弹层本身都不是可点击入口，
      // 找不到时必须失败，不能把卡片中心当成操作按钮点击。
      var selectors = ['.more-operate'];
      for (var selectorIndex = 0; selectorIndex < selectors.length; selectorIndex += 1) {
        var nodes = root.querySelectorAll(selectors[selectorIndex]);
        var best = null;
        for (var i = 0; i < nodes.length; i += 1) {
          if (!visible(nodes[i])) continue;
          var r = nodes[i].getBoundingClientRect();
          var area = r.width * r.height;
          if (!best || area < best.area) best = { el: nodes[i], area: area };
        }
        if (best) return best.el;
      }
      return null;
    }
    var allDocs = docs();
    allDocs.forEach(function(doc) {
      doc.querySelectorAll('[' + cardAttr + '],[' + triggerAttr + ']').forEach(function(el) {
        el.removeAttribute(cardAttr);
        el.removeAttribute(triggerAttr);
      });
    });
    var title = null;
    for (var docIndex = 0; docIndex < allDocs.length && !title; docIndex += 1) {
      var candidates = allDocs[docIndex].querySelectorAll('.job-name,span,a,div,strong,p');
      var bestTitle = null;
      for (var candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
        var candidate = candidates[candidateIndex];
        if (norm(candidate) !== jobName || !visible(candidate)) continue;
        var candidateRect = candidate.getBoundingClientRect();
        var candidateArea = candidateRect.width * candidateRect.height;
        if (!bestTitle || candidateArea < bestTitle.area) {
          bestTitle = { el: candidate, area: candidateArea };
        }
      }
      if (bestTitle) title = bestTitle.el;
    }
    if (!title) {
      return { found: false, reason: 'job-title-not-found' };
    }
    var card = title;
    var trigger = null;
    for (var level = 0; level < 14 && card; level += 1) {
      trigger = findTrigger(card);
      if (trigger) break;
      card = card.parentElement;
    }
    if (!trigger || !card) {
      return { found: false, reason: 'job-operation-trigger-not-found' };
    }
    card.setAttribute(cardAttr, cardToken);
    trigger.setAttribute(triggerAttr, triggerToken);
    try { trigger.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) {}
    var triggerRect = trigger.getBoundingClientRect();
    var frameX = 0;
    var frameY = 0;
    try {
      var frameWindow = trigger.ownerDocument && trigger.ownerDocument.defaultView;
      while (frameWindow && frameWindow.frameElement) {
        var frameRect = frameWindow.frameElement.getBoundingClientRect();
        frameX += frameRect.left;
        frameY += frameRect.top;
        frameWindow = frameWindow.parent;
      }
    } catch (e) {}
    return {
      found: true,
      cardSelector: '[' + cardAttr + '="' + cardToken + '"]',
      triggerSelector: '[' + triggerAttr + '="' + triggerToken + '"]',
      triggerClass: String(trigger.className || ''),
      x: Math.max(1, Math.min(window.innerWidth - 2, frameX + triggerRect.left + triggerRect.width / 2)),
      y: Math.max(1, Math.min(window.innerHeight - 2, frameY + triggerRect.top + triggerRect.height / 2))
    };
  })()`;
}

export function buildFindJobActionNearTitleScript({
  jobName,
  attr,
  token,
  cardAttr,
  cardToken,
  scopeSelectors = [],
  rejectNavigation = false,
}) {
  return `(function(){
    var jobName = ${JSON.stringify(jobName)};
    var attr = ${JSON.stringify(attr)};
    var token = ${JSON.stringify(token)};
    var cardAttr = ${JSON.stringify(cardAttr)};
    var cardToken = ${JSON.stringify(cardToken)};
    var scopeSelectors = ${JSON.stringify(
      Array.isArray(scopeSelectors) ? scopeSelectors : []
    )};
    var rejectNavigation = ${rejectNavigation ? "true" : "false"};
    function norm(el) {
      return String((el && (el.innerText || el.textContent)) || '').replace(/\\s+/g, '').trim();
    }
    function visible(el) {
      if (!el || el.isConnected === false) return false;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      var style = null;
      try {
        var ownerView = el.ownerDocument && el.ownerDocument.defaultView;
        style = ownerView && ownerView.getComputedStyle
          ? ownerView.getComputedStyle(el)
          : null;
      } catch (e) {}
      var opacity = style && style.opacity !== '' ? Number(style.opacity) : 1;
      if (
        style && (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          style.visibility === 'collapse' ||
          style.pointerEvents === 'none' ||
          (Number.isFinite(opacity) && opacity <= 0)
        )
      ) return false;
      try {
        if (
          el.checkVisibility &&
          !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        ) return false;
      } catch (e) {}
      return (
        r.right > 0 &&
        r.bottom > 0 &&
        r.left < window.innerWidth &&
        r.top < window.innerHeight
      );
    }
    function navigatesAway(el) {
      if (!rejectNavigation || !el) return false;
      var currentHref = '';
      try { currentHref = String(window.location && window.location.href || ''); } catch (e) {}
      var node = el;
      for (var level = 0; level < 6 && node; level += 1) {
        if (String(node.tagName || '').toLowerCase() === 'a') {
          var href = String(
            (node.getAttribute && node.getAttribute('href')) || ''
          ).trim();
          if (href && href.charAt(0) !== '#' && !/^javascript:/i.test(href)) {
            try {
              var targetUrl = new URL(href, currentHref || 'https://www.zhipin.com/');
              var currentUrl = new URL(currentHref || 'https://www.zhipin.com/');
              if (
                targetUrl.origin !== currentUrl.origin ||
                targetUrl.pathname !== currentUrl.pathname
              ) {
                return true;
              }
            } catch (e) {
              return true;
            }
          }
        }
        node = node.parentElement;
      }
      return false;
    }
    function docs() {
      var list = [document];
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        try { if (frames[i].contentDocument) list.push(frames[i].contentDocument); } catch (e) {}
      }
      return list;
    }
    function findAction(root) {
      // “更多”是打开菜单的触发器，不是权益入口。找不到“剩余权益”时必须
      // 失败，避免再次点击触发器或落到职位卡片上。
      var labels = ['剩余权益'];
      var nodes = root.querySelectorAll('button,a,li,[role="button"],[role="menuitem"],span,div');
      for (var labelIndex = 0; labelIndex < labels.length; labelIndex += 1) {
        var best = null;
        for (var i = 0; i < nodes.length; i += 1) {
          if (
            norm(nodes[i]) !== labels[labelIndex] ||
            !visible(nodes[i]) ||
            navigatesAway(nodes[i])
          ) continue;
          var r = nodes[i].getBoundingClientRect();
          if (!best || r.width * r.height < best.area) {
            best = { el: nodes[i], area: r.width * r.height };
          }
        }
        if (best) {
          var action = best.el;
          for (var level = 0; level < 5 && action; level += 1) {
            var tag = String(action.tagName || '').toLowerCase();
            var role = String(
              (action.getAttribute && action.getAttribute('role')) || ''
            ).toLowerCase();
            if (
              tag === 'button' ||
              tag === 'a' ||
              tag === 'li' ||
              role === 'button' ||
              role === 'menuitem'
            ) {
              break;
            }
            var parent = action.parentElement;
            if (!parent || norm(parent) !== labels[labelIndex]) break;
            action = parent;
          }
          return action;
        }
      }
      return null;
    }
    var allDocs = docs();
    allDocs.forEach(function(doc) {
      doc.querySelectorAll('[' + attr + '],[' + cardAttr + ']').forEach(function(el) {
        el.removeAttribute(attr);
        el.removeAttribute(cardAttr);
      });
    });
    var title = null;
    for (var docIndex = 0; docIndex < allDocs.length && !title; docIndex += 1) {
      var candidates = allDocs[docIndex].querySelectorAll('span,a,div,strong,p');
      var best = null;
      for (var candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
        var candidate = candidates[candidateIndex];
        if (norm(candidate) !== jobName || !visible(candidate)) continue;
        var candidateRect = candidate.getBoundingClientRect();
        var area = candidateRect.width * candidateRect.height;
        if (!best || area < best.area) best = { el: candidate, area: area };
      }
      if (best) title = best.el;
    }
    if (!title) {
      return { found: false, reason: 'job-title-not-found-after-hover' };
    }
    var card = title;
    var action = null;
    var scope = null;
    if (scopeSelectors.length) {
      for (
        var scopeIndex = 0;
        scopeIndex < scopeSelectors.length && !action;
        scopeIndex += 1
      ) {
        for (
          var scopeDocIndex = 0;
          scopeDocIndex < allDocs.length && !action;
          scopeDocIndex += 1
        ) {
          var scopes = allDocs[scopeDocIndex].querySelectorAll(
            scopeSelectors[scopeIndex]
          );
          for (
            var scopeNodeIndex = 0;
            scopeNodeIndex < scopes.length && !action;
            scopeNodeIndex += 1
          ) {
            var candidateScope = scopes[scopeNodeIndex];
            action = findAction(candidateScope);
            if (action) scope = candidateScope;
          }
        }
      }
      if (!scope) return { found: false, reason: 'job-action-scope-not-found' };
      card = scope;
    } else {
      for (var level = 0; level < 14 && card; level += 1) {
        action = findAction(card);
        if (action) break;
        card = card.parentElement;
      }
    }
    if (!action || !card) return { found: false, reason: 'job-action-not-found' };
    card.setAttribute(cardAttr, cardToken);
    action.setAttribute(attr, token);
    try { action.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) {}
    return {
      found: true,
      actionText: norm(action),
      actionSelector: '[' + attr + '="' + token + '"]',
      cardSelector: '[' + cardAttr + '="' + cardToken + '"]',
      actionVisible: visible(action)
    };
  })()`;
}

async function waitForBossJobOperationTrigger(
  tabId,
  jobName,
  signal,
  timeoutMs = 6000
) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    try {
      const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const result = await getAutomationBridge().evalOnTab({
        tabId,
        code: buildFindBossJobOperationTriggerScript({
          jobName,
          cardAttr: "data-ikz-boss-snapshot-operation-card",
          cardToken: `${token}-card`,
          triggerAttr: "data-ikz-boss-snapshot-operation-trigger",
          triggerToken: `${token}-trigger`,
        }),
      });
      if (!result?.ok) {
        fail(
          result?.error?.code || "EVAL_FAILED",
          result?.error?.message || `find BOSS job operation trigger failed: ${jobName}`
        );
      }
      if (result.result?.found) return result.result;
      lastError = new BossSnapshotParseError(
        result.result?.reason || "JOB_OPERATION_TRIGGER_NOT_FOUND",
        `job operation trigger not found: ${jobName}`
      );
    } catch (error) {
      lastError = error;
      await sleep(250);
    }
  }
  throw (
    lastError ||
    fail(
      "JOB_OPERATION_TRIGGER_NOT_FOUND",
      `BOSS job operation trigger not found: ${jobName}`
    )
  );
}

async function waitForBossJobActionTarget(
  tabId,
  jobName,
  signal,
  timeoutMs = 4000,
  scopeSelectors = []
) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    const attr = "data-ikz-boss-snapshot-action";
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = await getAutomationBridge().evalOnTab({
      tabId,
      code: buildFindJobActionNearTitleScript({
        jobName,
        attr,
        token,
        cardAttr: "data-ikz-boss-snapshot-action-card",
        cardToken: `${token}-card`,
        scopeSelectors,
        rejectNavigation: true,
      }),
    });
    if (!result?.ok) {
      fail(
        result?.error?.code || "EVAL_FAILED",
        result?.error?.message || "find job action failed"
      );
    }
    if (result.result?.found) return result.result;
    lastError = new BossSnapshotParseError(
      result.result?.reason || "JOB_ACTION_NOT_FOUND",
      `job action not found after opening operation trigger: ${jobName}`
    );
    await sleep(200);
  }
  throw lastError;
}

export function buildBossJobActionMenuStateScript({
  jobName,
  triggerSelector,
}) {
  return `(function(){
    var jobName = ${JSON.stringify(jobName)};
    var triggerSelector = ${JSON.stringify(triggerSelector)};
    function norm(el) {
      return String((el && (el.innerText || el.textContent)) || '').replace(/\\s+/g, '').trim();
    }
    function info(el) {
      if (!el) return null;
      var rect = el.getBoundingClientRect();
      return {
        tag: String(el.tagName || '').toLowerCase(),
        className: String(el.className || '').slice(0, 120),
        text: norm(el).slice(0, 80),
        rect: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        },
        hovered: (function() {
          try { return !!el.matches(':hover'); } catch (e) { return false; }
        })()
      };
    }
    function docs() {
      var list = [document];
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i += 1) {
        try { if (frames[i].contentDocument) list.push(frames[i].contentDocument); } catch (e) {}
      }
      return list;
    }
    var allDocs = docs();
    var ownerDoc = null;
    var trigger = null;
    var titleCount = 0;
    for (var docIndex = 0; docIndex < allDocs.length; docIndex += 1) {
      var doc = allDocs[docIndex];
      if (!trigger) trigger = doc.querySelector(triggerSelector);
      if (trigger && !ownerDoc) ownerDoc = doc;
      var titles = doc.querySelectorAll('.job-name');
      for (var titleIndex = 0; titleIndex < titles.length; titleIndex += 1) {
        if (norm(titles[titleIndex]) === jobName) titleCount += 1;
      }
    }
    if (!trigger || !ownerDoc) {
      return { titleCount: titleCount, triggerFound: false };
    }
    var rect = trigger.getBoundingClientRect();
    var hit = null;
    try {
      hit = ownerDoc.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2
      );
    } catch (e) {}
    var popover = trigger.querySelector('bzl-popover, .operate-popover');
    var actions = [];
    var nodes = ownerDoc.querySelectorAll('li,[role="menuitem"],button,a,span,div');
    for (var nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += 1) {
      if (norm(nodes[nodeIndex]) !== '剩余权益') continue;
      var actionInfo = info(nodes[nodeIndex]);
      if (actionInfo.rect.width > 0 && actionInfo.rect.height > 0) actions.push(actionInfo);
    }
    return {
      titleCount: titleCount,
      triggerFound: true,
      trigger: info(trigger),
      pointerHit: info(hit),
      pointerInsideTrigger: !!(hit && trigger.contains(hit)),
      popoverOpen: popover ? popover.getAttribute('open') : null,
      popover: info(popover),
      actionCount: actions.length,
      actions: actions.slice(0, 3)
    };
  })()`;
}

async function readBossJobActionMenuState(tabId, jobName, triggerSelector) {
  try {
    const result = await getAutomationBridge().evalOnTab({
      tabId,
      code: buildBossJobActionMenuStateScript({ jobName, triggerSelector }),
    });
    return result?.ok ? result.result : { error: result?.error || null };
  } catch (error) {
    return { error: toErrorInfo(error) };
  }
}

export async function hoverBossTabPoint(tabId, x, y) {
  const automation = getAutomationBridge();
  const point = {
    x: Math.max(1, Math.round(x)),
    y: Math.max(1, Math.round(y)),
  };
  if (automation?.sendCdp) {
    const approach = {
      x: Math.max(1, point.x - 3),
      y: Math.max(1, point.y - 3),
    };
    const baseParams = {
      type: "mouseMoved",
      button: "none",
      buttons: 0,
      modifiers: 0,
    };
    const first = await automation.sendCdp({
      tabId,
      method: "Input.dispatchMouseEvent",
      params: { ...baseParams, ...approach },
    });
    if (first?.ok) {
      await sleep(40);
      const active = await automation.sendCdp({
        tabId,
        method: "Input.dispatchMouseEvent",
        params: { ...baseParams, ...point },
      });
      if (active?.ok) return { ok: true, via: "cdp" };
    }
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} CDP hover failed, falling back to native input`,
      first?.error || null
    );
  }
  const result = await automation.mouseWheel({
    tabId,
    x: point.x,
    y: point.y,
    deltaY: 0,
  });
  return { ...result, via: "native-input" };
}

export function buildBossPaginationScrollIntoViewScript({
  selector,
  fallbackSelector = BOSS_JOB_NEXT_PAGE_SELECTOR,
} = {}) {
  return `(function(){
    var selectors = [${JSON.stringify(String(selector || ""))}, ${JSON.stringify(
      String(fallbackSelector || "")
    )}].filter(function(value, index, list) {
      return value && list.indexOf(value) === index;
    });
    function querySelectorDeep(doc, selector) {
      var parts = selector.split(/\\s*>>>\\s*/).filter(function(part) {
        return part && part.trim();
      });
      if (!parts.length) return null;
      if (parts.length === 1) return doc.querySelector(selector);
      var current = [];
      var firstNodes = doc.querySelectorAll(parts[0]);
      for (var i = 0; i < firstNodes.length; i += 1) current.push(firstNodes[i]);
      for (var partIndex = 1; partIndex < parts.length; partIndex += 1) {
        var next = [];
        for (var nodeIndex = 0; nodeIndex < current.length; nodeIndex += 1) {
          var root = current[nodeIndex] && current[nodeIndex].shadowRoot;
          if (!root) continue;
          var matched = root.querySelectorAll(parts[partIndex]);
          for (var matchIndex = 0; matchIndex < matched.length; matchIndex += 1) {
            next.push(matched[matchIndex]);
          }
        }
        current = next;
        if (!current.length) break;
      }
      return current[0] || null;
    }
    function collectDocuments(doc, depth, list) {
      if (!doc || depth > 2) return;
      list.push(doc);
      var frames = doc.querySelectorAll("iframe");
      for (var i = 0; i < frames.length; i += 1) {
        try {
          if (frames[i].contentDocument) {
            collectDocuments(frames[i].contentDocument, depth + 1, list);
          }
        } catch (e) {}
      }
    }
    function rectInfo(el) {
      var rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      };
    }
    var documents = [];
    collectDocuments(document, 0, documents);
    var target = null;
    var targetSelector = "";
    for (var selectorIndex = 0; selectorIndex < selectors.length && !target; selectorIndex += 1) {
      for (var documentIndex = 0; documentIndex < documents.length && !target; documentIndex += 1) {
        try {
          target = querySelectorDeep(documents[documentIndex], selectors[selectorIndex]);
          if (target) targetSelector = selectors[selectorIndex];
        } catch (e) {}
      }
    }
    if (!target) return { ok: false, reason: "pagination-next-not-found", selectors: selectors };
    var before = rectInfo(target);
    var frameWindow = target.ownerDocument && target.ownerDocument.defaultView;
    try {
      target.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
    } catch (e) {
      return {
        ok: false,
        reason: "scrollIntoView-failed",
        message: e && e.message ? e.message : String(e),
        selector: targetSelector,
        before: before
      };
    }
    var after = rectInfo(target);
    return {
      ok: true,
      selector: targetSelector,
      before: before,
      after: after,
      frameSrc: String(
        (frameWindow && frameWindow.location && frameWindow.location.href) || ""
      )
    };
  })()`;
}

async function markBossJobActionTarget(tabId, jobName, signal) {
  const trigger = await waitForBossJobOperationTrigger(
    tabId,
    jobName,
    signal
  );
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} click action trigger job=${jobName} class=${trigger.triggerClass || "unknown"} x=${Math.round(trigger.x)} y=${Math.round(trigger.y)}`
  );
  const clicked = await runBossCollectionStep(
    "purchased.click_more",
    async () =>
      getAutomationBridge().clickOnTab({
        tabId,
        selector: trigger.triggerSelector,
        requireVisible: true,
        pressHoldMs: 60,
      }),
    { jobName, selector: trigger.triggerSelector }
  );
  if (!clicked?.ok) {
    fail(
      clicked?.error?.code || "JOB_OPERATION_CLICK_FAILED",
      clicked?.error?.message || `click BOSS job operation trigger failed: ${jobName}`
    );
  }
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} action trigger clicked via=cdp job=${jobName}`
  );
  await sleep(350);
  throwIfAborted(signal);
  try {
    return await runBossCollectionStep(
      "purchased.wait_menu_after_click",
      async () =>
        waitForBossJobActionTarget(
          tabId,
          jobName,
          signal,
          2500,
          [trigger.triggerSelector, trigger.cardSelector]
        ),
      { jobName }
    );
  } catch (clickError) {
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} action menu did not open after click, retrying with hover job=${jobName}`,
      toErrorInfo(clickError)
    );
  }

  const hover = await runBossCollectionStep(
    "purchased.hover_more",
    async () => hoverBossTabPoint(tabId, trigger.x, trigger.y),
    { jobName, x: Math.round(trigger.x), y: Math.round(trigger.y) }
  );
  if (!hover?.ok) {
    fail(
      hover?.error?.code || "JOB_HOVER_FAILED",
      hover?.error?.message || `hover BOSS job operation trigger failed: ${jobName}`
    );
  }
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} action trigger hovered via=${hover.via} job=${jobName}`
  );
  await sleep(450);
  throwIfAborted(signal);
  try {
    return await runBossCollectionStep(
      "purchased.wait_menu_after_hover",
      async () =>
        waitForBossJobActionTarget(
          tabId,
          jobName,
          signal,
          2500,
          [trigger.triggerSelector, trigger.cardSelector]
        ),
      { jobName }
    );
  } catch (error) {
    const diagnostic = await readBossJobActionMenuState(
      tabId,
      jobName,
      trigger.triggerSelector
    );
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} action menu diagnostic job=${jobName}`,
      {
        titleCount: diagnostic?.titleCount || 0,
        triggerFound: diagnostic?.triggerFound === true,
        pointerInsideTrigger: diagnostic?.pointerInsideTrigger === true,
        popoverOpen: diagnostic?.popoverOpen ?? null,
        actionCount: diagnostic?.actionCount || 0,
      }
    );
    throw error;
  }
}

export function buildBossPaginationProbeScript({
  attr = "data-ikz-boss-next-page",
  token = String(Date.now()),
} = {}) {
  return `(function(){
    var attr = ${JSON.stringify(String(attr || "data-ikz-boss-next-page"))};
    var token = ${JSON.stringify(String(token || ""))};
    var markerToken = String(token || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "_");
    function parseNumber(value) {
      var match = String(value == null ? "" : value).replace(/,/g, "").match(/-?\\d+(?:\\.\\d+)?/);
      return match ? Number(match[0]) : null;
    }
    function frameOffset(win) {
      var x = 0, y = 0, cur = win;
      while (cur && cur.frameElement) {
        var rect = cur.frameElement.getBoundingClientRect();
        x += rect.left; y += rect.top; cur = cur.parent;
      }
      return { x: x, y: y };
    }
    function frameScrollPoint(win) {
      var x = 0, y = 0, width = 0, height = 0, cur = win;
      while (cur && cur.frameElement) {
        var rect = cur.frameElement.getBoundingClientRect();
        x += rect.left; y += rect.top;
        width = rect.width; height = rect.height;
        cur = cur.parent;
      }
      var viewportWidth = window.innerWidth || 0;
      var viewportHeight = window.innerHeight || 0;
      if (!(width > 0 && height > 0)) {
        return {
          x: Math.max(1, Math.min(Math.max(1, viewportWidth - 2), viewportWidth / 2)),
          y: Math.max(1, Math.min(Math.max(1, viewportHeight - 2), viewportHeight / 2)),
          viewportWidth: viewportWidth,
          viewportHeight: viewportHeight
        };
      }
      return {
        x: Math.max(1, Math.min(Math.max(1, viewportWidth - 2), x + width / 2)),
        y: Math.max(1, Math.min(Math.max(1, viewportHeight - 2), y + height / 2)),
        viewportWidth: viewportWidth,
        viewportHeight: viewportHeight
      };
    }
    function collectDocuments(doc, win, depth, list) {
      if (!doc || depth > 2) return;
      list.push({ doc: doc, win: win || window });
      var frames = doc.querySelectorAll("iframe");
      for (var i = 0; i < frames.length; i += 1) {
        try {
          if (frames[i].contentDocument && frames[i].contentWindow) {
            collectDocuments(frames[i].contentDocument, frames[i].contentWindow, depth + 1, list);
          }
        } catch (e) {}
      }
    }
    function partTokens(node) {
      return String((node && node.getAttribute && node.getAttribute("part")) || "")
        .split(/\\s+/)
        .filter(Boolean);
    }
    function isDisabled(button) {
      var className = String((button && button.className) || "");
      var ariaDisabled = String((button && button.getAttribute && button.getAttribute("aria-disabled")) || "");
      return Boolean(
        button &&
        (button.disabled === true ||
          className.split(/\\s+/).indexOf("pagination__arrow--disabled") >= 0 ||
          ariaDisabled.toLowerCase() === "true")
      );
    }
    function markerSelector() {
      return "bzl-pagination >>> [" + attr + '="' + markerToken + '"]';
    }
    function totalText(doc) {
      var node = doc.querySelector(".page-content .total-num") || doc.querySelector(".total-num");
      return String((node && (node.textContent || node.innerText)) || "").trim();
    }
    var entries = [];
    collectDocuments(document, window, 0, entries);
    var diagnostics = [];
    var buttons = [];
    entries.forEach(function(entry) {
      var hosts = entry.doc.querySelectorAll("bzl-pagination");
      diagnostics.push("frames=" + entries.length + " paginationHosts=" + hosts.length);
      for (var hostIndex = 0; hostIndex < hosts.length; hostIndex += 1) {
        var host = hosts[hostIndex];
        var root = host.shadowRoot;
        if (!root) {
          diagnostics.push("paginationHost[" + hostIndex + "] shadowRoot=null");
          continue;
        }
        var shadowButtons = root.querySelectorAll("button");
        var nextButton = null;
        for (var buttonIndex = 0; buttonIndex < shadowButtons.length; buttonIndex += 1) {
          if (partTokens(shadowButtons[buttonIndex]).indexOf("next") >= 0) {
            nextButton = shadowButtons[buttonIndex];
            break;
          }
        }
        if (!nextButton) {
          diagnostics.push("paginationHost[" + hostIndex + "] nextButton=null");
          continue;
        }
        var active = root.querySelector(".pagination__item--active");
        var page = parseNumber(host.getAttribute("page"));
        if (page == null) page = parseNumber(active && (active.textContent || active.innerText));
        var text = totalText(entry.doc);
        var totalMatch = text.match(/共\\s*(\\d+)\\s*个职位/);
        var sizeMatch = text.match(/每页\\s*(\\d+)\\s*个/);
        var rect = nextButton.getBoundingClientRect();
        var offset = frameOffset(entry.win);
        var scrollPoint = frameScrollPoint(entry.win);
        var x = offset.x + rect.left + rect.width / 2;
        var y = offset.y + rect.top + rect.height / 2;
        var visible = Boolean(
          rect.width > 0 && rect.height > 0 &&
          x >= 0 && y >= 0 &&
          x <= (window.innerWidth || 0) && y <= (window.innerHeight || 0)
        );
        buttons.push({
          found: true,
          disabled: isDisabled(nextButton),
          visible: visible,
          x: x,
          y: y,
          width: rect.width,
          height: rect.height,
          scrollX: scrollPoint.x,
          scrollY: scrollPoint.y,
          viewportWidth: scrollPoint.viewportWidth,
          viewportHeight: scrollPoint.viewportHeight,
          page: page,
          totalSize: totalMatch ? Number(totalMatch[1]) : null,
          pageSize: sizeMatch ? Number(sizeMatch[1]) : null,
          buttonClass: String(nextButton.className || ""),
          frameSrc: String(entry.win.location && entry.win.location.href || ""),
          button: nextButton
        });
      }
    });
    if (!buttons.length) return { found: false, diagnostic: diagnostics };
    var enabled = null;
    for (var i = 0; i < buttons.length; i += 1) {
      if (!buttons[i].disabled && buttons[i].visible) {
        enabled = buttons[i];
        break;
      }
    }
    var selected = enabled || buttons[0];
    selected.button.setAttribute(attr, markerToken);
    var result = Object.assign({}, selected);
    delete result.button;
    result.selector = markerSelector();
    result.diagnostic = diagnostics;
    return result;
  })()`;
}

async function readBossPaginationProbe(tabId) {
  const result = await getAutomationBridge().evalOnTab({
    tabId,
    code: buildBossPaginationProbeScript(),
  });
  if (!result?.ok) {
    fail(
      result?.error?.code || "EVAL_FAILED",
      result?.error?.message || "read BOSS job pagination failed"
    );
  }
  return result.result || { found: false };
}

export function getBossPaginationScrollAction(state) {
  if (!state?.found || state.visible || state.disabled) return null;
  const buttonY = Number(state.y);
  const viewportHeight = Number(state.viewportHeight);
  if (!Number.isFinite(buttonY) || !Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return null;
  }
  const direction = buttonY > viewportHeight ? 1 : buttonY < 0 ? -1 : 0;
  if (!direction) return null;
  const targetY = viewportHeight * 0.65;
  const distance = Math.min(1200, Math.max(240, Math.abs(buttonY - targetY)));
  const pointerX = Number.isFinite(Number(state.scrollX))
    ? Number(state.scrollX)
    : Number(state.x);
  const pointerY = Number.isFinite(Number(state.scrollY))
    ? Number(state.scrollY)
    : viewportHeight / 2;
  return {
    x: Math.max(1, Math.round(pointerX)),
    y: Math.max(1, Math.round(pointerY)),
    deltaY: direction * Math.round(distance),
  };
}

async function scrollBossPaginationIntoView(tabId, state, signal) {
  const action = getBossPaginationScrollAction(state);
  if (!action) return state;
  throwIfAborted(signal);
  const automation = getAutomationBridge();
  const wheel = await automation.mouseWheel?.({
    tabId,
    x: action.x,
    y: action.y,
    deltaY: action.deltaY,
  });
  if (wheel?.ok) {
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination scroll wheel x=${action.x} y=${action.y} ` +
        `deltaY=${action.deltaY} buttonY=${Math.round(Number(state.y))} ` +
        `viewportHeight=${state.viewportHeight}`
    );
  } else {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination scroll wheel failed, trying scrollIntoView`,
      wheel?.error || null
    );
  }
  await sleep(180);

  const afterWheel = await readBossPaginationProbe(tabId);
  if (afterWheel?.found && afterWheel.visible && afterWheel.disabled !== true) {
    return afterWheel;
  }

  const domResult = await automation.evalOnTab?.({
    tabId,
    code: buildBossPaginationScrollIntoViewScript({
      selector: afterWheel?.selector || state.selector,
    }),
  });
  if (domResult?.ok) {
    const result = domResult.result || {};
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination scrollIntoView ` +
        `selector=${result.selector || "fallback"} beforeTop=${Math.round(
          Number(result.before?.top) || 0
        )} afterTop=${Math.round(Number(result.after?.top) || 0)}`
    );
  } else {
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination scrollIntoView failed`,
      domResult?.error || domResult?.result || null
    );
  }
  await sleep(180);
  const afterScroll = await readBossPaginationProbe(tabId);
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination scroll result visible=${
      afterScroll?.visible === true
    } buttonY=${Math.round(Number(afterScroll?.y) || 0)} disabled=${
      afterScroll?.disabled === true
    }`
  );
  return afterScroll;
}

function paginationStable(previous, current) {
  return previous?.found && previous.visible && !previous.disabled &&
    current?.found && current.visible && !current.disabled &&
    ["page", "x", "y", "width", "height"].every(key => previous[key] === current[key]);
}

async function waitForBossJobNextPage(tabId, signal, timeoutMs = 10000) {
  const startedAt = Date.now();
  let state = null;
  let scrollAttempts = 0;
  while (Date.now() - startedAt < timeoutMs) {
    throwIfAborted(signal);
    const previous = state;
    state = await readBossPaginationProbe(tabId);
    if (paginationStable(previous, state)) return state;
    if (state?.found && state.visible !== true && state.disabled !== true && scrollAttempts < 12) {
      state = await scrollBossPaginationIntoView(tabId, state, signal);
      scrollAttempts += 1;
      continue;
    }
    await sleep(150);
  }
  console.warn(`${BOSS_COLLECTION_LOG_PREFIX} jobs pagination diagnostic`, state);
  if (state?.found && state.disabled === true) {
    fail("JOB_NEXT_PAGE_DISABLED", "BOSS job next page button is disabled");
  }
  if (state?.found && !state.visible) {
    fail("JOB_NEXT_PAGE_NOT_VISIBLE", "BOSS job next page button is not visible");
  }
  if (state?.found) fail("JOB_NEXT_PAGE_UNSTABLE", "BOSS job next page did not stabilize");
  fail("JOB_NEXT_PAGE_NOT_FOUND", "BOSS job next page button was not found");
}

export async function triggerJobListNextPage(tabId, signal) {
  throwIfAborted(signal);
  const nextPage = await runBossCollectionStep(
    "jobs.find_next_page",
    async () => waitForBossJobNextPage(tabId, signal)
  );
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination next page=${nextPage.page ?? "?"} ` +
      `totalSize=${nextPage.totalSize ?? "?"} pageSize=${nextPage.pageSize ?? "?"} ` +
      `disabled=${nextPage.disabled}`
  );
  let state = nextPage;
  let clicked;
  let deadline;
  while (true) {
    throwIfAborted(signal);
    const selectors = [...new Set([state.selector, BOSS_JOB_NEXT_PAGE_SELECTOR].filter(Boolean))];
    for (const selector of selectors) {
      throwIfAborted(signal);
      if (deadline && Date.now() >= deadline) fail("ELEMENT_OCCLUDED", "BOSS job next page remained covered");
      clicked = await getAutomationBridge().clickOnTab({
        tabId,
        selector,
        requireVisible: true,
        pressHoldMs: 70,
      });
      if (clicked?.ok || clicked?.error?.code === "ELEMENT_OCCLUDED") break;
    }
    if (clicked?.ok || clicked?.error?.code !== "ELEMENT_OCCLUDED") break;

    deadline ??= Date.now() + 5000;
    const hit = /hit=\w+\.(.*?) text="(.*)"$/.exec(clicked.error.message || "");
    runtimeEvent("collection", "jobs.next_page_occluded", "CHECK", {
      collectionId,
      page: state.page,
      blockerClass: hit?.[1],
      blockerText: hit?.[2],
      errorCode: "ELEMENT_OCCLUDED",
    });
    let previous;
    do {
      const remaining = deadline - Date.now();
      if (remaining <= 0) fail("ELEMENT_OCCLUDED", "BOSS job next page remained covered");
      await sleep(Math.min(500, remaining));
      throwIfAborted(signal);
      previous = state;
      state = await readBossPaginationProbe(tabId);
      if (Date.now() >= deadline) fail("ELEMENT_OCCLUDED", "BOSS job next page remained covered");
      if (state?.page != null && nextPage.page != null && state.page > nextPage.page) return;
    } while (!paginationStable(previous, state));
  }
  logBossCollectionStep("jobs.click_next_page", clicked?.ok ? "SUCCESS" : "FAILED", {
    error: clicked?.error && { code: clicked.error.code },
  });
  if (!clicked?.ok) {
    fail(
      clicked?.error?.code || "JOB_NEXT_PAGE_CLICK_FAILED",
      clicked?.error?.message || "click BOSS job next page failed"
    );
  }
  console.info(
    `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination clicked via=${clicked.data?.foundIn || "cdp"}`
  );
}

async function closeLoginAd(tabId, signal) {
  const step = "collection.close_download_ad";
  try {
    return await dismissBossDownloadAd(tabId, signal, state =>
      logBossCollectionStep(step, "RESULT", { state })
    );
  } catch (error) {
    logBossCollectionStep(step, "FAILED", { error: toErrorInfo(error) });
    throw error;
  }
}

// 首登推广可能在首次探测后才出现。只在实际关闭了广告时重试受阻的菜单操作。
export async function navigateSnapshotMenu(tabId, target, options) {
  try {
    await navigateBossMenuTarget(tabId, target, options);
  } catch (error) {
    throwIfAborted(options.signal);
    const mayBeBlocked = [
      "ELEMENT_OCCLUDED",
      "BOSS_PROFILE_MENU_NOT_READY",
      "BOSS_USER_CENTER_ENTRY_NOT_READY",
      "BOSS_JOB_LIST_ENTRY_NOT_READY",
      "BOSS_NAVIGATION_TIMEOUT",
    ].includes(error.code);
    if (!mayBeBlocked || !(await closeLoginAd(tabId, options.signal))) throw error;
    await navigateBossMenuTarget(tabId, target, options);
  }
}

async function collectBossAccount(
  tabId,
  sinceTs,
  apiTimeoutMs,
  pageReadyTimeoutMs,
  signal,
  { retryOccluded = false } = {}
) {
  throwIfAborted(signal);
  const wait = startBossResponseWaitStep(
    "account.listen_config",
    BOSS_API.ACCOUNT,
    sinceTs,
    pageReadyTimeoutMs + apiTimeoutMs + 1000,
    { apiTimeoutMs, pageReadyTimeoutMs }
  );
  // 导航失败时响应监听仍会超时，提前接住拒绝；正常路径继续 await 原 Promise。
  wait.catch(() => {});
  const clickAccount = () => runBossCollectionStep(
    "account.click_user_center",
    async () =>
      navigateSnapshotMenu(tabId, BOSS_NAVIGATION_TARGET.USER_CENTER, {
        force: true,
        timeoutMs: pageReadyTimeoutMs,
        signal,
      }),
    {
      selector: '[ka="menu_dropdown_usecenter"]',
      triggerSelector: ".nav-item.nav-logout .ui-dropmenu-label",
      path: "/web/chat/user-center",
    }
  );
  try {
    await clickAccount();
  } catch (error) {
    if (!retryOccluded || error?.code !== "ELEMENT_OCCLUDED") throw error;
    logBossCollectionStep("account.retry_occluded", "START");
    await sleep(500);
    throwIfAborted(signal);
    try {
      await clickAccount();
    } catch (retryError) {
      if (retryError?.code !== "ELEMENT_OCCLUDED") throw retryError;
      fail("ACCOUNT_CENTER_STILL_OCCLUDED", "账号中心重试后仍被遮挡");
    }
  }
  await runBossCollectionStep(
    "account.wait_page_ready",
    async () =>
      waitForBossPageReady(
        tabId,
        "/web/chat/user-center",
        pageReadyTimeoutMs,
        signal,
        { readySelectors: ["#header"] }
      ),
    { path: "/web/chat/user-center", timeoutMs: pageReadyTimeoutMs }
  );
  const response = await runBossCollectionStep(
    "account.wait_config_response",
    async () =>
      waitForBossResponseWithin(wait, BOSS_API.ACCOUNT, apiTimeoutMs, signal),
    { api: BOSS_API.ACCOUNT, timeoutMs: apiTimeoutMs }
  );
  throwIfAborted(signal);
  return runBossCollectionStep("account.normalize", async () =>
    normalizeBossAccountResponse(response)
  );
}

export function probeBossOpenJobsTab(doc = document, depth = 0) {
  const tabs = doc.querySelectorAll(".top-filter .base-tabs .tab-item");
  for (const tab of tabs) {
    if (tab.textContent.trim() !== "开放中" || !tab.getClientRects().length) continue;
    tab.setAttribute("data-ikz-open-jobs", "true");
    return { active: tab.classList.contains("active") };
  }
  if (depth < 2) {
    for (const frame of doc.querySelectorAll("iframe")) {
      if (!frame.contentDocument || !frame.getClientRects().length) continue;
      const match = probeBossOpenJobsTab(frame.contentDocument, depth + 1);
      if (match) return match;
    }
  }
  return null;
}

async function findBossOpenJobsTab(tabId, signal) {
  const deadline = Date.now() + 3000;
  const code = '(' + probeBossOpenJobsTab.toString() + ')()';
  do {
    throwIfAborted(signal);
    const probe = await getAutomationBridge().evalOnTab({ tabId, code });
    if (!probe?.ok) fail(probe?.error?.code || "EVAL_FAILED", "BOSS 职位筛选栏检测失败");
    if (probe.result) return probe.result;
    await sleep(200);
  } while (Date.now() < deadline);
  return null;
}

export function matchesBossOpenJobsPage(url, page) {
  try {
    const { pathname, searchParams } = new URL(url);
    return pathname === BOSS_API.JOBS && searchParams.get("type") === "5" &&
      searchParams.get("page") === String(page);
  } catch {
    return false;
  }
}

// 旧客户端仅支持 URL 子串监听，跳过晚到的其他筛选响应，沿用原超时预算。
async function waitForOpenJobsPage(wait, page, sinceTs, timeoutMs, signal) {
  const deadline = Date.now() + timeoutMs;
  let result = await raceWithAbort(wait, signal);
  while (result?.ok && !matchesBossOpenJobsPage(result.data?.url, page)) {
    throwIfAborted(signal);
    const remaining = deadline - Date.now();
    const receivedAt = result.data?.receivedAt;
    if (remaining <= 0 || !(receivedAt > sinceTs)) {
      return { ok: false, code: "TIMEOUT", message: "未收到开放中职位列表" };
    }
    sinceTs = receivedAt;
    result = await raceWithAbort(startBossResponseWait(BOSS_API.JOBS, sinceTs, remaining), signal);
  }
  return result;
}

async function collectBossJobs(
  tabId,
  account,
  apiTimeoutMs,
  pageReadyTimeoutMs,
  signal,
  { onPurchasedJob, rightsAccountIds, onOpenJob, onJobPage } = {}
) {
  let openTab = null;
  let mergedJobs = [];
  let lastPage = 0;
  let totalSize = null;
  let hasMore = true;
  let purchasedJobTrigger = null;
  let purchasedCollectionResult = null;
  let stoppedByPurchasedPrivileges = false;

  for (
    let iteration = 0;
    iteration < JOB_LIST_PAGE_LIMIT && hasMore;
    iteration += 1
  ) {
    throwIfAborted(signal);
    const isFirstPage = iteration === 0;
    const pageNumber = iteration + 1;
    const sinceTs = Date.now();
    let response;
    if (isFirstPage) {
      await runBossCollectionStep(
        "jobs.navigate_list",
        async () =>
          navigateSnapshotMenu(tabId, BOSS_NAVIGATION_TARGET.JOBS, {
            force: true,
            timeoutMs: pageReadyTimeoutMs,
            signal,
          }),
        { page: pageNumber, path: "/web/chat/job/list" }
      );
      await runBossCollectionStep(
        "jobs.wait_page_ready",
        async () =>
          waitForBossPageReady(
            tabId,
            "/web/chat/job/list",
            pageReadyTimeoutMs,
            signal
          ),
        { page: pageNumber, path: "/web/chat/job/list", timeoutMs: pageReadyTimeoutMs }
      );
      openTab = await runBossCollectionStep("jobs.find_open_tab", () =>
        findBossOpenJobsTab(tabId, signal)
      );
    }
    throwIfAborted(signal);
    // 已选中或旧布局时，从导航开始时间回查客户端缓存，避免漏掉首屏。
    const clickOpen = isFirstPage && openTab && !openTab.active;
    const listenSince = clickOpen ? Date.now() : sinceTs;
    const wait = startBossResponseWaitStep(
      "jobs.listen_page",
      BOSS_API.JOBS,
      listenSince,
      pageReadyTimeoutMs + apiTimeoutMs + 1000,
      {
        page: pageNumber,
        apiTimeoutMs,
        pageReadyTimeoutMs,
        ...(openTab && { query: { type: "5", page: String(pageNumber) } }),
      }
    );
    try {
      if (clickOpen) {
        await runBossCollectionStep("jobs.click_open_tab", async () => {
          const click = await getAutomationBridge().clickOnTab({
            tabId,
            selector: '[data-ikz-open-jobs="true"]',
            requireVisible: true,
            pressHoldMs: 70,
          });
          if (!click?.ok) fail(click?.error?.code || "JOB_TAB_CLICK_FAILED", "点击开放中失败");
        });
      } else if (!isFirstPage) {
        await runBossCollectionStep(
          "jobs.trigger_next_page",
          async () => triggerJobListNextPage(tabId, signal),
          { page: pageNumber }
        );
      }
      response = await runBossCollectionStep(
        "jobs.wait_page_response",
        async () =>
          waitForBossResponseWithin(
            openTab ? waitForOpenJobsPage(wait, pageNumber, listenSince, apiTimeoutMs, signal) : wait,
            BOSS_API.JOBS,
            apiTimeoutMs,
            signal
          ),
        { page: pageNumber, api: BOSS_API.JOBS, timeoutMs: apiTimeoutMs }
      );
    } catch (error) {
      wait.catch(() => {});
      throw error;
    }
    throwIfAborted(signal);
    const diagnosticPage = onJobPage?.(response, pageNumber);
    const pageData = await runBossCollectionStep(
      "jobs.normalize_page",
      async () =>
        normalizeBossJobPageResponse(response, {
          account,
          rightsAccountIds,
          openJobsOnly: Boolean(openTab),
          onOpenJob,
          capturedAt: Date.now(),
        }),
      { page: pageNumber }
    );
    if (diagnosticPage) diagnosticPage.normalizedCount = pageData.jobs.length;
    if (pageData.page != null && pageData.page <= lastPage) {
      fail(
        "JOB_PAGE_NOT_ADVANCING",
        `BOSS job page did not advance: ${pageData.page}`
      );
    }
    const merged = await runBossCollectionStep(
      "jobs.merge_page",
      async () => mergeBossJobs(mergedJobs, pageData.jobs),
      { page: pageData.page ?? pageNumber, rows: pageData.jobs.length }
    );
    mergedJobs = merged.jobs;
    if (!isFirstPage && merged.addedCount === 0 && pageData.hasMore) {
      fail(
        "JOB_PAGE_EMPTY",
        "BOSS job page returned no new jobs while hasMore=true"
      );
    }
    if (pageData.page != null) lastPage = pageData.page;
    if (pageData.totalSize != null) totalSize = pageData.totalSize;
    hasMore = shouldContinueBossJobPagination(
      mergedJobs,
      totalSize,
      pageData.hasMore
    );
    const pagePurchasedJob = resolveBossPurchasedJobTriggerOnPage(
      pageData.jobs,
      Boolean(purchasedJobTrigger)
    );
    if (pagePurchasedJob) {
      purchasedJobTrigger = pagePurchasedJob;
      console.info(
        `${BOSS_COLLECTION_LOG_PREFIX} purchased rights trigger on page=${
          pageData.page ?? pageNumber
        } job=${pagePurchasedJob.jobName}`
      );
      purchasedCollectionResult = onPurchasedJob
        ? await onPurchasedJob(pagePurchasedJob, {
            page: pageData.page ?? pageNumber,
          })
        : {
            ok: false,
            skipped: true,
            error: {
              code: "PURCHASED_PRIVILEGES_COLLECTOR_UNAVAILABLE",
              message: "purchased privileges collector is unavailable",
            },
          };
      stoppedByPurchasedPrivileges = purchasedCollectionResult?.ok !== true;
      if (stoppedByPurchasedPrivileges) {
        hasMore = false;
      }
    }
    console.log(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs page=${pageData.page ?? "?"} rows=${
        pageData.jobs.length
      } ` +
        `merged=${mergedJobs.length} totalSize=${
          totalSize ?? "?"
        } hasMore=${hasMore} apiHasMore=${pageData.hasMore}`
    );
  }

  if (hasMore) {
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} jobs pagination paused pageLimit=${JOB_LIST_PAGE_LIMIT} ` +
        `collected=${mergedJobs.length} totalSize=${totalSize ?? "?"}`
    );
  }
  const expectedTotal = totalSize == null ? mergedJobs.length : totalSize;
  const complete =
    !stoppedByPurchasedPrivileges &&
    !hasMore &&
    isBossJobListComplete(mergedJobs, expectedTotal);
  if (!stoppedByPurchasedPrivileges && !hasMore && !complete) {
    fail(
      "JOB_LIST_INCOMPLETE",
      `BOSS job list incomplete: collected=${mergedJobs.length}, totalSize=${expectedTotal}`
    );
  }

  return runBossCollectionStep(
    "jobs.finalize",
    async () => ({
      jobs: mergedJobs,
      totalSize: expectedTotal,
      capturedAt: Date.now(),
      complete,
      purchasedJobTrigger,
      purchasedCollectionAttempted: Boolean(purchasedJobTrigger),
      purchasedCollectionResult,
      stoppedByPurchasedPrivileges,
    }),
    {
      collected: mergedJobs.length,
      totalSize: expectedTotal,
      complete,
      purchasedJob: purchasedJobTrigger?.jobName || null,
      stoppedByPurchasedPrivileges,
    }
  );
}

async function logAccountRightsHit(tabId, selector, attempt) {
  // 导航可能已经销毁原文档。诊断失败不能影响已收到的权益响应。
  let hit;
  try {
    const result = await getAutomationBridge().evalOnTab({
      tabId,
      code: `(function(){
        var el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        var value = el.__ikzRightsHit;
        delete el.__ikzRightsHit;
        return value;
      })()`,
    });
    hit = result?.result;
  } catch {
    hit = null;
  }
  logBossCollectionStep("accountPrivileges.click_target", "RESULT", {
    batchNo: attempt,
    state: /^(LABEL_NAME|OTHER)_(HEADER_NAV_RIGHTS|OTHER)$/.test(hit) ? hit : "UNKNOWN",
  });
}

// 两次点击共用同一个响应监听。补点前重新检查页面，避免把刚出现的抽屉点关。
export async function openBossAccountRights(tabId, wait, apiTimeoutMs, signal) {
  let settled = false;
  const finish = () => { settled = true; };
  wait.then(finish, finish);
  let initialPath;
  let open = false;
  let busy = false;
  let attempt = 0;
  let lastState;
  let retryAt;
  let nextProbeAt = 0;
  const paths = BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS;
  const routeError = "ACCOUNT_PRIVILEGES_ROUTE_CHANGED";
  async function probe() {
    throwIfAborted(signal);
    const drawer = await readBossRightsDrawer(tabId);
    throwIfAborted(signal);
    if (!isBossChatPathIn(drawer.origin + drawer.pathname, paths)) {
      fail(routeError, "账号权益采集页面已变化");
    }
    initialPath ??= drawer.pathname;
    const changed = initialPath !== drawer.pathname;
    open ||= drawer.open;
    busy ||= drawer.open || drawer.shadeVisible || changed;
    const state = drawer.open ? "DRAWER_OPEN" : drawer.shadeVisible ? "SHADE_VISIBLE"
      : changed ? "NAVIGATED" : "DRAWER_CLOSED";
    if (state !== lastState) {
      logBossCollectionStep("accountPrivileges.drawer", "RESULT", { state, batchNo: attempt });
      lastState = state;
    }
  }
  async function click(stopped) {
    throwIfAborted(signal);
    const marked = await markBossTextTarget(tabId, "账号权益", {
      allowContains: false,
      rejectNavigation: true,
      allowedNavigationPaths: ["/web/chat/user-center"],
      preferredSelectors: [BOSS_ACCOUNT_PRIVILEGES_SELECTOR],
      scopeSelectors: ["#header"],
    });
    await sleep(120);
    if (settled || stopped()) return;
    await probe();
    if (busy || settled || stopped()) return;
    throwIfAborted(signal);
    attempt++;
    const clicked = await getAutomationBridge().clickOnTab({
      tabId, selector: marked.selector, requireVisible: true, pressHoldMs: 60,
    });
    if (!clicked?.ok) {
      fail(clicked?.error?.code || "ACCOUNT_PRIVILEGES_CLICK_FAILED",
        clicked?.error?.message || "账号权益入口点击失败");
    }
    retryAt = Date.now() + 1500;
    await logAccountRightsHit(tabId, marked.selector, attempt);
    lastState = null;
  }
  const step = "accountPrivileges.click_header_entry";
  await runBossCollectionStep(step, () => click(() => false), { batchNo: 1 });
  return runBossCollectionStep("accountPrivileges.wait_detail_response", async () => {
    try {
      return await waitForBossResponseOnPath(
        tabId, wait, BOSS_API.ACCOUNT_PRIVILEGES, paths, routeError, apiTimeoutMs, signal,
        async (stopped) => {
          if (open || settled || Date.now() < nextProbeAt) return;
          // 已禁止补点时降低跨进程探测频率，仍识别迟到的抽屉。
          if (busy || attempt === 2) nextProbeAt = Date.now() + 1000;
          await probe();
          if (!busy && !settled && !stopped() && attempt === 1 && Date.now() >= retryAt) {
            await runBossCollectionStep(step, () => click(stopped), { batchNo: 2 });
          }
        }
      );
    } catch (error) {
      if (error.code !== "API_TIMEOUT" || open) throw error;
      if (busy) fail("ACCOUNT_PRIVILEGES_DRAWER_NOT_OPEN", "页面已响应，但未检测到权益抽屉或详情响应");
      fail("ACCOUNT_PRIVILEGES_CLICK_INEFFECTIVE", "点击账号权益后未检测到页面变化或详情响应");
    }
  });
}

async function collectBossAccountPrivileges(
  tabId,
  apiTimeoutMs,
  pageReadyTimeoutMs,
  signal
) {
  throwIfAborted(signal);
  await runBossCollectionStep(
    "accountPrivileges.wait_page_ready",
    async () =>
      waitForBossPageReady(
        tabId,
        BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS,
        pageReadyTimeoutMs,
        signal,
        { readySelectors: ["#header"] }
      ),
    {
      allowedPaths: BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS,
      timeoutMs: pageReadyTimeoutMs,
    }
  );
  await runBossCollectionStep(
    "accountPrivileges.check_route",
    async () =>
      ensureBossTabPath(
        tabId,
        BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS,
        "ACCOUNT_PRIVILEGES_PAGE_NOT_READY"
      ),
    { allowedPaths: BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS }
  );
  await runBossCollectionStep(
    "accountPrivileges.wait_page_settle",
    async () => waitForBossPageOverlayToClear(tabId, signal, apiTimeoutMs),
    {
      selector: ".iframe-box-shade",
      timeoutMs: apiTimeoutMs,
    }
  );
  const sinceTs = Date.now();
  const wait = startBossResponseWaitStep(
    "accountPrivileges.listen_detail",
    BOSS_API.ACCOUNT_PRIVILEGES,
    sinceTs,
    pageReadyTimeoutMs + apiTimeoutMs + 1000,
    { apiTimeoutMs, pageReadyTimeoutMs }
  );
  const response = await openBossAccountRights(tabId, wait, apiTimeoutMs, signal);
  throwIfAborted(signal);
  const normalized = await runBossCollectionStep(
    "accountPrivileges.normalize",
    async () => normalizeBossAccountPrivilegesResponse(response)
  );
  await closeBossRightsDrawerOrFail(
    tabId,
    "accountPrivileges.close_rights_drawer",
    signal,
    BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS
  );
  throwIfAborted(signal);
  return normalized;
}

export function findBossRightsJobTargets(jobs) {
  return (Array.isArray(jobs) ? jobs : []).filter(
    (job) =>
      job?.normalizedJobStatus === BOSS_JOB_STATUS.OPEN &&
      [BOSS_RIGHTS_SOURCE.PURCHASED, BOSS_RIGHTS_SOURCE.ACCOUNT_POOL].includes(
        job?.rightsSource
      )
  );
}

export function findBossPurchasedJobTargets(jobs) {
  return findBossRightsJobTargets(jobs).filter(
    (job) => job?.rightsSource === BOSS_RIGHTS_SOURCE.PURCHASED
  );
}

export function findBossPurchasedJobTrigger(jobs) {
  return findBossPurchasedJobTargets(jobs)[0] || null;
}

export function resolveBossPurchasedJobTriggerOnPage(
  pageJobs,
  purchasedCollected = false
) {
  if (purchasedCollected) return null;
  return findBossPurchasedJobTrigger(pageJobs);
}

const BOSS_PURCHASED_PRIVILEGES_MAX_ATTEMPTS = 2;
const BOSS_PURCHASED_PRIVILEGES_RETRY_DELAY_MS = 350;
const BOSS_PURCHASED_PRIVILEGES_RETRYABLE_CODES = new Set([
  "ELEMENT_NOT_STABLE",
  "ELEMENT_CHANGED_BEFORE_RELEASE",
  "ELEMENT_HIT_TEST_UNAVAILABLE",
  "ELEMENT_OCCLUDED",
  "ELEMENT_NOT_FOUND",
  "ELEMENT_NOT_VISIBLE",
  "JOB_RIGHTS_CLICK_FAILED",
  "JOB_OPERATION_TRIGGER_NOT_FOUND",
  "JOB_OPERATION_CLICK_FAILED",
  "JOB_ACTION_NOT_FOUND",
  "JOB_ACTION_SCOPE_NOT_FOUND",
  "JOB_TITLE_NOT_FOUND_AFTER_HOVER",
  "JOB_HOVER_FAILED",
]);

function normalizeBossPurchasedPrivilegesRetryCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/-/g, "_");
}

export function shouldRetryBossPurchasedJobPrivileges(error) {
  return BOSS_PURCHASED_PRIVILEGES_RETRYABLE_CODES.has(
    normalizeBossPurchasedPrivilegesRetryCode(error?.code)
  );
}

async function collectPurchasedJobPrivilegesAttempt(
  tabId,
  purchasedJob,
  apiTimeoutMs,
  pageReadyTimeoutMs,
  signal,
  attempt
) {
  throwIfAborted(signal);
  const marked = await runBossCollectionStep(
    "purchased.locate_remaining_rights",
    async () => markBossJobActionTarget(tabId, purchasedJob.jobName, signal),
    { jobName: purchasedJob.jobName, attempt }
  );
  throwIfAborted(signal);
  if (marked.actionText !== "剩余权益") {
    fail(
      "PURCHASED_PRIVILEGES_TARGET_INVALID",
      `unexpected BOSS purchased rights action: ${marked.actionText || "unknown"}`
    );
  }

  const sinceTs = Date.now();
  const wait = startBossResponseWaitStep(
    "purchased.listen_detail",
    BOSS_API.PURCHASED_JOB_PRIVILEGES,
    sinceTs,
    pageReadyTimeoutMs + apiTimeoutMs + 1000,
    { apiTimeoutMs, pageReadyTimeoutMs }
  );
  try {
    await runBossCollectionStep(
      "purchased.click_remaining_rights",
      async () => {
        const result = await getAutomationBridge().clickOnTab({
          tabId,
          selector: marked.actionSelector,
          requireVisible: true,
          pressHoldMs: 60,
          strictHitTest: true,
        });
        if (!result?.ok) {
          fail(
            result?.error?.code || "JOB_RIGHTS_CLICK_FAILED",
            result?.error?.message || "open BOSS purchased job rights failed"
          );
        }
        return result;
      },
      {
        jobName: purchasedJob.jobName,
        actionText: marked.actionText,
        attempt,
      }
    );

    await runBossCollectionStep(
      "purchased.check_route_after_click",
      async () =>
        ensureBossTabPath(
          tabId,
          "/web/chat/job/list",
          "PURCHASED_PRIVILEGES_ROUTE_CHANGED"
        ),
      { expectedPath: "/web/chat/job/list", attempt }
    );

    await runBossCollectionStep("purchased.settle_click", () => sleep(420));
    throwIfAborted(signal);
    await runBossCollectionStep(
      "purchased.check_route",
      async () =>
        ensureBossTabPath(
          tabId,
          "/web/chat/job/list",
          "PURCHASED_PRIVILEGES_ROUTE_CHANGED"
        ),
      { expectedPath: "/web/chat/job/list", attempt }
    );

    const response = await runBossCollectionStep(
      "purchased.wait_detail_response",
      async () =>
        waitForBossResponseOnPath(
          tabId,
          wait,
          BOSS_API.PURCHASED_JOB_PRIVILEGES,
          "/web/chat/job/list",
          "PURCHASED_PRIVILEGES_ROUTE_CHANGED",
          apiTimeoutMs,
          signal
        ),
      {
        api: BOSS_API.PURCHASED_JOB_PRIVILEGES,
        expectedPath: "/web/chat/job/list",
        timeoutMs: apiTimeoutMs,
        attempt,
      }
    );
    throwIfAborted(signal);
    const normalized = await runBossCollectionStep(
      "purchased.normalize",
      async () => normalizeBossPurchasedJobPrivilegesResponse(response)
    );
    await closeBossRightsDrawerOrFail(
      tabId,
      "purchased.close_rights_drawer",
      signal,
      ["/web/chat/job/list"]
    );
    throwIfAborted(signal);
    return normalized;
  } catch (error) {
    wait.catch(() => {});
    throw error;
  }
}

async function collectPurchasedJobPrivileges(
  tabId,
  purchasedJob,
  apiTimeoutMs,
  pageReadyTimeoutMs,
  signal,
  clearAfterFailure
) {
  let lastError = null;
  for (
    let attempt = 1;
    attempt <= BOSS_PURCHASED_PRIVILEGES_MAX_ATTEMPTS;
    attempt += 1
  ) {
    throwIfAborted(signal);
    try {
      const privileges = await collectPurchasedJobPrivilegesAttempt(
        tabId,
        purchasedJob,
        apiTimeoutMs,
        pageReadyTimeoutMs,
        signal,
        attempt
      );
      if (attempt > 1) {
        console.info(
          `${BOSS_COLLECTION_LOG_PREFIX} purchased privileges recovered after retry ` +
            `job=${purchasedJob.jobName} attempt=${attempt}`
        );
      }
      return privileges;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
      const info = toErrorInfo(error);
      logBossCollectionStep("purchased.collect_attempt", "FAILED", {
        jobName: purchasedJob.jobName,
        attempt,
        maxAttempts: BOSS_PURCHASED_PRIVILEGES_MAX_ATTEMPTS,
        retryable: shouldRetryBossPurchasedJobPrivileges(error),
        error: info,
      });
      await clearAfterFailure("purchased.clear_failed_rights", info, ["/web/chat/job/list"]);
      if (
        attempt >= BOSS_PURCHASED_PRIVILEGES_MAX_ATTEMPTS ||
        !shouldRetryBossPurchasedJobPrivileges(error)
      ) {
        throw error;
      }
      console.info(
        `${BOSS_COLLECTION_LOG_PREFIX} retrying purchased privileges after recoverable failure ` +
          `job=${purchasedJob.jobName} attempt=${attempt + 1} error=${info.code}`
      );
      await runBossCollectionStep(
        "purchased.retry_same_page",
        async () => {
          await sleep(BOSS_PURCHASED_PRIVILEGES_RETRY_DELAY_MS);
          throwIfAborted(signal);
          await ensureBossTabPath(
            tabId,
            "/web/chat/job/list",
            "PURCHASED_PRIVILEGES_ROUTE_CHANGED"
          );
          await waitForBossPageOverlayToClear(tabId, signal, 3000);
        },
        {
          jobName: purchasedJob.jobName,
          nextAttempt: attempt + 1,
          delayMs: BOSS_PURCHASED_PRIVILEGES_RETRY_DELAY_MS,
        }
      );
    }
  }
  throw lastError;
}

function accountContextChanged(previousAccount, nextAccount) {
  if (!previousAccount || !nextAccount) return false;
  return (
    String(previousAccount.externalUserId || "") !==
      String(nextAccount.externalUserId || "") ||
    String(previousAccount.externalCompanyId || "") !==
      String(nextAccount.externalCompanyId || "")
  );
}

function createSkippedBossStage(reason) {
  return {
    ok: false,
    skipped: true,
    error: {
      code: "STAGE_SKIPPED",
      message: String(reason || "stage skipped"),
    },
  };
}

async function skipBossSnapshotStage(ctx, stage, reason) {
  markStage(ctx, stage, STAGE_STATUS.SKIPPED, { error: reason });
  logBossCollectionStep(stage, "SKIP", { reason });
}

async function runBossSnapshotCollection(store, opts) {
  if (!isInElectronClient()) {
    return { ok: false, skipped: "not_in_electron_client" };
  }
  if (!isBossEnabled(store)) {
    return { ok: false, skipped: "boss_disabled_by_user" };
  }
  if (!isBossLoggedIn(store)) {
    return { ok: false, skipped: "boss_not_logged_in" };
  }

  const { apiTimeoutMs, pageReadyTimeoutMs } =
    resolveBossSnapshotTimeouts(opts);
  const previousAccount =
    store.getters.getBossAccount || store.state.BossData?.account || null;
  const ctx = {
    store,
    signal: opts.signal || null,
    errors: [],
    stageStatus: {},
  };

  throwIfAborted(ctx.signal);
  if (
    !commitIfActive(ctx, "beginBossSnapshotCollection", {
      startedAt: collectionId,
    })
  ) {
    throwIfAborted(ctx.signal);
  }
  const diagnostics = beginJobDiagnostics(collectionId);
  const startedAt = Date.now();
  let tabId = "";
  let verificationMonitor;
  const overlayOwner = "boss-snapshot-" + collectionId;
  let snapshotOverlayShown = false;
  let collectionStatus = "FAILED";
  let canRestore = false;
  const clearAfterFailure = async (step, original, paths) => {
    canRestore = false;
    await recoverBossRightsFailure(tabId, ctx, step, original, paths);
    canRestore = true;
  };
  try {
    await runBossCollectionStep(
      "collection.prepare",
      async () => true,
      {
        reason: opts.reason || "unspecified",
        force: opts.force === true,
        apiTimeoutMs,
        pageReadyTimeoutMs,
      }
    );
    const accountSinceTs = Date.now();
    const opened = await runBossCollectionStep(
      "collection.ensure_boss_tab",
      ensureBossMainTab,
      { background: true, navigation: "menu_only" }
    );
    throwIfAborted(ctx.signal);
    tabId = opened?.tabId || "";
    const tabs = await runBossCollectionStep(
      "collection.read_tabs",
      async () => getTabsBridge().list()
    );
    const bossTab = await runBossCollectionStep(
      "collection.verify_boss_tab",
      async () => tabs.find((tab) => tab?.id === tabId),
      { tabId }
    );
    if (!bossTab) {
      fail("BOSS_TAB_NOT_FOUND", `BOSS tab is not listed: ${tabId}`);
    }
    verificationMonitor = monitorBossVerification(async () => {
      const result = await getAutomationBridge().evalOnTab({
        tabId,
        code: `(${isBossVerificationDocument.toString()})()`,
      });
      return result?.ok && result.result === true;
    }, () => opts.controller.abort(new BossSnapshotParseError(
      BOSS_VERIFICATION_REQUIRED, BOSS_VERIFICATION_MESSAGE
    )));
    await verificationMonitor.start();
    throwIfAborted(ctx.signal);
    snapshotOverlayShown = await runBossCollectionStep(
      "collection.show_overlay",
      () => showBossSnapshotOverlay(overlayOwner, ctx.signal)
    );
    throwIfAborted(ctx.signal);
    await closeLoginAd(tabId, ctx.signal);
    await clearResidualBossRights(tabId, ctx, "collection.clear_initial_rights");
    canRestore = true;
    const activeTabId = tabs.find((tab) => tab.active === true)?.id || "none";
    console.info(
      `${BOSS_COLLECTION_LOG_PREFIX} BOSS tab opened in background tabId=${tabId} activeTabId=${activeTabId}`
    );

    const readAccount = (since, retryOccluded) =>
      collectBossAccount(tabId, since, apiTimeoutMs, pageReadyTimeoutMs, ctx.signal, { retryOccluded });
    let accountStage = await runStage(ctx, BOSS_SNAPSHOT_STAGE.ACCOUNT, () => readAccount(accountSinceTs, true));
    throwIfAborted(ctx.signal);
    const accountDeferred = accountStage.error?.code === "ACCOUNT_CENTER_STILL_OCCLUDED";
    const pendingWrites = [];
    const rightsAccountIds = new Set();
    const writeSnapshot = (mutation, value) => {
      if (accountDeferred) pendingWrites.push([mutation, value]);
      else commitIfActive(ctx, mutation, value);
    };
    const commitAccount = async () => {
      if (accountContextChanged(previousAccount, accountStage.value)) {
        await runBossCollectionStep("account.reset_changed_context", async () =>
          commitIfActive(ctx, "resetBossSnapshotContext")
        );
      }
      await runBossCollectionStep("account.commit_snapshot", async () =>
        commitIfActive(ctx, "setBossSnapshotAccount", accountStage.value)
      );
    };
    if (accountStage.ok) await commitAccount();
    if (accountDeferred) {
      logBossCollectionStep("account.defer_until_after_rights", "START");
      ctx.errors = ctx.errors.filter(entry => entry.stage !== BOSS_SNAPSHOT_STAGE.ACCOUNT);
    }
    const validationAccount = accountStage.ok ? accountStage.value : null;

    const jobsSkipReason = getBossSnapshotStageSkipReason(
      BOSS_SNAPSHOT_STAGE.JOBS,
      { account: accountStage, accountDeferred }
    );
    let purchasedStage = createSkippedBossStage(
      jobsSkipReason || "not_collected"
    );
    let jobsStage = createSkippedBossStage(jobsSkipReason);
    if (jobsSkipReason) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.JOBS,
        jobsSkipReason
      );
    } else {
      jobsStage = await runStage(ctx, BOSS_SNAPSHOT_STAGE.JOBS, () =>
        collectBossJobs(
          tabId,
          validationAccount,
          apiTimeoutMs,
          pageReadyTimeoutMs,
          ctx.signal,
          {
            onOpenJob: diagnostics.capture,
            onJobPage: diagnostics.capturePage,
            rightsAccountIds: accountDeferred ? rightsAccountIds : null,
            onPurchasedJob: async (job, { page }) => {
              console.info(
                `${BOSS_COLLECTION_LOG_PREFIX} collecting purchased rights ` +
                  `page=${page} job=${job.jobName}`
              );
              purchasedStage = await runStage(
                ctx,
                BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
                () =>
                  collectPurchasedJobPrivileges(
                    tabId,
                    job,
                    apiTimeoutMs,
                    pageReadyTimeoutMs,
                    ctx.signal,
                    clearAfterFailure
                  )
              );
              if (purchasedStage.ok) {
                await runBossCollectionStep(
                  "purchased.commit_snapshot",
                  async () =>
                    writeSnapshot(
                      "setBossSnapshotPurchasedJobPrivileges",
                      purchasedStage.value
                    )
                );
              }
              return purchasedStage;
            },
          }
        )
      );
    }
    throwIfAborted(ctx.signal);

    if (!canRestore && purchasedStage.error) {
      fail(purchasedStage.error.code, purchasedStage.error.message);
    }
    let purchasedJobs = [];
    if (jobsStage.ok) {
      purchasedJobs = await runBossCollectionStep(
        "rights.select_targets",
        async () => findBossPurchasedJobTargets(jobsStage.value.jobs)
      );
    } else {
      logBossCollectionStep("rights.select_targets", "SKIP", {
        reason: "jobs_stage_failed",
      });
    }
    const purchasedAttempted =
      jobsStage.ok && jobsStage.value?.purchasedCollectionAttempted === true;
    if (jobsSkipReason) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
        jobsSkipReason
      );
    } else if (!jobsStage.ok) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
        "jobs_stage_failed"
      );
    } else if (!purchasedAttempted && !jobsStage.value?.complete) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
        "jobs_incomplete"
      );
    } else if (!purchasedAttempted && purchasedJobs.length > 0) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
        "purchased_privileges_not_triggered"
      );
    } else if (!purchasedAttempted) {
      purchasedStage = { ok: true, value: [], skipped: true };
      await runBossCollectionStep("purchased.skip_no_target", async () => {
        writeSnapshot("setBossSnapshotPurchasedJobPrivileges", []);
        markStage(
          ctx,
          BOSS_SNAPSHOT_STAGE.PURCHASED_JOB_PRIVILEGES,
          STAGE_STATUS.SKIPPED,
          {
            capturedAt: Date.now(),
          }
        );
      });
      logBossCollectionStep("purchased.collect", "SKIP", {
        reason: "no_open_purchased_job",
      });
    }
    throwIfAborted(ctx.signal);

    const accountPrivilegesSkipReason = getBossSnapshotStageSkipReason(
      BOSS_SNAPSHOT_STAGE.ACCOUNT_PRIVILEGES,
      { account: accountStage, jobs: jobsStage, accountDeferred }
    );
    let accountPrivilegesStage = createSkippedBossStage(
      accountPrivilegesSkipReason || "not_collected"
    );
    if (accountPrivilegesSkipReason) {
      await skipBossSnapshotStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.ACCOUNT_PRIVILEGES,
        accountPrivilegesSkipReason
      );
    } else {
      accountPrivilegesStage = await runStage(
        ctx,
        BOSS_SNAPSHOT_STAGE.ACCOUNT_PRIVILEGES,
        () =>
          collectBossAccountPrivileges(
            tabId,
            apiTimeoutMs,
            pageReadyTimeoutMs,
            ctx.signal
          )
      );
      if (!accountPrivilegesStage.ok) {
        await clearAfterFailure(
          "accountPrivileges.clear_failed_rights",
          accountPrivilegesStage.error,
          BOSS_ACCOUNT_PRIVILEGES_ALLOWED_PATHS
        );
      }
    }
    throwIfAborted(ctx.signal);
    if (jobsStage.ok) {
      const rightsJobs = findBossRightsJobTargets(jobsStage.value.jobs);
      console.info(
        `${BOSS_COLLECTION_LOG_PREFIX} rights targets total=${rightsJobs.length} ` +
          `accountPool=${rightsJobs.length - purchasedJobs.length} purchased=${purchasedJobs.length}`
      );
      await runBossCollectionStep("jobs.commit_snapshot", async () =>
        writeSnapshot("setBossSnapshotJobs", {
          data: jobsStage.value.jobs,
          totalSize: jobsStage.value.totalSize,
          fetchedAt: jobsStage.value.capturedAt,
          complete: jobsStage.value.complete,
        })
      );
    }
    if (accountPrivilegesStage.ok) {
      const view = accountPrivilegesStage.value.view;
      runtimeEvent("collection", "accountPrivileges.view", "RESULT", {
        collectionId,
        status: view?.unlimited ? "UNLIMITED" : view?.total == null ? "UNKNOWN" : "LIMITED"
      });
      await runBossCollectionStep(
        "accountPrivileges.commit_snapshot",
        async () =>
          writeSnapshot(
            "setBossSnapshotAccountPrivileges",
            accountPrivilegesStage.value
          )
      );
    }

    if (accountDeferred) {
      accountStage = await runStage(ctx, BOSS_SNAPSHOT_STAGE.ACCOUNT, async () => {
        const account = await readAccount(Date.now(), false);
        for (const uid of rightsAccountIds) {
          if (uid !== String(account.externalUserId)) {
            fail("RIGHTS_UID_MISMATCH", "职位权益与本次采集账号不一致");
          }
        }
        return account;
      });
      throwIfAborted(ctx.signal);
      if (!accountStage.ok) fail(accountStage.error.code, accountStage.error.message);
      await commitAccount();
      for (const [mutation, value] of pendingWrites) commitIfActive(ctx, mutation, value);
    }

    const requiredStages = [
      accountStage.ok,
      jobsStage.ok && jobsStage.value?.complete,
      accountPrivilegesStage.ok,
    ];
    const purchasedReady = purchasedJobs.length === 0 || purchasedStage.ok;
    const success = requiredStages.every(Boolean) && purchasedReady;
    const anySuccess = [
      accountStage,
      jobsStage,
      accountPrivilegesStage,
      purchasedStage,
    ].some((stage) => stage?.ok === true && stage?.skipped !== true);
    const status = success ? "SUCCESS" : anySuccess ? "PARTIAL" : "FAILED";
    collectionStatus = status;
    const firstError = ctx.errors[0] || null;

    const finished = await runBossCollectionStep(
      "collection.finish_snapshot",
      async () =>
        commitIfActive(ctx, "finishBossSnapshotCollection", {
          status,
          collectedAt: Date.now(),
          stageStatus: ctx.stageStatus,
          error: firstError,
          purchasedJobPrivileges: purchasedStage.ok
            ? purchasedStage.value
            : undefined,
        }),
      { status, errorCount: ctx.errors.length }
    );
    if (!finished) {
      throwIfAborted(ctx.signal);
    }

    const result = {
      ok: success,
      status,
      snapshot: store.getters.getBossSnapshot,
      errors: ctx.errors,
      skipped: null,
    };
    if (finished && accountStage.ok && !ctx.signal?.aborted) {
      if (jobsStage.ok) {
        diagnostics.finish(jobsStage.value.jobs, jobsStage.value.complete);
      } else if (["MISSING_ZP_DATA", "JOB_LIST_INCOMPLETE", "JOB_ID_MISSING"].includes(jobsStage.error?.code)) {
        // 只为响应结构异常保留诊断，账号校验失败、风控或取消时不导出。
        diagnostics.finish([], false);
      }
    }
    runtimeEvent("collection", "jobs.collected", "RESULT", { collectionId, jobCount: result.snapshot?.jobs?.length, status });
    logBossSnapshotDetails(store, result, Date.now() - startedAt);
    logBossCollectionStep(
      "collection.complete",
      success ? "SUCCESS" : "FAILED",
      {
        status,
        durationMs: Date.now() - startedAt,
        errorCount: ctx.errors.length,
      }
    );
    return result;
  } catch (error) {
    collectionStatus = "FAILED";
    const info = toErrorInfo(error);
    if (ctx.signal?.reason?.code === BOSS_VERIFICATION_REQUIRED) {
      const error = toErrorInfo(ctx.signal.reason);
      store.commit("failBossSnapshotCollection", error);
      logBossCollectionStep("collection.complete", "FAILED", { error });
      return { ok: false, status: "FAILED", error };
    }
    if (ctx.signal?.aborted) {
      return {
        ok: false,
        status: "FAILED",
        canceled: true,
        error: info,
        errors: ctx.errors,
      };
    }
    commitIfActive(ctx, "failBossSnapshotCollection", info);
    logBossCollectionStep("collection.complete", "FAILED", {
      durationMs: Date.now() - startedAt,
      error: info,
    });
    console.warn(`${BOSS_COLLECTION_LOG_PREFIX} fatal`, info);
    return { ok: false, status: "FAILED", error: info, errors: ctx.errors };
  } finally {
    verificationMonitor?.stop();
    const dialogBlocked = ctx.errors.some(({ code }) =>
      code === BOSS_VERIFICATION_REQUIRED || String(code).startsWith("BOSS_DOWNLOAD_AD_")
    );
    if (canRestore && !dialogBlocked && !ctx.signal.aborted &&
        !opts.loginCycleSignal?.aborted && isBossLoggedIn(store)) {
      await runBossCollectionStep(
        "collection.restore_job_list",
        async () =>
          restoreBossJobListPage(tabId, {
            force: collectionStatus !== "SUCCESS",
          }),
        { tabId, force: collectionStatus !== "SUCCESS" }
      );
    }
    if (snapshotOverlayShown) {
      await runBossCollectionStep(
        "collection.hide_overlay",
        () => hideBossSnapshotOverlay(overlayOwner)
      );
    }
  }
}

/**
 * 幂等触发一次本地快照采集。
 *
 * @param {import("vuex").Store} store
 * @param {{force?: boolean, staleMs?: number, timeoutMs?: number, pageReadyTimeoutMs?: number, totalTimeoutMs?: number, reason?: string}} [opts]
 */
export async function ensureBossSnapshot(store, opts = {}) {
  if (!isInElectronClient()) {
    logBossCollectionStep("trigger.precheck", "SKIP", {
      reason: "not_in_electron_client",
    });
    return { ok: false, skipped: "not_in_electron_client" };
  }
  if (!isBossEnabled(store)) {
    logBossCollectionStep("trigger.precheck", "SKIP", {
      reason: "boss_disabled_by_user",
    });
    console.info(`${BOSS_COLLECTION_LOG_PREFIX} skipped=boss_disabled_by_user`);
    return { ok: false, skipped: "boss_disabled_by_user" };
  }
  if (!isBossLoggedIn(store)) {
    logBossCollectionStep("trigger.precheck", "SKIP", {
      reason: "boss_not_logged_in",
    });
    console.info(`${BOSS_COLLECTION_LOG_PREFIX} skipped=boss_not_logged_in`);
    return { ok: false, skipped: "boss_not_logged_in" };
  }

  const previousError = store.state.BossData?.lastError;
  if (previousError?.code === BOSS_VERIFICATION_REQUIRED &&
      opts.reason !== "settings_manual_collection") {
    return { ok: false, status: "FAILED", error: previousError };
  }

  const staleMs =
    opts.staleMs == null ? DEFAULT_STALE_MS : Math.max(0, Number(opts.staleMs));
  if (!opts.force && isFreshSnapshot(store, staleMs)) {
    logBossCollectionStep("trigger.precheck", "SKIP", {
      reason: "fresh_snapshot",
      staleMs,
    });
    console.info(`${BOSS_COLLECTION_LOG_PREFIX} skipped=fresh_snapshot`);
    return {
      ok: true,
      skipped: "fresh",
      status: store.state.BossData?.snapshotStatus || "SUCCESS",
      snapshot: store.getters.getBossSnapshot,
    };
  }
  if (inflight) {
    logBossCollectionStep("trigger.precheck", "REUSE", {
      reason: "inflight_collection",
    });
    console.info(`${BOSS_COLLECTION_LOG_PREFIX} reuse_inflight_collection`);
    return inflight;
  }

  const timeouts = resolveBossSnapshotTimeouts(opts);
  const { totalTimeoutMs } = timeouts;
  const reason = opts.reason || "unspecified";
  const controller = new AbortController();
  collectionId = Date.now();
  const overlayOwner = "boss-snapshot-" + collectionId;
  const cancelLoginCycle = () => {
    if (controller.signal.aborted) return;
    const error = createAbortError("BOSS 登录状态或渠道已变更");
    error.code = "BOSS_LOGIN_CYCLE_ENDED";
    controller.abort(error);
    void hideBossSnapshotOverlay(overlayOwner);
    store.commit("failBossSnapshotCollection", toErrorInfo(error));
  };
  if (opts.loginCycleSignal?.aborted) return { ok: false, skipped: "login_cycle_ended" };
  opts.loginCycleSignal?.addEventListener("abort", cancelLoginCycle, { once: true });
  runtimeEvent("collection", "snapshot", "START", { collectionId });
  const collectionTask = runBossSnapshotCollection(store, {
    ...opts,
    ...timeouts,
    controller,
    signal: controller.signal,
  });
  inflight = collectionTask.finally(() => {
    opts.loginCycleSignal?.removeEventListener("abort", cancelLoginCycle);
    inflight = null;
  });
  void inflight.catch(() => {});

  let timer = null;
  const timeoutTask = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (!store.state.BossData?.collecting) return;
      const error = createAbortError(
        `BOSS snapshot collection exceeded ${totalTimeoutMs}ms`
      );
      error.code = "COLLECTION_TIMEOUT";
      logBossCollectionStep("collection.timeout", "FAILED", {
        totalTimeoutMs,
        error: toErrorInfo(error),
      });
      controller.abort(error);
      try {
        store.commit("failBossSnapshotCollection", {
          code: error.code,
          message: error.message,
        });
      } catch {
        // ignore timeout state cleanup errors
      }
      reject(error);
    }, totalTimeoutMs);
  });

  console.log(
    `${BOSS_COLLECTION_LOG_PREFIX} start reason=${reason} force=${!!opts.force}`
  );
  logBossCollectionStep("trigger.precheck", "SUCCESS", {
    reason,
    force: opts.force === true,
    totalTimeoutMs,
  });
  try {
    const result = await Promise.race([collectionTask, timeoutTask]);
    logBossCollectionStep("trigger.result", "SUCCESS", {
      reason,
      ok: result?.ok === true,
      status: result?.status || "UNKNOWN",
      skipped: result?.skipped || null,
    });
    return result;
  } catch (error) {
    const info = toErrorInfo(error);
    logBossCollectionStep("trigger.result", "FAILED", {
      reason,
      error: info,
    });
    console.warn(
      `${BOSS_COLLECTION_LOG_PREFIX} reason=${reason} timeout/failure`,
      info
    );
    return { ok: false, status: "FAILED", error: info };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default {
  ensureBossSnapshot,
};
