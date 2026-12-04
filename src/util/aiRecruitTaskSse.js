export const AI_RECRUIT_TASK_SSE_READY_STATES = Object.freeze([
  "READY",
  "BUSY",
  "DRAINING"
]);

const TASK_LEASE_COMMANDS = new Set([
  "TASK_CONTEXT",
  "CHANNEL_CONTEXT",
  "STEP_COMMAND"
]);

const TASK_TERMINAL_COMMANDS = new Set(["TASK_DONE", "TASK_FAILED"]);

const SEARCH_TASK_WAKE_COMMANDS = new Set([
  "TASK_CONTEXT",
  "CHANNEL_CONTEXT",
  "STEP_COMMAND"
]);

const DAY_PLAN_WAKE_COMMANDS = new Set([
  "DAY_PLAN_SNAPSHOT",
  "DAY_PLAN_CHANGED"
]);

function text(value) {
  return value == null ? "" : String(value).trim();
}

/** 只有客户端会话已建立并进入可执行态时，才允许追加任务 SSE 路由参数。 */
export function getAiRecruitTaskSseContext(client = {}) {
  const clientSessionId = text(client.clientSessionId);
  const sessionEpoch = Number(client.sessionEpoch) || 0;
  const state = text(client.state).toUpperCase();
  if (
    !clientSessionId ||
    sessionEpoch <= 0 ||
    !AI_RECRUIT_TASK_SSE_READY_STATES.includes(state)
  ) {
    return null;
  }
  return { clientSessionId, sessionEpoch };
}

/** 从 AI_TASK 事件中提取任务租约状态变更，供搜索任务执行守卫使用。 */
export function resolveAiRecruitTaskLeaseEvent(event = {}) {
  const commandType = text(event.commandType).toUpperCase();
  const context = event.context || {};
  const taskId = text(context.taskId || event.taskId);
  if (!taskId) return null;

  if (TASK_TERMINAL_COMMANDS.has(commandType)) {
    return { action: "CLEAR", taskId };
  }
  if (!TASK_LEASE_COMMANDS.has(commandType)) return null;

  const taskLeaseEpoch = Number(
    context.taskLeaseEpoch ??
      context.task_lease_epoch ??
      context.leaseEpoch ??
      event.taskLeaseEpoch ??
      event.task_lease_epoch
  ) || 0;
  if (taskLeaseEpoch <= 0) return null;

  return {
    action: "SET",
    taskId,
    taskLeaseEpoch,
    taskLeaseState: text(
      context.taskLeaseState ||
        context.task_lease_state ||
        event.taskLeaseState ||
        "ACTIVE"
    ).toUpperCase(),
    leaseExpiresAt:
      context.leaseExpiresAt ||
      context.taskLeaseExpiresAt ||
      event.leaseExpiresAt ||
      null
  };
}

/** 回复任务只消费任务级上下文，由桌面执行器自行完成剩余会话扫描。 */
export function isReplyTaskContextEvent(event = {}) {
  return (
    text(event.commandType).toUpperCase() === "TASK_CONTEXT" &&
    text(event.context?.taskKind).toUpperCase() === "REPLY"
  );
}

function matchesCurrentClientSession(context = {}, client = {}) {
  const eventClientSessionId = text(
    context.clientSessionId || context.client_session_id
  );
  const eventSessionEpoch = Number(
    context.sessionEpoch || context.session_epoch
  ) || 0;
  const currentClientSessionId = text(client.clientSessionId);
  const currentSessionEpoch = Number(client.sessionEpoch) || 0;
  return Boolean(
    eventClientSessionId &&
      eventSessionEpoch > 0 &&
      eventClientSessionId === currentClientSessionId &&
      eventSessionEpoch === currentSessionEpoch
  );
}

/** 搜索任务 SSE 只作为唤醒信号，任务内容仍由 /current 拉取。 */
export function shouldWakeSearchTasksForTaskEvent(event = {}, client = {}) {
  const commandType = text(event.commandType).toUpperCase();
  const context = event.context || {};
  const taskId = text(context.taskId || event.taskId);
  const taskKind = text(context.taskKind).toUpperCase();
  const taskLeaseEpoch = Number(
    context.taskLeaseEpoch || context.task_lease_epoch
  ) || 0;
  return Boolean(
    SEARCH_TASK_WAKE_COMMANDS.has(commandType) &&
      taskKind === "SEARCH" &&
      taskId &&
      taskLeaseEpoch > 0 &&
      matchesCurrentClientSession(context, client)
  );
}

/** 日计划快照可恢复 SSE 重连时已有的当前搜索任务。 */
export function shouldWakeSearchTasksForDayPlanEvent(event = {}, client = {}) {
  const commandType = text(event.commandType).toUpperCase();
  const currentSearchTaskId = text(event.currentSearchTaskId);
  const currentClientSessionId = text(client.clientSessionId);
  const ownerClientSessionId = text(event.ownerClientSessionId);
  return Boolean(
    DAY_PLAN_WAKE_COMMANDS.has(commandType) &&
      currentSearchTaskId &&
      currentClientSessionId &&
      (!ownerClientSessionId || ownerClientSessionId === currentClientSessionId)
  );
}

/** 本地任务运行中或已排队时，SSE 不再重复触发恢复。 */
export function canWakeSearchTaskQueue(searchTasksState = {}) {
  const runningTaskId = text(searchTasksState.runningTaskId);
  const queueLength = Array.isArray(searchTasksState.queue)
    ? searchTasksState.queue.length
    : 0;
  return !runningTaskId && queueLength === 0;
}

export default {
  canWakeSearchTaskQueue,
  getAiRecruitTaskSseContext,
  isReplyTaskContextEvent,
  resolveAiRecruitTaskLeaseEvent,
  shouldWakeSearchTasksForDayPlanEvent,
  shouldWakeSearchTasksForTaskEvent
};
