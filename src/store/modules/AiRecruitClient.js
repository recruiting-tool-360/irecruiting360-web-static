import { pendingPowerHeartbeat, powerBlocksTasks, powerGeneration } from "../../util/clientPowerState.js";
import { runtimeEvent } from "../../util/runtimeLog.js";
import {
  mergeReplyCandidate,
  normalizeReplyCandidate,
  patchReplyCandidateAction,
  replyCandidateKey,
} from "src/util/aiRecruitRuntimeState";
import { applyAiRecruitDayPlanEvent } from "src/util/aiRecruitDayPlanState";
import {
  canWakeSearchTaskQueue,
  isReplyTaskContextEvent,
  resolveAiRecruitTaskLeaseEvent,
  shouldWakeSearchTasksForDayPlanEvent,
  shouldWakeSearchTasksForTaskEvent,
} from "src/util/aiRecruitTaskSse";
import { maskLogIdentifier, summarizeErrorForLog } from "src/util/logRedaction";

const SEARCH_TASK_WAKEUP_DEDUPE_MS = 5000;
let searchTaskWakeupInFlight = null;
let lastSearchTaskWakeup = { key: "", at: 0 };

function searchTaskWakeupTaskId(source, event = {}) {
  if (source === "DAY_PLAN") {
    return String(event.currentSearchTaskId || "").trim();
  }
  return String(event.context?.taskId || event.taskId || "").trim();
}

function requestSearchTaskWakeup({ dispatch, rootState }, event, source) {
  if (powerBlocksTasks()) return Promise.resolve({ woken: false, reason: "SYSTEM_SUSPEND" });
  const searchTaskState = rootState?.SearchTasks || {};
  if (!canWakeSearchTaskQueue(searchTaskState)) {
    return Promise.resolve({ woken: false, reason: "LOCAL_TASK_ACTIVE" });
  }

  const taskId = searchTaskWakeupTaskId(source, event);
  const clientSessionId = String(
    rootState?.AiRecruitClient?.clientSessionId || ""
  );
  const key = `${clientSessionId}:${taskId || "unknown"}`;
  if (searchTaskWakeupInFlight?.key === key) {
    return searchTaskWakeupInFlight.promise;
  }
  if (searchTaskWakeupInFlight?.promise) {
    return searchTaskWakeupInFlight.promise.then(() =>
      requestSearchTaskWakeup({ dispatch, rootState }, event, source)
    );
  }

  const now = Date.now();
  if (
    lastSearchTaskWakeup.key === key &&
    now - lastSearchTaskWakeup.at < SEARCH_TASK_WAKEUP_DEDUPE_MS
  ) {
    return Promise.resolve({ woken: false, reason: "DUPLICATE_EVENT" });
  }
  console.log(
    `[任务流程] [SearchTasks] SSE 唤醒 /current reason=${source} taskId=${
      maskLogIdentifier(taskId) || "-"
    }`
  );

  const wakePromise = Promise.resolve(
    dispatch("SearchTasks/resumeFromCurrent", null, { root: true })
  )
    .then(() => {
      lastSearchTaskWakeup = { key, at: Date.now() };
      return { woken: true, reason: source, taskId };
    })
    .catch((error) => {
      console.warn(
        `[任务流程] [SearchTasks] SSE 唤醒失败 reason=${source}:`,
        summarizeErrorForLog(error)
      );
      return { woken: false, reason: "WAKE_FAILED", error };
    });
  searchTaskWakeupInFlight = { key, promise: wakePromise };
  return wakePromise.finally(() => {
    if (searchTaskWakeupInFlight?.promise === wakePromise) {
      searchTaskWakeupInFlight = null;
    }
  });
}

/**
 * AI 寻聘客户端运行态。
 *
 * clientSessionId/sessionEpoch 只属于当前 SPA 进程，不持久化，也不会替代现有
 * satoken。页面重启后会通过 session/open 生成新的 clientSessionId。
 */
export default {
  namespaced: false,

  state: () => ({
    recruitCompanyId: "",
    recruitUserId: "",
    clientInstanceId: "",
    clientSessionId: "",
    sessionEpoch: 0,
    state: "",
    channelCode: "BOSS",
    channelAccountId: "",
    channelLoginState: "UNKNOWN",
    channelStateVersion: 0,
    jobSnapshotVersion: 0,
    connectionState: "OFFLINE",
    serverTime: "",
    lastHeartbeatAt: 0,
    lastError: null,
    recruitAuthFailure: null,
    dayPlan: null,
    lastDayPlanEvent: null,
    lastTaskEvent: null,
    currentTaskId: "",
    currentTaskLeaseEpoch: 0,
    taskLeaseState: "NONE",
    taskLeaseExpiresAt: null,
    replyTaskState: "IDLE",
    lastReplyTaskError: null,
    replyRun: {
      state: "IDLE",
      phase: "",
      taskId: "",
      taskChannelId: "",
      jobName: "",
      fixedMessage: "",
      scannedCount: 0,
      classifiedCount: 0,
      followUpCount: 0,
      newUnreadCount: 0,
      closedCount: 0,
      executionCandidateCount: 0,
      currentCandidateIndex: 0,
      currentCandidateTotal: 0,
      candidateLimit: 0,
      processedCount: 0,
      currentCandidateKey: "",
      currentActionType: "",
      startedAt: "",
      finishedAt: "",
      error: null,
    },
    replyCandidates: {},
    replyCandidateOrder: [],
  }),

  mutations: {
    setAiRecruitClientSession(state, payload = {}) {
      state.recruitCompanyId = String(
        payload.recruitCompanyId || state.recruitCompanyId || ""
      );
      state.recruitUserId = String(
        payload.recruitUserId || state.recruitUserId || ""
      );
      state.clientInstanceId = String(
        payload.clientInstanceId || state.clientInstanceId || ""
      );
      state.clientSessionId = String(
        payload.clientSessionId || state.clientSessionId || ""
      );
      state.sessionEpoch =
        Number(payload.sessionEpoch) || state.sessionEpoch || 0;
      state.state = String(payload.state || state.state || "");
      state.connectionState =
        payload.connectionState || state.connectionState || "OFFLINE";
      if (payload.channelStateVersion != null) {
        state.channelStateVersion = Number(payload.channelStateVersion) || 0;
      }
      state.lastError = payload.lastError || null;
      state.recruitAuthFailure = null;
    },

    patchAiRecruitClientSession(state, payload = {}) {
      const allowed = [
        "recruitCompanyId",
        "recruitUserId",
        "clientInstanceId",
        "clientSessionId",
        "sessionEpoch",
        "state",
        "channelCode",
        "channelAccountId",
        "channelLoginState",
        "channelStateVersion",
        "jobSnapshotVersion",
        "connectionState",
        "serverTime",
        "lastHeartbeatAt",
        "lastError",
        "recruitAuthFailure",
        "currentTaskId",
        "currentTaskLeaseEpoch",
        "taskLeaseState",
        "taskLeaseExpiresAt",
      ];
      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(payload, key))
          state[key] = payload[key];
      }
    },

    setAiRecruitAuthFailure(state, payload = {}) {
      state.recruitAuthFailure = payload || null;
    },

    clearAiRecruitAuthFailure(state) {
      state.recruitAuthFailure = null;
    },

    clearLocalReplyAppointment(state) {
      if (state.dayPlan) state.dayPlan = { ...state.dayPlan, nextReplyAt: null };
    },

    setAiRecruitDayPlanEvent(state, payload = {}) {
      if (powerBlocksTasks() && !pendingPowerHeartbeat(payload.ownerClientSessionId)) return;
      state.lastDayPlanEvent = payload;
      const result = applyAiRecruitDayPlanEvent(state.dayPlan, payload);
      if (result.applied) state.dayPlan = result.plan;
    },

    applyAiRecruitReplyTaskTrigger(state, payload = {}) {
      const planId = String(payload.dayPlanId || "");
      const incomingVersion = Number(payload.planVersion) || 0;
      if (!planId || incomingVersion <= 0) return;
      if (state.dayPlan && String(state.dayPlan.dayPlanId) !== planId) return;
      const currentVersion = Number(state.dayPlan?.planVersion) || 0;
      if (currentVersion > incomingVersion) return;
      state.dayPlan = {
        ...(state.dayPlan || {}),
        dayPlanId: planId,
        planVersion: incomingVersion,
        status: String(payload.status || "REPLY_WAITING"),
        currentReplyTaskId:
          payload.replyTaskId == null ? "" : String(payload.replyTaskId),
        nextReplyAt: payload.nextExecutableTime || null,
      };
    },

    setAiRecruitTaskEvent(state, payload = {}) {
      state.lastTaskEvent = payload;
    },

    setAiRecruitTaskLease(state, payload = {}) {
      state.currentTaskId = String(payload.taskId || "");
      state.currentTaskLeaseEpoch = Number(payload.taskLeaseEpoch) || 0;
      state.taskLeaseState = String(payload.taskLeaseState || "ACTIVE");
      state.taskLeaseExpiresAt = payload.leaseExpiresAt || null;
    },

    clearAiRecruitTaskLease(state, taskId = null) {
      if (taskId && String(state.currentTaskId) !== String(taskId)) return;
      state.currentTaskId = "";
      state.currentTaskLeaseEpoch = 0;
      state.taskLeaseState = "NONE";
      state.taskLeaseExpiresAt = null;
    },

    setAiRecruitReplyTaskState(state, payload = {}) {
      if (payload.state) state.replyTaskState = String(payload.state);
      state.lastReplyTaskError = payload.error || null;
    },

    beginAiRecruitReplyRun(state, payload = {}) {
      state.replyRun = {
        state: "RUNNING",
        phase: "SCANNING",
        taskId: String(payload.taskId || ""),
        taskChannelId: String(payload.taskChannelId || ""),
        jobName: String(payload.jobName || ""),
        fixedMessage: String(payload.fixedMessage || ""),
        scannedCount: 0,
        classifiedCount: 0,
        followUpCount: 0,
        newUnreadCount: 0,
        closedCount: 0,
        executionCandidateCount: 0,
        currentCandidateIndex: 0,
        currentCandidateTotal: 0,
        candidateLimit: 0,
        processedCount: 0,
        currentCandidateKey: "",
        currentActionType: "",
        startedAt: payload.startedAt || new Date().toISOString(),
        finishedAt: "",
        error: null,
      };
      state.replyCandidates = {};
      state.replyCandidateOrder = [];
    },

    patchAiRecruitReplyRun(state, payload = {}) {
      state.replyRun = {
        ...state.replyRun,
        ...payload,
      };
    },

    finishAiRecruitReplyRun(state, payload = {}) {
      state.replyRun = {
        ...state.replyRun,
        state: String(payload.state || "IDLE"),
        phase: String(payload.phase || "FINISHED"),
        currentCandidateKey: "",
        currentActionType: "",
        finishedAt: payload.finishedAt || new Date().toISOString(),
        error: payload.error || null,
      };
    },

    upsertAiRecruitReplyCandidate(state, payload = {}) {
      const context = payload.context || {};
      const key = replyCandidateKey({
        conversationId: payload.conversationId || context.conversationId,
        candidateRef: payload.candidateRef || context.candidateRef,
      });
      if (!key) return;
      const existing = state.replyCandidates[key] || null;
      const merged = mergeReplyCandidate(existing, payload, context);
      merged.key = key;
      state.replyCandidates = {
        ...state.replyCandidates,
        [key]: merged,
      };
      if (!state.replyCandidateOrder.includes(key)) {
        state.replyCandidateOrder = [...state.replyCandidateOrder, key];
      }
    },

    patchAiRecruitReplyCandidate(state, payload = {}) {
      const key = replyCandidateKey(payload);
      if (!key || !state.replyCandidates[key]) return;
      const current = state.replyCandidates[key];
      const next = normalizeReplyCandidate(
        {
          ...current,
          ...payload,
          attachment: {
            ...(current.attachment || {}),
            ...(payload.attachment || {}),
          },
          actions: current.actions,
        },
        payload.context || {}
      );
      if (payload.actionType) {
        state.replyCandidates = {
          ...state.replyCandidates,
          [key]: patchReplyCandidateAction(
            next,
            payload.actionType,
            payload.actionPatch || {}
          ),
        };
        return;
      }
      state.replyCandidates = {
        ...state.replyCandidates,
        [key]: next,
      };
    },

    clearAiRecruitReplyCandidates(state) {
      state.replyRun = {
        state: "IDLE",
        phase: "",
        taskId: "",
        taskChannelId: "",
        jobName: "",
        fixedMessage: "",
        scannedCount: 0,
        classifiedCount: 0,
        followUpCount: 0,
        newUnreadCount: 0,
        closedCount: 0,
        executionCandidateCount: 0,
        currentCandidateIndex: 0,
        currentCandidateTotal: 0,
        candidateLimit: 0,
        processedCount: 0,
        currentCandidateKey: "",
        currentActionType: "",
        startedAt: "",
        finishedAt: "",
        error: null,
      };
      state.replyCandidates = {};
      state.replyCandidateOrder = [];
    },

    clearAiRecruitClientSession(state, payload = {}) {
      state.recruitCompanyId = "";
      state.recruitUserId = "";
      state.clientInstanceId = "";
      state.clientSessionId = "";
      state.sessionEpoch = 0;
      state.state = "";
      state.channelAccountId = "";
      state.channelLoginState = "UNKNOWN";
      state.channelStateVersion = 0;
      state.jobSnapshotVersion = 0;
      state.connectionState = "OFFLINE";
      state.serverTime = "";
      state.lastHeartbeatAt = 0;
      if (payload?.keepAuthFailure !== true) state.recruitAuthFailure = null;
      state.dayPlan = null;
      state.lastDayPlanEvent = null;
      state.lastTaskEvent = null;
      state.currentTaskId = "";
      state.currentTaskLeaseEpoch = 0;
      state.taskLeaseState = "NONE";
      state.taskLeaseExpiresAt = null;
      state.replyTaskState = "IDLE";
      state.lastReplyTaskError = null;
      state.replyRun = {
        state: "IDLE",
        phase: "",
        taskId: "",
        taskChannelId: "",
        jobName: "",
        fixedMessage: "",
        scannedCount: 0,
        processedCount: 0,
        currentCandidateKey: "",
        currentActionType: "",
        startedAt: "",
        finishedAt: "",
        error: null,
      };
      state.replyCandidates = {};
      state.replyCandidateOrder = [];
    },
  },

  getters: {
    getAiRecruitClientSession(state) {
      return state;
    },
    getAiRecruitClientSessionContext(state) {
      return {
        clientSessionId: state.clientSessionId,
        sessionEpoch: state.sessionEpoch,
      };
    },
    hasAiRecruitClientSession(state) {
      return Boolean(state.clientSessionId && state.sessionEpoch > 0);
    },
    hasAiRecruitAuthFailure(state) {
      return Boolean(state.recruitAuthFailure?.code);
    },
    getAiRecruitReplyCandidates(state) {
      return state.replyCandidateOrder
        .map((key) => state.replyCandidates[key])
        .filter(Boolean);
    },
  },

  actions: {
    handleAiRecruitTaskEvent(
      { state, commit, getters, dispatch, rootState },
      payload = {}
    ) {
      if (state.recruitAuthFailure?.code) {
        return Promise.resolve({
          handled: false,
          reason: "RECRUIT_AUTH_EXPIRED",
        });
      }
      if (powerBlocksTasks()) {
        const owner = payload.context?.clientSessionId;
        const pending = pendingPowerHeartbeat(owner);
        if (pending) return pending.then(ready => ready && owner === state.clientSessionId
          ? dispatch("handleAiRecruitTaskEvent", payload) : { handled: false, reason: "SYSTEM_SUSPEND" });
        return Promise.resolve({ handled: false, reason: "SYSTEM_SUSPEND" });
      }
      const generation = powerGeneration();
      const leaseEvent = resolveAiRecruitTaskLeaseEvent(payload);
      if (leaseEvent) runtimeEvent("session", "task.lease", leaseEvent.action, { ...leaseEvent, status: leaseEvent.taskLeaseState });
      if (leaseEvent?.action === "CLEAR") {
        commit("clearAiRecruitTaskLease", leaseEvent.taskId);
      } else if (leaseEvent?.action === "SET") {
        commit("setAiRecruitTaskLease", leaseEvent);
      }
      if (isReplyTaskContextEvent(payload)) {
        const storeFacade = {
          state: { AiRecruitClient: state },
          getters: getters || {},
          commit: (type, data) => commit(type, data, { root: true }),
        };
        return import("src/util/automation/aiRecruitReplyTaskRunner")
          .then((module) => generation !== powerGeneration() ? { handled: false, reason: "SYSTEM_SUSPEND" } :
            (module.default || module).handleAiRecruitTaskEvent(
              storeFacade,
              payload
            )
          )
          .catch((error) => {
            commit("setAiRecruitReplyTaskState", {
              state: "FAILED",
              error: {
                code: error?.code || "REPLY_TASK_DISPATCH_FAILED",
                message: String(error?.message || error),
              },
            });
            console.error(
              "[AI寻聘回复任务] 事件分发失败:",
              summarizeErrorForLog(error)
            );
            return { handled: false, error };
          });
      }
      if (shouldWakeSearchTasksForTaskEvent(payload, state)) {
        return requestSearchTaskWakeup(
          { dispatch, rootState },
          payload,
          payload.commandType
        );
      }
      return Promise.resolve({ handled: false });
    },

    handleAiRecruitDayPlanEvent(
      { state, commit, dispatch, rootState },
      payload = {}
    ) {
      if (state.recruitAuthFailure?.code) {
        return Promise.resolve({
          handled: false,
          reason: "RECRUIT_AUTH_EXPIRED",
        });
      }
      runtimeEvent("search", "day.plan", "RECEIVED", { taskId: searchTaskWakeupTaskId("DAY_PLAN", payload), triggerSource: "SYSTEM" });
      commit("setAiRecruitDayPlanEvent", payload);
      if (!shouldWakeSearchTasksForDayPlanEvent(payload, state)) {
        return Promise.resolve({ woken: false, reason: "NO_CURRENT_TASK" });
      }
      return requestSearchTaskWakeup(
        { dispatch, rootState },
        payload,
        "DAY_PLAN"
      );
    },
  },
};
