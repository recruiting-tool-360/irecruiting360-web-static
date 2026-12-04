const EXECUTION_GUARD_CODE = Object.freeze({
  TASK_LEASE_LOST: "TASK_LEASE_LOST",
  BOSS_CHANNEL_LOGGED_OUT: "BOSS_CHANNEL_LOGGED_OUT",
  CLIENT_SESSION_CLOSED: "CLIENT_SESSION_CLOSED",
  RECRUIT_AUTH_EXPIRED: "RECRUIT_AUTH_EXPIRED",
  OUTSIDE_EXECUTION_WINDOW: "OUTSIDE_EXECUTION_WINDOW",
  AI_COMMUNICATION_LIMIT_REACHED: "AI_COMMUNICATION_LIMIT_REACHED"
});

const LOGGED_OUT_STATES = new Set([
  "NOT_LOGGED_IN",
  "LOGGED_OUT",
  "LOGIN_EXPIRED",
  "EXPIRED",
  "OFFLINE"
]);

function text(value) {
  return value == null ? "" : String(value).trim();
}

function upper(value) {
  return text(value).toUpperCase();
}

function finiteNumber(value, fallback = null) {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function timestamp(value) {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : NaN;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : NaN;
  }
  return Date.parse(text(value));
}

function zonedParts(now, timeZone) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second)
  };
}

export function isAiRecruitExecutionWindowOpen(
  now = Date.now(),
  { timeZone = "Asia/Shanghai", startHour = 8, endHour = 24 } = {}
) {
  const parts = zonedParts(now, timeZone);
  if (!parts) return false;
  const startMinutes = Math.max(0, Number(startHour) || 0) * 60;
  const normalizedEndHour = Number(endHour);
  const endMinutes =
    normalizedEndHour === 24
      ? 24 * 60
      : Math.min(24 * 60, Math.max(0, normalizedEndHour * 60));
  const currentMinutes = parts.hour * 60 + parts.minute;
  if (endMinutes <= startMinutes) {
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
}

function leaseLost(task, client, now) {
  const taskId = text(task?.taskId || task?.task_id);
  const currentTaskId = text(client?.currentTaskId);
  const sameTask = !currentTaskId || !taskId || currentTaskId === taskId;
  if (!sameTask) return false;
  const sameKnownTask = Boolean(taskId && currentTaskId && currentTaskId === taskId);
  if (sameKnownTask && upper(client?.taskLeaseState) === "LOST") return true;

  const taskLeaseEpoch = finiteNumber(
    task?.taskLeaseEpoch ?? task?.task_lease_epoch ?? task?.leaseEpoch
  );
  const clientLeaseEpoch = finiteNumber(client?.currentTaskLeaseEpoch, 0);
  if (
    sameKnownTask &&
    taskLeaseEpoch !== null &&
    taskLeaseEpoch > 0 &&
    clientLeaseEpoch > 0 &&
    taskLeaseEpoch !== clientLeaseEpoch
  ) {
    return true;
  }

  const taskLeaseExpiresAt = timestamp(
    task?.leaseExpiresAt || task?.lease_expires_at
  );
  const clientLeaseExpiresAt = sameKnownTask
    ? timestamp(client?.taskLeaseExpiresAt)
    : NaN;
  const expiryCandidates = [taskLeaseExpiresAt, clientLeaseExpiresAt].filter(
    Number.isFinite
  );
  if (expiryCandidates.length === 0) return false;
  const expiresAt = Math.max(...expiryCandidates);
  const nowAt = timestamp(now);
  return Number.isFinite(nowAt) && expiresAt <= nowAt;
}

export function evaluateAiRecruitSearchExecution({
  task = {},
  client = {},
  channelLoginState,
  effectiveRemainingCount = null,
  filterMode = "",
  now = Date.now(),
  enforceExecutionWindow = true
} = {}) {
  const loginState = upper(
    channelLoginState || client?.channelLoginState || "UNKNOWN"
  );
  if (LOGGED_OUT_STATES.has(loginState)) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.BOSS_CHANNEL_LOGGED_OUT,
      message: "BOSS 账号已退出，当前职位任务停止"
    };
  }

  const clientState = upper(client?.state);
  if (client?.recruitAuthFailure?.code) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.RECRUIT_AUTH_EXPIRED,
      message: "招聘授权已失效，当前任务停止，请重新登录"
    };
  }
  if (["CLOSED", "ERROR"].includes(clientState)) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.CLIENT_SESSION_CLOSED,
      message: "客户端会话已关闭，当前职位任务停止"
    };
  }

  if (leaseLost(task, client, now)) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.TASK_LEASE_LOST,
      message: "任务租约已失效，当前职位任务停止"
    };
  }

  const taskKind = upper(task.taskKind || task.task_kind || "SEARCH");
  const normalizedFilterMode = upper(filterMode || task.filterMode || task.filter_mode);
  const filterOnlySearch =
    taskKind === "SEARCH" && normalizedFilterMode === "FILTER_ONLY";
  const communicationQuotaApplies =
    taskKind === "REPLY" ||
    (taskKind === "SEARCH" && normalizedFilterMode !== "FILTER_ONLY");
  const executionWindowOpen = isAiRecruitExecutionWindowOpen(now, {
    startHour: filterOnlySearch ? 0 : 8,
    endHour: 24
  });
  if (enforceExecutionWindow && !executionWindowOpen) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.OUTSIDE_EXECUTION_WINDOW,
      message: filterOnlySearch
        ? "当前不在 AI 寻聘执行时段，任务停止"
        : "当前不在 08:00-24:00 执行时段，任务停止"
    };
  }

  const remaining = finiteNumber(effectiveRemainingCount);
  if (communicationQuotaApplies && remaining !== null && remaining <= 0) {
    return {
      canContinue: false,
      code: EXECUTION_GUARD_CODE.AI_COMMUNICATION_LIMIT_REACHED,
      message: "当前职位的 AI 沟通上限已用尽，任务停止"
    };
  }

  return {
    canContinue: true,
    code: null,
    message: ""
  };
}

export { EXECUTION_GUARD_CODE };

export default {
  EXECUTION_GUARD_CODE,
  evaluateAiRecruitSearchExecution,
  isAiRecruitExecutionWindowOpen
};
