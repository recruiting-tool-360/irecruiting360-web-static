import { createTaskContext, sanitizeEvent } from "../../shared/runtimeLog.mjs";

const tasks = createTaskContext();
const errorContexts = new WeakMap();
export const captureRuntimeTask = (taskId, taskChannelId) => tasks.capture(taskId, taskChannelId);

// 只传递标识、计数和状态码。主进程再次校验，不接收原始响应或错误文本。
export function runtimeEvent(group, step, phase, data = {}) {
  const event = sanitizeEvent({ ...data, group, step, phase }, process.env.NODE_ENV === "development");
  if (!event) return;
  tasks.update(event);
  const log = globalThis.window?.__IKUAIZHAO_NATIVE__?.runtimeLog;
  if (!log) return;
  try {
    void Promise.resolve(log.record(event)).catch(() => {});
  } catch {
    // 窗口销毁或旧 preload 断开时，日志不能打断业务动作。
  }
}


// 仅提取异常种类、状态码和源码位置，不序列化 message、stack、请求或响应正文。
export function runtimeFailure(group, step, error, context = {}) {
  if (error && typeof error === "object") {
    if (context.taskId) errorContexts.set(error, { taskId: context.taskId, taskChannelId: context.taskChannelId });
    else context = { ...errorContexts.get(error), ...context };
  }
  const errorType = ["TypeError", "ReferenceError", "RangeError", "SyntaxError", "AbortError", "TimeoutError", "AxiosError"].includes(error?.name)
    ? error.name.toUpperCase() : "ERROR";
  const message = typeof error?.message === "string" ? error.message : "";
  let reason;
  if (/Cannot read propert(?:y|ies) of (?:null|undefined)/i.test(message)) reason = "MISSING_OBJECT";
  else if (/timeout|timed out|超时/i.test(message)) reason = "TIMEOUT";
  else if (/failed to fetch|network error/i.test(message)) reason = "NETWORK";
  else if (/is not a function/i.test(message)) reason = "NOT_CALLABLE";
  const location = typeof error?.stack === "string" && error.stack.split("\n").slice(1)
    .map((frame) => /:(\d{1,8}):(\d{1,8})\)?$/.exec(frame)).find(Boolean);
  runtimeEvent(group, step, "FAILED", {
    ...context, errorType, reason: context.reason || reason, errorCode: error?.code || context.errorCode,
    httpStatus: error?.response?.status,
    line: context.line || (location ? Number(location[1]) : undefined),
    column: context.column || (location ? Number(location[2]) : undefined)
  });
}
