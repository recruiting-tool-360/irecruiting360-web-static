import { createBossCollectionAuthorization } from "./bossCollectionAuthorization.js";
import { clearJobDiagnostics } from "./bossJobDiagnostics.js";
import { bossReadinessRetryDelay, waitForBossCollectionPage } from "./automation/bossAutoCollectionReady.js";
import { runtimeEvent } from "./runtimeLog.js";
import { reportAiRecruitChannelState } from "src/api/aiRecruit/ClientSessionApi";
import {
  BOSS_COLLECTION_LOG_PREFIX,
  ensureBossSnapshot, isBossEnabled
} from "src/util/automation/bossSnapshotCollector";
import {
  buildAiRecruitChannelStatePayload,
  currentBusinessDate
} from "src/util/aiRecruitChannelStatePayload";
import { nextAiRecruitChannelStateVersion } from "src/util/aiRecruitChannelStateVersion";
import {
  canReportBossFullSnapshot,
  createSnapshotReporter,
  shouldRunBossBusinessDayRefresh,
  shouldReportBossLogout,
  shouldReportBossSnapshot
} from "src/util/aiRecruitChannelSyncPolicy";
import {
  AI_RECRUIT_CHANNEL_RETRY_ACTION,
  selectAiRecruitChannelRetryAction
} from "src/util/aiRecruitChannelSyncRetry";
import {
  assertAiRecruitApiSuccess,
  normalizeAiRecruitApiError,
  serializeAiRecruitApiError
} from "src/util/aiRecruitApiError";
import { ensureAiRecruitClientSession, isInvalidAiRecruitSession } from "src/util/aiRecruitClientSession";

// 每个 BOSS 登录周期首次检测到已登录时自动采集。
const AUTO_BOSS_COLLECTION_ENABLED = true;

let nextVersion = 0;
let sessionRebuildInflight = null;
const REPORT_RETRY_DELAYS_MS = [1_000, 3_000];
const REPORT_RETRY_TIMER_MS = 30_000;
const BUSINESS_DAY_REFRESH_CHECK_MS = 60_000;
const BUSINESS_DAY_REFRESH_RETRY_MS = 5 * 60_000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reportWithRetry(store, operation, options = {}) {
  let lastError = null;
  for (let attempt = 0; attempt <= REPORT_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = normalizeAiRecruitApiError(
        error,
        options.fallbackCode || "CHANNEL_SYNC_FAILED",
        options.fallbackMessage || "渠道状态同步失败"
      );
      const retryable =
        lastError.retryable && lastError.code !== "SESSION_CONTEXT_CHANGED";
      if (!retryable || attempt >= REPORT_RETRY_DELAYS_MS.length) break;
      await delay(REPORT_RETRY_DELAYS_MS[attempt]);
    }
  }
  store.commit("patchAiRecruitClientSession", {
    lastError: serializeAiRecruitApiError(lastError)
  });
  throw lastError;
}

function nextMonotonicVersion(store) {
  nextVersion = nextAiRecruitChannelStateVersion(
    Math.max(nextVersion, Number(store?.state?.AiRecruitClient?.channelStateVersion || 0)),
    Date.now()
  );
  return nextVersion;
}

function hasSession(store) {
  const client = store?.state?.AiRecruitClient;
  return Boolean(
    client?.clientSessionId &&
      Number(client?.sessionEpoch) > 0 &&
      !client?.recruitAuthFailure?.code &&
      !["CLOSED", "ERROR"].includes(String(client?.state || "").toUpperCase())
  );
}

function isBossLoggedIn(store) {
  return store?.getters?.getChannelConf?.BOSS?.login === true;
}

function snapshotFingerprint(store) {
  const data = store?.state?.BossData || {};
  return [
    data.collectionStartedAt || 0,
    data.account?.capturedAt || 0,
    data.lastFetchedAt || 0,
    data.accountPrivileges?.capturedAt || 0,
    data.lastCollectedAt || 0,
    data.snapshotStatus || "",
    Array.isArray(data.purchasedJobPrivileges)
      ? data.purchasedJobPrivileges.length
      : 0
  ].join("|");
}

function canReportFullSnapshot(store) {
  const data = store?.state?.BossData || {};
  return canReportBossFullSnapshot({
    login: isBossLoggedIn(store),
    account: data.account,
    jobsComplete: data.jobsComplete,
    accountPrivileges: data.accountPrivileges,
    jobList: data.jobList,
    snapshotStatus: data.snapshotStatus
  });
}

function rebuildClientSessionAfterContextChange(store) {
  if (sessionRebuildInflight) return sessionRebuildInflight;
  if (store?.state?.AiRecruitClient?.recruitAuthFailure?.code) {
    return Promise.resolve(null);
  }
  store.commit("clearAiRecruitClientSession");
  sessionRebuildInflight = ensureAiRecruitClientSession({ store, force: true }).finally(() => {
    sessionRebuildInflight = null;
  });
  return sessionRebuildInflight;
}

async function reportChannelState(store, channelLoginState, fullSnapshot, options = {}) {
  if (!hasSession(store)) return null;
  if (
    channelLoginState === "LOGGED_IN" &&
    (!fullSnapshot || !canReportFullSnapshot(store))
  ) {
    return null;
  }
  const client = store.state.AiRecruitClient;
  if (fullSnapshot && options.reporter) {
    const key = JSON.stringify([client.clientSessionId, client.sessionEpoch, snapshotFingerprint(store)]);
    return options.reporter.send(key, () => sendChannelState(store, channelLoginState, fullSnapshot, options));
  }
  return sendChannelState(store, channelLoginState, fullSnapshot, options);
}

async function sendChannelState(store, channelLoginState, fullSnapshot, options) {
  const client = store.state.AiRecruitClient;
  const channelStateVersion = nextMonotonicVersion(store);
  const payload = buildAiRecruitChannelStatePayload({
    session: client,
    channelLoginState,
    snapshot: fullSnapshot ? store.getters.getBossSnapshot : null,
    channelStateVersion,
    occurredAt: new Date().toISOString()
  });
  const collectionId = fullSnapshot ? store.getters.getBossSnapshot?.collectionStartedAt : null;
  const isCurrentSession = () => store.state.AiRecruitClient.clientSessionId === payload.clientSessionId &&
    Number(store.state.AiRecruitClient.sessionEpoch) === payload.sessionEpoch;
  let data;
  try {
    if (Array.isArray(payload.snapshot?.jobs)) {
      runtimeEvent("collection", "channel.state", "REQUEST", {
        collectionId, jobCount: payload.snapshot.jobs.length
      });
    }
    const response = await reportAiRecruitChannelState(payload);
    data = assertAiRecruitApiSuccess(response, {
      fallbackCode: "CHANNEL_STATE_SYNC_FAILED",
      fallbackMessage: "BOSS 渠道状态同步失败"
    });
  } catch (error) {
    const normalized = normalizeAiRecruitApiError(
      error,
      "CHANNEL_STATE_SYNC_FAILED",
      "BOSS 渠道状态同步失败"
    );
    runtimeEvent("collection", "channel.state", "FAILED", { collectionId, errorCode: normalized.code });
    if (!isCurrentSession()) return null;
    if (isInvalidAiRecruitSession(normalized.code)) {
      // 新会话写入后，已有的 session watcher 会用当前登录周期的完整快照重新上报。
      await ensureAiRecruitClientSession({ store, replacesSession: `${payload.clientSessionId}:${payload.sessionEpoch}` });
      return null;
    }
    if (normalized.code === "SESSION_CONTEXT_CHANGED" && !options.contextRetry) {
      await rebuildClientSessionAfterContextChange(store);
      await reportChannelState(store, channelLoginState, fullSnapshot, {
        ...options, contextRetry: true
      });
      return null; // 新会话自行确认，旧会话的请求未成功。
    }
    throw normalized;
  }
  if (!isCurrentSession()) return null;
  runtimeEvent("collection", "channel.state", "RESPONSE", { collectionId, jobCount: data.jobCount, state: data.state, status: channelLoginState });
  store.commit("patchAiRecruitClientSession", {
    clientSessionId: data.clientSessionId || client.clientSessionId,
    sessionEpoch: data.sessionEpoch || client.sessionEpoch,
    state: data.state || client.state,
    channelAccountId: data.channelAccountId || client.channelAccountId,
    channelLoginState: data.channelLoginState || channelLoginState,
    channelStateVersion: data.channelStateVersion || channelStateVersion,
    jobSnapshotVersion: data.jobSnapshotVersion ?? client.jobSnapshotVersion,
    lastError: null
  });
  return data;
}

function reportLogoutOnly(store) {
  return reportWithRetry(
    store,
    () => reportChannelState(store, "NOT_LOGGED_IN", false),
    {
      fallbackCode: "CHANNEL_LOGOUT_SYNC_FAILED",
      fallbackMessage: "BOSS 渠道退出态同步失败"
    }
  );
}

function reportCurrentSnapshot(store, reporter) {
  if (!canReportFullSnapshot(store)) return Promise.resolve(null);
  return reportWithRetry(store, () => reportChannelState(store, "LOGGED_IN", true, { reporter }), {
    fallbackCode: "CHANNEL_SNAPSHOT_SYNC_FAILED",
    fallbackMessage: "BOSS 账号、职位和权益同步失败"
  });
}

/**
 * 监听 BOSS 登录态和本地快照。退出登录时立即上报退出态；登录成功时等当前
 * 登录周期完成采集，并在账号、完整职位和账号权益齐备后上报全量 channel-state。
 */
export function startAiRecruitChannelSync(store, startup = Promise.resolve()) {
  let stopped = false;
  let taskQueue = Promise.resolve();
  const reporter = createSnapshotReporter();
  let autoCollectionAttempted = false;
  let readinessCycle = new AbortController();
  let readinessRetry;
  let lastObservedLogin = null;
  let loginCycleStartedAt = Date.now();
  let reportRetryTimer = null;
  let pendingLogoutReport = false;
  let pendingSnapshotReport = false;
  let observedBusinessDate = currentBusinessDate();
  let pendingBusinessDayRefresh = "";
  let businessDayRefreshAttemptedAt = 0;
  let businessDayRefreshInFlight = false;
  let businessDayRefreshTimer = null;
  let snapshotContextReady =
    Number(store.state.BossData?.account?.capturedAt || 0) >= loginCycleStartedAt;

  const clearReportRetry = () => {
    if (reportRetryTimer) {
      clearTimeout(reportRetryTimer);
      reportRetryTimer = null;
    }
  };

  const scheduleReportRetry = () => {
    if (stopped || reportRetryTimer) return;
    reportRetryTimer = setTimeout(() => {
      reportRetryTimer = null;
      retryPendingReports();
    }, REPORT_RETRY_TIMER_MS);
  };

  const enqueue = (task) => {
    taskQueue = taskQueue.then(task).catch((error) => {
      store.commit("patchAiRecruitClientSession", {
        lastError: serializeAiRecruitApiError(error)
      });
    });
    return taskQueue;
  };

  let startupComplete = false;
  const eligible = () => startupComplete && !stopped && hasSession(store) &&
    !store.getters.getIhrAuthModalVisible;
  const authorization = createBossCollectionAuthorization({
    eligible,
    readStatus: () => window.api?.ihrBridge?.getAccessTokenStatus?.(),
    onChange(valid) {
      if (stopped) return;
      runtimeEvent("collection", "collection.authorization", valid ? "READY" : "BLOCKED");
      if (valid) {
        if (isBossLoggedIn(store)) syncLogin(true);
        return;
      }
      readinessCycle.abort();
      readinessCycle = new AbortController();
      clearTimeout(readinessRetry);
      autoCollectionAttempted = false;
      pendingSnapshotReport = false;
      snapshotContextReady = false;
      loginCycleStartedAt = Date.now();
      reporter.reset();
      clearJobDiagnostics();
    }
  });

  const canCollect = cycle => !cycle.signal.aborted && authorization.ready() &&
    isBossEnabled(store) && isBossLoggedIn(store);

  // 两个自动入口共用同一取消周期，授权失效后即使旧采集迟到也不再应用。
  const collect = async (cycle, reason) => {
    if (!canCollect(cycle) || !(await authorization.verify()) || !canCollect(cycle)) return null;
    const collectionDate = currentBusinessDate();
    autoCollectionAttempted = true;
    clearTimeout(readinessRetry);
    const result = await ensureBossSnapshot(store, {
      force: true, loginCycleSignal: cycle.signal, reason
    });
    if (!canCollect(cycle)) return null;
    snapshotContextReady = result?.status === "SUCCESS" && Boolean(result?.snapshot);
    if (snapshotContextReady && collectionDate === currentBusinessDate()) {
      observedBusinessDate = collectionDate;
      pendingBusinessDayRefresh = "";
    }
    return result;
  };

  const syncLogin = (login) => {
    if (stopped) return;
    const loginChanged = lastObservedLogin !== login;
    const reLoggedIn = loginChanged && lastObservedLogin === false;
    lastObservedLogin = login;
    if (!login || !isBossEnabled(store)) {
      clearJobDiagnostics();
      readinessCycle.abort();
      readinessCycle = new AbortController();
      clearTimeout(readinessRetry);
      autoCollectionAttempted = false;
    }
    const cycle = readinessCycle;
    if (!login || reLoggedIn) {
      reporter.reset();
      snapshotContextReady = false;
      pendingSnapshotReport = false;
      loginCycleStartedAt = Date.now();
    }
    if (login) pendingLogoutReport = false;
    const loginCycleNeedsCollection = Boolean(login && !autoCollectionAttempted);
    const forceCollection =
      AUTO_BOSS_COLLECTION_ENABLED && loginCycleNeedsCollection;

    enqueue(async () => {
      if (stopped) return;
      const currentLogin = lastObservedLogin;
      if (shouldReportBossLogout({ hasSession: hasSession(store), login: currentLogin })) {
        pendingLogoutReport = true;
        try {
          await reportLogoutOnly(store);
          pendingLogoutReport = false;
        } catch {
          scheduleReportRetry();
          return;
        }
      }
      if (!currentLogin || stopped || !canCollect(cycle)) {
        if (!pendingSnapshotReport) clearReportRetry();
        return;
      }
      if (loginCycleNeedsCollection && !AUTO_BOSS_COLLECTION_ENABLED) {
        console.info(
          `${BOSS_COLLECTION_LOG_PREFIX} skipped=auto_collection_disabled`
        );
      }
      let result = null;
      if (forceCollection && !autoCollectionAttempted && !cycle.signal.aborted && isBossEnabled(store)) {
        if (!(await authorization.verify()) || !canCollect(cycle)) return;
        const started = Date.now();
        let previous;
        const state = await waitForBossCollectionPage(cycle.signal, (sample) => {
          const key = JSON.stringify(sample);
          if (previous === key) return;
          previous = key;
          console.info(BOSS_COLLECTION_LOG_PREFIX, "boss_login_auto 页面检查", sample);
          runtimeEvent("collection", "collection.auto_ready", "CHECK", {
            triggerSource: "BOSS_LOGIN_AUTO",
            state: sample.state,
            pagePath: sample.path,
            targetVisible: sample.menuVisible,
            durationMs: Date.now() - started
          });
        });
        runtimeEvent("collection", "collection.auto_ready", state === "READY" ? "SUCCESS" : "SKIP", {
          reason: state, durationMs: Date.now() - started
        });
        if (!canCollect(cycle)) return;
        if (state !== "READY") {
          const delayMs = bossReadinessRetryDelay(state);
          if (delayMs !== null) {
            clearTimeout(readinessRetry);
            readinessRetry = setTimeout(() => {
              if (!cycle.signal.aborted && !autoCollectionAttempted) syncLogin(isBossLoggedIn(store));
            }, delayMs);
          }
          return;
        }
        result = await collect(cycle, "boss_login_auto");
        if (!result || !canCollect(cycle)) return;
      }
      if (stopped) return;
      if (
        shouldReportBossSnapshot({
          hasSession: hasSession(store),
          login: currentLogin,
          collecting: store.state.BossData?.collecting,
          snapshotContextReady,
          canReportFullSnapshot: canReportFullSnapshot(store)
        }) &&
        (result?.snapshot || canReportFullSnapshot(store))
      ) {
        try {
          await reportCurrentSnapshot(store, reporter);
          pendingSnapshotReport = false;
          clearReportRetry();
        } catch {
          pendingSnapshotReport = true;
          scheduleReportRetry();
        }
      }
    });
  };

  const syncSnapshot = () => {
    if (!authorization.ready()) return;
    const bossData = store.state.BossData || {};
    if (
      !snapshotContextReady &&
      !bossData.collecting &&
      bossData.snapshotStatus === "SUCCESS" &&
      Number(bossData.lastCollectedAt || 0) >= loginCycleStartedAt &&
      bossData.account?.externalUserId &&
      bossData.account?.externalCompanyId
    ) {
      snapshotContextReady = true;
    }
    if (
      stopped ||
      !snapshotContextReady ||
      !hasSession(store) ||
      bossData.collecting ||
      !isBossLoggedIn(store)
    ) {
      return;
    }
    if (!canReportFullSnapshot(store)) return;
    enqueue(async () => {
      if (!authorization.ready() || !snapshotContextReady || store.state.BossData?.collecting) return;
      try {
        await reportCurrentSnapshot(store, reporter);
        pendingSnapshotReport = false;
        if (!stopped) {
          clearReportRetry();
        }
      } catch {
        pendingSnapshotReport = true;
        scheduleReportRetry();
      }
    });
  };

  const refreshBusinessDaySnapshot = () => {
    const currentDate = currentBusinessDate();
    if (currentDate !== observedBusinessDate) {
      observedBusinessDate = currentDate;
      pendingBusinessDayRefresh = currentDate;
      businessDayRefreshAttemptedAt = 0;
    }
    if (
      stopped ||
      !pendingBusinessDayRefresh ||
      !authorization.ready() ||
      !autoCollectionAttempted ||
      businessDayRefreshInFlight ||
      Date.now() - businessDayRefreshAttemptedAt < BUSINESS_DAY_REFRESH_RETRY_MS
    ) {
      return;
    }
    if (
      !shouldRunBossBusinessDayRefresh({
        dueBusinessDate: pendingBusinessDayRefresh,
        currentBusinessDate: currentDate,
        hasSession: hasSession(store),
        login: isBossLoggedIn(store),
        collecting: store.state.BossData?.collecting,
        stopped
      })
    ) {
      return;
    }

    const cycle = readinessCycle;
    const refreshDate = pendingBusinessDayRefresh;
    businessDayRefreshAttemptedAt = Date.now();
    businessDayRefreshInFlight = true;
    enqueue(async () => {
      try {
        if (
          !canCollect(cycle) || pendingBusinessDayRefresh !== refreshDate ||
          !shouldRunBossBusinessDayRefresh({
            dueBusinessDate: pendingBusinessDayRefresh,
            currentBusinessDate: currentBusinessDate(),
            hasSession: hasSession(store),
            login: isBossLoggedIn(store),
            collecting: store.state.BossData?.collecting,
            stopped
          })
        ) {
          return;
        }
        const reason = `boss_business_day_${refreshDate}`;
        console.info(
          `${BOSS_COLLECTION_LOG_PREFIX} business-day refresh trigger date=${refreshDate}`
        );
        const result = await collect(cycle, reason);
        if (!result || !canCollect(cycle) || !snapshotContextReady || !canReportFullSnapshot(store)) return;
        try {
          await reportCurrentSnapshot(store, reporter);
          pendingSnapshotReport = false;
          clearReportRetry();
        } catch {
          pendingSnapshotReport = true;
          scheduleReportRetry();
        }
      } finally {
        businessDayRefreshInFlight = false;
      }
    });
  };

  const retryPendingReports = () => {
    const initialAction = selectAiRecruitChannelRetryAction({
      pendingLogout: pendingLogoutReport,
      pendingSnapshot: pendingSnapshotReport,
      hasSession: hasSession(store),
      canReportSnapshot: snapshotContextReady && canReportFullSnapshot(store),
      stopped
    });
    if (initialAction === AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE) return;

    enqueue(async () => {
      if (stopped) return;
      const action = selectAiRecruitChannelRetryAction({
        pendingLogout: pendingLogoutReport,
        pendingSnapshot: pendingSnapshotReport,
        hasSession: hasSession(store),
        canReportSnapshot: snapshotContextReady && canReportFullSnapshot(store),
        stopped
      });
      if (action === AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE) {
        clearReportRetry();
        return;
      }
      if (action === AI_RECRUIT_CHANNEL_RETRY_ACTION.WAIT_FOR_SNAPSHOT) {
        scheduleReportRetry();
        return;
      }

      if (action === AI_RECRUIT_CHANNEL_RETRY_ACTION.LOGOUT_STATE) {
        if (
          !shouldReportBossLogout({
            hasSession: hasSession(store),
            login: isBossLoggedIn(store)
          })
        ) {
          pendingLogoutReport = false;
        } else {
          try {
            await reportLogoutOnly(store);
            pendingLogoutReport = false;
          } catch {
            scheduleReportRetry();
            return;
          }
        }
        if (!isBossLoggedIn(store)) {
          pendingSnapshotReport = false;
          if (!pendingLogoutReport) clearReportRetry();
          return;
        }
      }

      if (
        shouldReportBossSnapshot({
          hasSession: hasSession(store),
          login: isBossLoggedIn(store),
          collecting: store.state.BossData?.collecting,
          snapshotContextReady,
          canReportFullSnapshot: canReportFullSnapshot(store)
        }) &&
        pendingSnapshotReport
      ) {
        try {
          await reportCurrentSnapshot(store, reporter);
          pendingSnapshotReport = false;
        } catch {
          scheduleReportRetry();
          return;
        }
      }

      if (pendingLogoutReport || pendingSnapshotReport) {
        scheduleReportRetry();
      } else {
        clearReportRetry();
      }
    });
  };

  // 响应授权失败、弹窗和会话关闭，不能等到下一次心跳才停止页面操作。
  const stopAuthWatch = store.watch(
    () => hasSession(store) && !store.getters.getIhrAuthModalVisible,
    available => {
      if (!available) authorization.invalidate();
      else if (startupComplete) void authorization.verify();
    },
    { flush: "sync" }
  );
  // 复用心跳时机发现同一客户端会话内的令牌更新，无需轮询招聘接口。
  const stopHeartbeatWatch = store.watch(
    () => store.state.AiRecruitClient?.lastHeartbeatAt,
    () => { if (eligible()) void authorization.verify(); }
  );
  void startup.then(() => {
    if (stopped) return;
    startupComplete = true;
    void authorization.verify();
  }, () => {
    if (!stopped) runtimeEvent("collection", "collection.authorization", "FAILED");
  });

  const stopLoginWatch = store.watch(
    () => isBossLoggedIn(store),
    (login) => syncLogin(login),
    { immediate: true }
  );
  const stopEnabledWatch = store.watch(
    () => isBossEnabled(store), () => syncLogin(isBossLoggedIn(store))
  );
  const stopSnapshotWatch = store.watch(
    () => snapshotFingerprint(store),
    () => syncSnapshot(),
    { immediate: true }
  );
  const stopSessionWatch = store.watch(
    () => JSON.stringify([store.state.AiRecruitClient?.clientSessionId, store.state.AiRecruitClient?.sessionEpoch]),
    () => {
      clearJobDiagnostics();
      if (hasSession(store) && (!isBossLoggedIn(store) || authorization.ready())) syncLogin(isBossLoggedIn(store));
    }
  );
  businessDayRefreshTimer = setInterval(
    refreshBusinessDaySnapshot,
    BUSINESS_DAY_REFRESH_CHECK_MS
  );

  return () => {
    stopped = true;
    stopAuthWatch();
    stopHeartbeatWatch();
    authorization.stop();
    clearJobDiagnostics();
    readinessCycle.abort();
    clearTimeout(readinessRetry);
    stopEnabledWatch();
    clearReportRetry();
    if (businessDayRefreshTimer) {
      clearInterval(businessDayRefreshTimer);
      businessDayRefreshTimer = null;
    }
    stopLoginWatch?.();
    stopSnapshotWatch?.();
    stopSessionWatch?.();
  };
}

export default { startAiRecruitChannelSync };
