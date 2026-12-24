import { watchTaskPower, hasLocalTask } from "./taskPowerGuard.js";
import currentTaskPoller from "./automation/currentTaskPoller.js";
import { expectPowerHeartbeat, beginPowerRecovery, finishPowerRecovery, powerBlocksTasks, powerGeneration, suspendTasks } from "./clientPowerState.js";
import { captureRuntimeTask, runtimeEvent } from "./runtimeLog.js";
import Cookies from "js-cookie";
import {
  heartbeatAiRecruitClientSession,
  openAiRecruitClientSession
} from "src/api/aiRecruit/ClientSessionApi";
import { isElectronClient } from "src/util/openChannelLoginUrl";
import {
  AiRecruitApiError,
  assertAiRecruitApiSuccess,
  normalizeAiRecruitApiError,
  serializeAiRecruitApiError
} from "src/util/aiRecruitApiError";
import {
  buildAiRecruitClientHeartbeatPayload,
  resolveRecruitAccessTokenValid
} from "src/util/aiRecruitClientHeartbeat";
import { nextAiRecruitChannelStateVersion } from "src/util/aiRecruitChannelStateVersion";
import {
  buildAiRecruitHeartbeatLeasePatch,
  isAiRecruitHeartbeatLeaseResponseCurrent,
  isAiRecruitHeartbeatSessionCurrent
} from "src/util/aiRecruitTaskContext";
import {
  createRecruitAuthFailureGuard,
  isRecruitAuthFailureEventCurrent,
  normalizeRecruitAuthFailureEvent
} from "src/util/aiRecruitAuthFailure";

const INSTANCE_STORAGE_KEY = "ai_recruit_client_instances_v1";
const DEVICE_STORAGE_KEY = "ai_recruit_device_id_v1";
const HEARTBEAT_INTERVAL_MS = 10_000;
const CLOSE_HEARTBEAT_WAIT_MS = 900;

let storeRef = null;
let sleepSession = null;
let powerRetry = null;
let recoverPower = null;
let heartbeatTimer = null;
let taskPower = null;
let healthySession = "";
const heartbeatsBySession = new Map();
let openInflight = null;
let openInflightScopeKey = "";
let openRequest = null;
let heartbeatFailureCount = 0;
let lastHealthyHeartbeat = 0;
let closeGeneration = 0;
let pageHideHandlerInstalled = false;
let appLifecycleHandlerInstalled = false;
let onlineHandlerInstalled = false;
let reportedCloseSessionKey = "";
let authFailureHandling = null;
let authFailureHandlingGeneration = null;
const authFailureGuard = createRecruitAuthFailureGuard();

function randomId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function readJsonStorage(key) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function writeJsonStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 本地存储不可用时仍允许当前进程建立会话。
  }
}

function getClientInstanceId(companyId) {
  const instances = readJsonStorage(INSTANCE_STORAGE_KEY);
  return companyId ? String(instances[companyId] || "") : "";
}

function saveClientInstanceId(companyId, clientInstanceId) {
  if (!companyId || !clientInstanceId) return;
  const instances = readJsonStorage(INSTANCE_STORAGE_KEY);
  instances[companyId] = clientInstanceId;
  writeJsonStorage(INSTANCE_STORAGE_KEY, instances);
}

function getDeviceId() {
  let deviceId = "";
  try {
    deviceId = window.localStorage.getItem(DEVICE_STORAGE_KEY) || "";
  } catch {
    deviceId = "";
  }
  if (!deviceId) {
    deviceId = `dev_${randomId().replace(/-/g, "")}`;
    try {
      window.localStorage.setItem(DEVICE_STORAGE_KEY, deviceId);
    } catch {
      // ignore
    }
  }
  return deviceId;
}

function getAppVersion() {
  return String(window.__IKUAIZHAO_NATIVE__?.version || "0.0.0");
}

function getPlatformName() {
  const platform = String(window.__IKUAIZHAO_NATIVE__?.platform || "");
  if (platform === "darwin") return "macOS";
  if (platform === "win32") return "Windows";
  if (platform === "linux") return "Linux";
  return platform || "unknown";
}

function currentUserScope(userInfo) {
  return String(userInfo?.id || userInfo?.userId || "unknown");
}

function sessionScopeKey(userScope, recruitCompanyId) {
  return `${userScope}|${recruitCompanyId}`;
}

function ensureOpenRequest(scopeKey, forceNew = false, replacesSession = "") {
  if (forceNew || !openRequest || openRequest.scopeKey !== scopeKey || openRequest.replacesSession !== replacesSession) {
    openRequest = { scopeKey, replacesSession, openRequestId: randomId() };
  }
  return openRequest.openRequestId;
}

function resolveRecruitCompanyId(store, explicitCompanyId, userInfo) {
  return String(
    explicitCompanyId ||
      store?.state?.AiRecruitClient?.recruitCompanyId ||
      store?.getters?.getLastRecruitCompanyId ||
      userInfo?.externalCompanyId ||
      userInfo?.companyId ||
      ""
  );
}

function sessionState(store) {
  return String(store?.state?.AiRecruitClient?.state || "SSO_AUTHENTICATED");
}

function closeSessionKey(store) {
  const client = store?.state?.AiRecruitClient;
  if (!client?.clientSessionId || !client?.sessionEpoch) return "";
  return `${client.clientSessionId}:${client.sessionEpoch}`;
}

function hasActiveClientSession(store) {
  const client = store?.state?.AiRecruitClient;
  return Boolean(
    closeSessionKey(store) && !["CLOSED", "ERROR"].includes(String(client?.state || ""))
  );
}

function currentSessionKey(store) {
  const client = store?.state?.AiRecruitClient;
  if (!client?.clientSessionId || !client?.sessionEpoch) return "";
  return `${client.clientSessionId}:${client.sessionEpoch}`;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readRecruitAccessTokenValid() {
  return resolveRecruitAccessTokenValid(window.api?.ihrBridge);
}

async function readRecruitAccessTokenStatus() {
  const ihrBridge = window.api?.ihrBridge;
  if (typeof ihrBridge?.getAccessTokenStatus !== "function") return null;
  try {
    return await ihrBridge.getAccessTokenStatus();
  } catch {
    return null;
  }
}

function buildHeartbeatPayload(store, state, recruitAccessTokenValid) {
  return buildAiRecruitClientHeartbeatPayload({
    client: store?.state?.AiRecruitClient,
    state,
    appVersion: getAppVersion(),
    recruitAccessTokenValid
  });
}

async function sendHeartbeat(state) {
  const generation = closeGeneration;
  const store = storeRef;
  const client = store?.state?.AiRecruitClient;
  if (!client?.clientSessionId || !client?.sessionEpoch) return null;
  if (["CLOSED", "ERROR"].includes(String(client.state || ""))) return null;

  const sessionKey = currentSessionKey(store);
  const started = Date.now();
  const recruitAccessTokenValid = await readRecruitAccessTokenValid();
  const tokenReadMs = Date.now() - started;
  if (generation !== closeGeneration || currentSessionKey(store) !== sessionKey) return null;
  const heartbeatPayload = buildHeartbeatPayload(store, state, recruitAccessTokenValid);
  const heartbeatContext = heartbeatPayload.currentTaskId ? captureRuntimeTask(heartbeatPayload.currentTaskId) : {};
  let data;
  try {
    const response = await heartbeatAiRecruitClientSession(heartbeatPayload);
    data = assertAiRecruitApiSuccess(response, {
      fallbackCode: "CLIENT_HEARTBEAT_FAILED", fallbackMessage: "客户端会话心跳失败"
    });
  } catch (error) {
    runtimeEvent("session", "heartbeat", "FAILED", { ...heartbeatContext, taskLeaseEpoch: heartbeatPayload.taskLeaseEpoch,
      durationMs: lastHealthyHeartbeat ? Date.now() - lastHealthyHeartbeat : undefined, errorCode: normalizeAiRecruitApiError(error).code });
    throw error;
  }
  if (generation !== closeGeneration) return null;
  const currentClient = store.state?.AiRecruitClient || client;
  if (!isAiRecruitHeartbeatSessionCurrent(heartbeatPayload, currentClient)) {
    console.warn("[AI寻聘会话] 忽略已切换客户端会话的心跳响应");
    return data;
  }
  const leaseResponseCurrent = isAiRecruitHeartbeatLeaseResponseCurrent(
    heartbeatPayload,
    currentClient
  );
  const sessionPatch = {
    clientSessionId: data.clientSessionId || client.clientSessionId,
    sessionEpoch: data.sessionEpoch || client.sessionEpoch,
    state: data.state || client.state,
    connectionState: data.connectionState || "ONLINE",
    serverTime: data.serverTime || "",
    lastHeartbeatAt: Date.now(),
    lastError: null
  };
  if (!leaseResponseCurrent || data.taskLeaseState === "LOST" || (data.taskLeaseState || "NONE") !== (currentClient.taskLeaseState || "NONE") || heartbeatFailureCount > 0 || data.state !== client.state) {
    runtimeEvent("session", "heartbeat", leaseResponseCurrent ? "STATE" : "STALE", {
      ...heartbeatContext, taskLeaseEpoch: heartbeatPayload.taskLeaseEpoch,
      state: data.state, status: data.taskLeaseState
    });
  }
  if (leaseResponseCurrent && (!heartbeatPayload.currentTaskId || data.taskLeaseState === "ACTIVE")) {
    lastHealthyHeartbeat = Date.now();
    healthySession = sessionKey;
  }
  if (heartbeatPayload.currentTaskId && !state) {
    runtimeEvent("session", "heartbeat.health", "RESPONSE", {
      ...heartbeatContext, tokenReadMs, durationMs: Date.now() - started, status: data.taskLeaseState
    });
  }
  if (leaseResponseCurrent) {
    sessionPatch.taskLeaseState = String(data.taskLeaseState || "NONE").toUpperCase();
    sessionPatch.currentTaskLeaseEpoch = Number(data.taskLeaseEpoch) || 0;
    sessionPatch.taskLeaseExpiresAt = data.leaseExpiresAt || null;
  }
  store.commit("patchAiRecruitClientSession", sessionPatch);
  if (leaseResponseCurrent) {
    const taskLeasePatch = buildAiRecruitHeartbeatLeasePatch(currentClient, data);
    if (taskLeasePatch) {
      store.commit("SearchTasks/patchTask", taskLeasePatch);
    }
  } else {
    console.warn("[AI寻聘会话] 忽略过期任务租约心跳响应，补发当前租约心跳", {
      requestTaskLeaseEpoch: Number(heartbeatPayload.taskLeaseEpoch) || 0,
      currentTaskLeaseEpoch: Number(currentClient.currentTaskLeaseEpoch) || 0
    });
    setTimeout(() => {
      if (hasActiveClientSession(storeRef)) void runHeartbeat();
    }, 0);
  }
  if (leaseResponseCurrent && String(data.taskLeaseState || "").toUpperCase() === "LOST") {
    store.commit("setAiRecruitReplyTaskState", {
      state: "FAILED",
      error: {
        code: "BOSS_REPLY_TASK_LEASE_LOST",
        message: "回复任务租约已失效"
      }
    });
    const taskId = String(currentClient.currentTaskId || data.currentTaskId || "");
    const searchTask = taskId
      ? store.state?.SearchTasks?.tasksById?.[taskId]
      : null;
    if (
      searchTask?.chatId &&
      ["WAITING", "RUNNING", "RESTING"].includes(
        String(searchTask.taskStatus || "").toUpperCase()
      )
    ) {
      void store
        .dispatch("SearchTasks/stopForChat", {
          chatId: searchTask.chatId,
          errorCode: "TASK_LEASE_LOST",
          errorMessage: "任务租约已失效，当前职位任务已停止"
        })
        .then(() => {
          store.commit("clearAiRecruitTaskLease", taskId);
        })
        .catch((error) => {
          console.warn("[AI寻聘会话] 租约失效后停止搜索任务失败:", error?.message || error);
        });
    }
  }
  heartbeatFailureCount = 0;
  return data;
}

// 仅显式的会话身份错误允许重建；连接超时、授权失败和任务租约错误另行处理。
export function isInvalidAiRecruitSession(code) {
  return ["CLIENT_SESSION_CLOSED", "CLIENT_SESSION_NOT_FOUND", "CLIENT_SESSION_EPOCH_MISMATCH"].includes(code);
}

function runHeartbeat(allowRecovery = true) {
  if (powerBlocksTasks()) return Promise.resolve(null);
  if (!hasActiveClientSession(storeRef)) return Promise.resolve(null);
  const store = storeRef;
  const sessionKey = currentSessionKey(store);
  if (heartbeatsBySession.has(sessionKey)) return heartbeatsBySession.get(sessionKey);
  const generation = closeGeneration;
  const stillCurrent = () => generation === closeGeneration && currentSessionKey(store) === sessionKey &&
    !store.state.AiRecruitClient.recruitAuthFailure?.code;
  const heartbeat = sendHeartbeat()
    .catch(async (error) => {
      if (!stillCurrent()) return null;
      const { code } = normalizeAiRecruitApiError(error);
      if (!allowRecovery || !isInvalidAiRecruitSession(code)) {
        throw error;
      }
      // 保留旧标识直到建立成功；断网重试仍使用同一个替换请求号。
      await ensureAiRecruitClientSession({ store, replacesSession: sessionKey });
      return null;
    })
    .catch((error) => {
      const normalized = normalizeAiRecruitApiError(
        error,
        "CLIENT_HEARTBEAT_FAILED",
        "客户端会话心跳失败"
      );
      if (!stillCurrent()) return null;
      heartbeatFailureCount += 1;
      if (storeRef) {
        storeRef.commit("patchAiRecruitClientSession", {
          connectionState: heartbeatFailureCount >= 3 ? "OFFLINE" : "UNSTABLE",
          lastError: serializeAiRecruitApiError(normalized)
        });
      }
      return null;
    })
    .finally(() => {
      heartbeatsBySession.delete(sessionKey);
    });
  heartbeatsBySession.set(sessionKey, heartbeat);
  return heartbeat;
}

function startHeartbeatTimer() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  taskPower ||= watchTaskPower(storeRef, window.api?.appLifecycle);
  let previous = Date.now();
  heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const webLagMs = Math.max(0, now - previous - HEARTBEAT_INTERVAL_MS);
    previous = now;
    if (!powerBlocksTasks() && hasLocalTask(storeRef.state)) {
      taskPower?.refresh();
      const key = currentSessionKey(storeRef);
      runtimeEvent("session", "heartbeat.health", "CHECK", {
        ...captureRuntimeTask(storeRef.state.AiRecruitClient.currentTaskId),
        webLagMs, heartbeatPending: heartbeatsBySession.has(key),
        healthyAgeMs: healthySession === key ? Math.max(0, now - lastHealthyHeartbeat) : undefined
      });
    }
    void runHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
}

function scheduleHeartbeat(allowImmediateRecovery = true) {
  startHeartbeatTimer();
  return runHeartbeat(allowImmediateRecovery);
}

function ensureChannelStateVersion(store) {
  const client = store?.state?.AiRecruitClient;
  if (Number(client?.channelStateVersion) > 0) return Number(client.channelStateVersion);
  const channelStateVersion = nextAiRecruitChannelStateVersion(0);
  store?.commit("patchAiRecruitClientSession", { channelStateVersion });
  return channelStateVersion;
}

function installOnlineHeartbeat() {
  if (onlineHandlerInstalled || typeof window === "undefined") return;
  onlineHandlerInstalled = true;
  window.addEventListener("online", () => {
    if (recoverPower) { void recoverPower(); return; }
    if (hasActiveClientSession(storeRef)) void runHeartbeat();
  });
}

async function sendClosedHeartbeatKeepalive() {
  const store = storeRef;
  if (!hasActiveClientSession(store)) return false;
  const sessionKey = closeSessionKey(store);
  if (!sessionKey || reportedCloseSessionKey === sessionKey) return false;
  reportedCloseSessionKey = sessionKey;

  const apiBaseUrl = process.env.VUE_APP_API_BASE_URL || "";
  const satoken = Cookies.get("satoken");
  const headers = { "Content-Type": "application/json" };
  if (satoken) headers.satoken = satoken;
  try {
    const request = fetch(`${apiBaseUrl}/ai-recruit/client/session/heartbeat`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers,
      body: JSON.stringify(buildHeartbeatPayload(store, "CLOSED"))
    }).catch(() => null);
    await Promise.race([request, delay(CLOSE_HEARTBEAT_WAIT_MS)]);
    return true;
  } catch {
    return false;
  }
}

function uniqueTaskIds(...values) {
  return [...new Set(values.flat().map((value) => String(value || "").trim()).filter(Boolean))];
}

async function stopLocalRpa(store, taskIds, taskLeaseEpoch, errorCode, errorMessage) {
  const suspendGeneration = errorCode === "SYSTEM_SUSPEND" ? powerGeneration() : null;
  const activeTaskIds = uniqueTaskIds(taskIds);
  const searchState = store?.state?.SearchTasks || {};
  const searchTaskIds = uniqueTaskIds(searchState.runningTaskId, activeTaskIds);
  const stoppedChatIds = new Set();
  for (const taskId of searchTaskIds) {
    const searchTask = searchState.tasksById?.[taskId];
    const chatId = searchTask?.uiChatId || searchTask?.chatId;
    if (!searchTask || !chatId || stoppedChatIds.has(chatId)) continue;
    const latestTask = store.getters?.["SearchTasks/getLatestTaskByChat"]?.(chatId);
    if (String(latestTask?.taskId || "") !== String(taskId)) {
      if (String(searchState.runningTaskId || "") === String(taskId)) {
        store.commit("SearchTasks/markTaskUserStopped", { taskId });
      }
      continue;
    }
    stoppedChatIds.add(chatId);
    void store
      .dispatch("SearchTasks/stopForChat", {
        chatId,
        skipFinish: true,
        errorCode, errorMessage
      })
      .then((result) => {
        if (!result?.ok) {
          console.warn("[AI寻聘会话] 搜索任务无需或无法停止:", result?.message || result);
        }
      })
      .catch((error) => {
        console.warn("[AI寻聘会话] 停止搜索任务失败:", error?.message || error);
      });
  }

  for (const taskId of activeTaskIds) {
    if (searchState.runningTaskId === taskId && !searchState.tasksById?.[taskId]?.chatId) {
      void store.dispatch("SearchTasks/cancel", taskId).catch((error) => {
        console.warn("[AI寻聘会话] 取消未识别搜索任务失败:", error?.message || error);
      });
    }
  }

  for (const queuedTaskId of [...(searchState.queue || [])]) {
    store.commit("SearchTasks/dequeue", queuedTaskId);
  }
  if (searchState.runningTaskId) {
    store.commit("SearchTasks/setRunning", null);
  }

  try {
    const replyRunner = await import("src/util/automation/aiRecruitReplyTaskRunner");
    const runner = replyRunner.default || replyRunner;
    if (suspendGeneration !== null) {
      runner.stopReplyExecutionForSuspend(suspendGeneration);
    } else {
      for (const taskId of activeTaskIds) {
        runner.stopActiveReplyTask?.(taskId, taskLeaseEpoch, errorCode);
      }
    }
  } catch (error) {
    console.warn("[AI寻聘会话] 标记回复任务停止失败:", error?.message || error);
  }

  try {
    const runScript = await import("src/util/automation/runScript");
    await (runScript.default || runScript).cancelAllScripts?.();
  } catch (error) {
    console.warn("[AI寻聘会话] 取消自动化脚本失败:", error?.message || error);
  }
  try {
    await window.api?.automation?.hideOverlay?.();
  } catch {
    // 页面已经销毁或 overlay 未创建时无需继续处理。
  }
}

/**
 * 招聘 accessToken 在实际业务请求中被拒绝后的统一停机入口。
 * 先取消本地 RPA，再通过 i快招自己的 CLOSED 心跳触发后端任务终止和既有通知。
 */
export async function handleRecruitAuthFailureEvent(event, options = {}) {
  const store = options.store;
  if (!store) throw new Error("store is required");
  storeRef = store;

  const normalizedEvent = normalizeRecruitAuthFailureEvent(event);
  if (!normalizedEvent) return { handled: false, reason: "INVALID_EVENT" };

  let tokenStatus = await readRecruitAccessTokenStatus();
  if (!isRecruitAuthFailureEventCurrent(event, tokenStatus)) {
    return { handled: false, reason: "STALE_TOKEN_GENERATION" };
  }

  if (authFailureHandling) {
    if (authFailureHandlingGeneration === normalizedEvent.tokenGeneration) {
      return authFailureHandling;
    }
    await authFailureHandling.catch(() => null);
    tokenStatus = await readRecruitAccessTokenStatus();
    if (!isRecruitAuthFailureEventCurrent(event, tokenStatus)) {
      return { handled: false, reason: "STALE_TOKEN_GENERATION" };
    }
  }

  const failure = authFailureGuard.accept(event);
  if (!failure) return { handled: false, reason: "DUPLICATE_EVENT" };

  const client = store.state?.AiRecruitClient || {};
  const sessionKey = currentSessionKey(store);
  const taskIds = uniqueTaskIds(
    client.currentTaskId,
    client.replyRun?.taskId,
    store.state?.SearchTasks?.runningTaskId
  );
  const taskLeaseEpoch = Number(client.currentTaskLeaseEpoch) || 0;

  store.commit("setAiRecruitAuthFailure", failure);
  store.commit("setIhrAuthModalVisible", true);
  store.commit("patchAiRecruitClientSession", {
    connectionState: "OFFLINE",
    lastError: {
      code: failure.code,
      message: failure.message
    }
  });

  authFailureHandlingGeneration = failure.tokenGeneration;
  authFailureHandling = (async () => {
    await stopLocalRpa(store, taskIds, taskLeaseEpoch, "RECRUIT_AUTH_EXPIRED", "招聘授权已失效，当前任务已停止");
    const closed = await closeAiRecruitClientSession("CLIENT_CLOSED");
    if (!closed) await sendClosedHeartbeatKeepalive();

    // 重新授权可能已经建立了新会话；只允许旧会话写回最终错误态。
    if (sessionKey && currentSessionKey(store) === sessionKey) {
      store.commit("patchAiRecruitClientSession", {
        state: "ERROR",
        connectionState: "OFFLINE",
        recruitAuthFailure: failure,
        lastError: {
          code: failure.code,
          message: failure.message
        }
      });
    }
    for (const activeTaskId of taskIds) {
      store.commit("clearAiRecruitTaskLease", activeTaskId);
    }
    if (
      ["RUNNING", "STOPPING"].includes(String(store.state?.AiRecruitClient?.replyTaskState || "")) ||
      String(store.state?.AiRecruitClient?.dayPlan?.status || "") === "REPLY_RUNNING"
    ) {
      store.commit("setAiRecruitReplyTaskState", {
        state: "FAILED",
        error: { code: failure.code, message: failure.message }
      });
      store.commit("finishAiRecruitReplyRun", {
        state: "FAILED",
        phase: "STOPPED_AUTH_EXPIRED",
        error: { code: failure.code, message: failure.message }
      });
    }
    return { handled: true, failure };
  })().finally(() => {
    if (authFailureHandlingGeneration === failure.tokenGeneration) {
      authFailureHandling = null;
      authFailureHandlingGeneration = null;
    }
  });
  return authFailureHandling;
}

function installPageHideHeartbeat() {
  if (pageHideHandlerInstalled) return;
  pageHideHandlerInstalled = true;
  window.addEventListener("pagehide", () => {
    void closeAiRecruitClientSession("CLIENT_CLOSED", { keepalive: true });
  });
}

function handleSystemPower(signal) {
  const store = storeRef;
  if (!store) return;
  if (signal === "suspend") {
    if (!suspendTasks()) return;
    taskPower?.stop();
    taskPower = null;
    clearTimeout(powerRetry);
    recoverPower = null;
    closeGeneration++;
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    currentTaskPoller.stop("SYSTEM_SUSPEND");
    const client = store.state.AiRecruitClient;
    const key = currentSessionKey(store);
    const closePayload = hasActiveClientSession(store) ? buildHeartbeatPayload(store, "CLOSED") : null;
    const interrupted = { key, closePayload, opening: !!openInflight, cleanup: null };
    sleepSession = interrupted;
    if (client.dayPlan?.nextReplyAt) store.commit("clearLocalReplyAppointment");
    if (closePayload) void sendClosedHeartbeatKeepalive();
    interrupted.cleanup = stopLocalRpa(store, uniqueTaskIds(client.currentTaskId, client.replyRun?.taskId),
      client.currentTaskLeaseEpoch, "SYSTEM_SUSPEND", "电脑已休眠，当前任务已停止")
      .catch(() => runtimeEvent("session", "power.cleanup", "FAILED", { errorCode: "LOCAL_STOP_FAILED" }));
    return;
  }
  if (!beginPowerRecovery()) {
    if (!powerBlocksTasks()) void runHeartbeat();
    return;
  }
  const generation = powerGeneration();
  const old = sleepSession;
  let busy = false;
  const current = () => generation === powerGeneration() && sleepSession === old;
  const recover = async () => {
    if (busy || !current()) return;
    busy = true;
    clearTimeout(powerRetry);
    try {
      const client = store.state.AiRecruitClient;
      if (!old) {
        finishPowerRecovery(generation);
        recoverPower = null;
        return;
      }
      if ((!old.closePayload && !old.opening) || client.recruitAuthFailure?.code ||
          (old.newKey || old.key) !== currentSessionKey(store)) {
        finishPowerRecovery(generation);
        recoverPower = null;
        if (!client.recruitAuthFailure?.code && hasActiveClientSession(store)) await scheduleHeartbeat();
        return;
      }
      // 即使系统冻结前的 keepalive 没送到，也先让旧会话的任务和预约在服务端收口。
      if (old.closePayload && !old.newKey) {
        try {
          assertAiRecruitApiSuccess(await heartbeatAiRecruitClientSession(old.closePayload));
        } catch (error) {
          if (!isInvalidAiRecruitSession(normalizeAiRecruitApiError(error).code)) throw error;
        }
      }
      await old.cleanup;
      if (openInflight) await openInflight.catch(() => null);
      if (!current()) return;
      if (!old.newKey) {
        const context = await ensureAiRecruitClientSession({ store, replacesSession: old.key,
          powerRecovery: true, force: !old.key });
        if (!current()) return;
        if (!context) throw new Error("会话尚未恢复");
        old.newKey = currentSessionKey(store);
        expectPowerHeartbeat(context.clientSessionId);
      }
      try {
        if (!await sendHeartbeat()) throw new Error("会话心跳尚未确认");
      } catch (error) {
        if (isInvalidAiRecruitSession(normalizeAiRecruitApiError(error).code)) {
          old.key = old.newKey;
          old.newKey = null;
          old.closePayload = null;
          old.opening = true;
        }
        throw error;
      }
      if (!current()) return;
      finishPowerRecovery(generation);
      recoverPower = null;
      sleepSession = null;
      startHeartbeatTimer();
      void store.dispatch("SearchTasks/fetchTaskQueue").catch(() => {});
      void store.dispatch("SearchTasks/resumeFromCurrent").catch(() => {});
      runtimeEvent("session", "power.recovery", "END", { status: "HEARTBEAT_CONFIRMED" });
    } catch (error) {
      if (!current()) return;
      runtimeEvent("session", "power.recovery", "FAILED", { errorCode: normalizeAiRecruitApiError(error).code });
      powerRetry = setTimeout(recover, HEARTBEAT_INTERVAL_MS);
    } finally {
      busy = false;
    }
  };
  recoverPower = recover;
  void recover();
}

function installAppLifecycleHandler() {
  if (appLifecycleHandlerInstalled) return;
  const appLifecycle = window.api?.appLifecycle;
  if (!appLifecycle || typeof appLifecycle.onBeforeQuit !== "function") return;
  appLifecycleHandlerInstalled = true;
  appLifecycle.onPowerTransition?.(handleSystemPower);
  appLifecycle.onBeforeQuit(async ({ requestId } = {}) => {
    try {
      await closeAiRecruitClientSession("CLIENT_CLOSED", { keepalive: true });
    } finally {
      try {
        appLifecycle.beforeQuitDone(requestId);
      } catch {
        // 页面已销毁时无需继续处理确认；服务端心跳超时仍会兜底。
      }
    }
  });
}

/** 返回当前进程的客户端会话；没有会话时返回 null。 */
export function getAiRecruitClientSessionContext(store) {
  const client = store?.state?.AiRecruitClient;
  if (!client?.clientSessionId || !client?.sessionEpoch) return null;
  return {
    recruitUserId: client.recruitUserId,
    clientInstanceId: client.clientInstanceId,
    clientSessionId: client.clientSessionId,
    sessionEpoch: client.sessionEpoch,
    state: client.state
  };
}

/**
 * 在现有 SSO 成功后建立会话。相同公司、相同用户的重复调用复用同一 Promise 和
 * 同一 openRequestId；用户或招聘企业变化时生成新的 openRequestId。
 */
export async function ensureAiRecruitClientSession(options = {}) {
  if (!isElectronClient()) return null;
  const { store } = options;
  if (!store) throw new Error("store is required");
  if (options.authorizationRecovered && authFailureHandling) {
    await authFailureHandling.catch(() => null);
  }
  storeRef = store;
  installOnlineHeartbeat();
  installAppLifecycleHandler();
  if (powerBlocksTasks() && !options.powerRecovery) return null;

  const userInfo = options.userInfo || store.getters.getUserInfo;
  const userScope = currentUserScope(userInfo);
  const recruitCompanyId = resolveRecruitCompanyId(
    store,
    options.recruitCompanyId,
    userInfo
  );
  if (!recruitCompanyId) {
    throw new Error("缺少招聘企业 ID，无法创建 AI 寻聘客户端会话");
  }
  const scopeKey = sessionScopeKey(userScope, recruitCompanyId);

  const existing = store.state.AiRecruitClient;
  if (options.replacesSession && (options.replacesSession !== currentSessionKey(store) ||
      existing.recruitUserId !== userScope || existing.recruitCompanyId !== recruitCompanyId)) return null;
  if (existing.recruitAuthFailure?.code && options.authorizationRecovered !== true) {
    throw new AiRecruitApiError(
      "RECRUIT_AUTH_EXPIRED",
      "招聘授权已失效，请重新登录后再启动客户端任务"
    );
  }
  if (
    !options.force && !options.replacesSession &&
    existing.clientSessionId &&
    existing.sessionEpoch > 0 &&
    existing.recruitCompanyId === recruitCompanyId &&
    existing.recruitUserId === userScope &&
    !["CLOSED", "ERROR"].includes(String(existing.state || "").toUpperCase()) &&
    !existing.recruitAuthFailure?.code
  ) {
    ensureChannelStateVersion(store);
    const check = scheduleHeartbeat();
    if (options.verifyOnWake) await check;
    installPageHideHeartbeat();
    installAppLifecycleHandler();
    return getAiRecruitClientSessionContext(store);
  }

  if (!options.replacesSession && existing.clientSessionId && existing.sessionEpoch > 0) {
    await closeAiRecruitClientSession("SESSION_CONTEXT_CHANGED", {
      skipClearTimer: true
    });
    store.commit("clearAiRecruitClientSession", {
      keepAuthFailure: options.authorizationRecovered === true
    });
  }

  if (openInflight) {
    if (openInflightScopeKey === scopeKey) return openInflight;
    await openInflight.catch(() => null);
    const completedExisting = store.state.AiRecruitClient;
    if (completedExisting.clientSessionId && completedExisting.sessionEpoch > 0) {
      await closeAiRecruitClientSession("SESSION_CONTEXT_CHANGED", {
        skipClearTimer: true
      });
      store.commit("clearAiRecruitClientSession", {
        keepAuthFailure: options.authorizationRecovered === true
      });
    }
  }

  const replacesSession = options.replacesSession || "";
  const generation = closeGeneration;
  const openRequestId = ensureOpenRequest(scopeKey, options.force === true, replacesSession);
  const clientInstanceId = options.clientInstanceId || getClientInstanceId(recruitCompanyId);
  const payload = {
    openRequestId,
    recruitCompanyId,
    deviceId: getDeviceId(),
    appVersion: getAppVersion(),
    platform: getPlatformName()
  };
  if (clientInstanceId) payload.clientInstanceId = clientInstanceId;

  openInflightScopeKey = scopeKey;
  async function requestActiveSession() {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await openAiRecruitClientSession(payload);
      const data = assertAiRecruitApiSuccess(response, {
        fallbackCode: "CLIENT_SESSION_OPEN_FAILED",
        fallbackMessage: "创建 AI 寻聘客户端会话失败"
      });
      if (!["CLOSED", "ERROR"].includes(data.state)) return data;
      if (generation !== closeGeneration) return null;
      payload.openRequestId = ensureOpenRequest(scopeKey, true, replacesSession);
    }
    throw new AiRecruitApiError("CLIENT_SESSION_CLOSED", "新建客户端会话已失效");
  }

  openInflight = requestActiveSession()
    .then((data) => {
      if (!data || generation !== closeGeneration ||
          (replacesSession && currentSessionKey(store) !== replacesSession) ||
          (store.state.AiRecruitClient.recruitAuthFailure?.code && !options.authorizationRecovered)) return null;
      if (!data.clientInstanceId || !data.clientSessionId || Number(data.sessionEpoch) <= 0) {
        throw new AiRecruitApiError(
          "CLIENT_SESSION_OPEN_FAILED",
          "创建 AI 寻聘客户端会话失败：响应缺少会话标识"
        );
      }
      const channelStateVersion = nextAiRecruitChannelStateVersion(0);
      if (replacesSession) store.commit("clearAiRecruitClientSession");
      saveClientInstanceId(recruitCompanyId, data.clientInstanceId);
      store.commit("setLastRecruitCompanyId", recruitCompanyId);
      store.commit("setAiRecruitClientSession", {
        recruitCompanyId,
        recruitUserId: userScope,
        clientInstanceId: data.clientInstanceId,
        clientSessionId: data.clientSessionId,
        sessionEpoch: data.sessionEpoch,
        channelStateVersion,
        state: data.state || "SSO_AUTHENTICATED",
        connectionState: "CONNECTING",
        lastError: null,
        recruitAuthFailure: null
      });
      heartbeatFailureCount = 0;
      scheduleHeartbeat(!replacesSession);
      installPageHideHeartbeat();
      installAppLifecycleHandler();
      return getAiRecruitClientSessionContext(store);
    })
    .catch((error) => {
      if (generation !== closeGeneration || (replacesSession && replacesSession !== currentSessionKey(store))) return null;
      const normalized = normalizeAiRecruitApiError(
        error,
        "CLIENT_SESSION_OPEN_FAILED",
        "创建 AI 寻聘客户端会话失败"
      );
      store.commit("patchAiRecruitClientSession", {
        connectionState: "OFFLINE",
        lastError: serializeAiRecruitApiError(normalized)
      });
      throw normalized;
    })
    .finally(() => {
      openInflight = null;
      openInflightScopeKey = "";
    });
  return openInflight;
}

/** 主动结束当前客户端会话。正常退出时服务端会终止任务并发送通知。 */
export async function closeAiRecruitClientSession(reason = "CLIENT_CLOSED", options = {}) {
  sleepSession = null;
  clearTimeout(powerRetry);
  recoverPower = null;
  finishPowerRecovery(powerGeneration());
  closeGeneration += 1;
  taskPower?.stop();
  taskPower = null;
  if (!options.skipClearTimer && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  const store = storeRef;
  const client = store?.state?.AiRecruitClient;
  if (!client?.clientSessionId || !client?.sessionEpoch) return null;
  if (options.keepalive) return sendClosedHeartbeatKeepalive();
  if (["CLOSED", "ERROR"].includes(String(client.state || ""))) return null;
  try {
    return await sendHeartbeat("CLOSED");
  } catch (error) {
    const normalized = normalizeAiRecruitApiError(error, reason, "客户端会话关闭失败");
    store.commit("patchAiRecruitClientSession", {
      connectionState: "OFFLINE",
      lastError: serializeAiRecruitApiError(normalized)
    });
    return null;
  }
}

export default {
  ensureAiRecruitClientSession,
  getAiRecruitClientSessionContext,
  closeAiRecruitClientSession,
  handleRecruitAuthFailureEvent
};
