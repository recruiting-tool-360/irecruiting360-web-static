const groups = new Set(["search", "reply", "collection", "session", "boss", "client"]);
const ids = new Set(["taskId", "taskChannelId", "collectionId"]);
const numbers = new Set("taskLeaseEpoch candidateIndex candidateCount sliceCount durationMs jobCount resultCount batchNo coveredHeight scrollHeight clientHeight lastScrollTop line column httpStatus exitCode clickId netError".split(" "));
const codes = new Set("status actionType triggerSource errorCode reason state errorType".split(" "));
const flags = new Set(["targetFound", "targetVisible", "targetDisabled"]);
export const domTags = new Set("A BUTTON INPUT TEXTAREA SELECT OPTION LABEL DIV SPAN SVG PATH I IMG LI IFRAME CANVAS BODY UNKNOWN OTHER".split(" "));
const enums = new Map([
  ["actualTag", domTags], ["pointTag", domTags],
  ["clickStage", new Set(["HOVER", "LOCATE", "PRESS", "RELEASE"])],
  ["pointHit", new Set(["TARGET", "DESCENDANT", "ANCESTOR", "HOST", "NONE", "OTHER"])],
  ["domChange", new Set(["CHANGED", "UNCHANGED", "UNKNOWN"])],
]);

function id(value) {
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return undefined;
  return /^\d{1,20}$/.test(String(value)) ? String(value) : undefined;
}

const warned = new Set();
function warnName(kind, key) {
  const name = typeof key === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(key) ? key : "[非标准名称]";
  const warning = `[runtimeLog] 未注册的${kind}: ${name}`;
  if (warned.size < 256 && !warned.has(warning)) {
    warned.add(warning);
    console.warn(warning);
  }
}

export function sanitizeEvent(input, dev = false) {
  const { group, step, phase } = input;
  if (!groups.has(group)) {
    if (dev) warnName("分组", group);
    return null;
  }
  if (typeof step !== "string" || !/^[a-zA-Z][\w.:-]{0,63}$/.test(step) ||
      typeof phase !== "string" || !/^[A-Z_]{1,32}$/.test(phase)) return null;
  const row = { group, step, phase };
  const dom = step === "dom.click" || step === "dom.wait";
  for (const [key, value] of Object.entries(input)) {
    if (key === "group" || key === "step" || key === "phase") continue;
    if (ids.has(key)) {
      const normalized = id(value);
      if (normalized !== undefined) row[key] = normalized;
    } else if (numbers.has(key)) {
      if (Number.isSafeInteger(value)) row[key] = value;
    } else if (codes.has(key)) {
      if (typeof value === "string" && /^[A-Z][A-Z_0-9]{0,60}$/.test(value)) row[key] = value;
    } else if (dom && flags.has(key)) {
      if (typeof value === "boolean") row[key] = value;
    } else if (dom && enums.has(key)) {
      if (enums.get(key).has(value)) row[key] = value;
    } else if (dev) {
      warnName("字段", key);
    }
  }
  return row;
}

export function createTaskContext() {
  let active = Object.freeze({});
  return {
    capture(taskId, taskChannelId) {
      const requestedChannel = id(taskChannelId);
      if (taskId == null && requestedChannel && requestedChannel !== active.taskChannelId) {
        return Object.freeze({ taskChannelId: requestedChannel });
      }
      const task = id(taskId ?? active.taskId);
      if (!task) return Object.freeze({});
      const channel = requestedChannel || (task === active.taskId ? active.taskChannelId : undefined);
      return Object.freeze(channel ? { taskId: task, taskChannelId: channel } : { taskId: task });
    },
    update(row) {
      if (!row.taskId) return;
      const begin = (row.step === "execution" && row.phase === "START") ||
        (row.step === "dispatch" && row.phase === "ACCEPT");
      if (begin || (row.step === "channel.execution" && row.phase === "START" && row.taskId === active.taskId)) {
        active = this.capture(row.taskId, row.taskChannelId);
      }
      if (row.taskId === active.taskId &&
          (!row.taskChannelId || !active.taskChannelId || row.taskChannelId === active.taskChannelId) &&
          (row.step === "execution" || row.step === "dispatch") && row.phase === "END") this.clear();
    },
    clear() { active = Object.freeze({}); },
  };
}
