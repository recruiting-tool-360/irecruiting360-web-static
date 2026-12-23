// 预算包含 IPC 排队。后台定时器可能延迟，返回时也检查绝对截止时间。
export function captureError(code) {
  return Object.assign(new Error(code), { code });
}

export async function withinDeadline(run, deadline, code) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw captureError(code);
  const signal = AbortSignal.timeout(Math.ceil(remaining));
  let abort;
  try {
    const timeout = new Promise((_, reject) => {
      abort = () => reject(captureError(code));
      signal.addEventListener("abort", abort, { once: true });
    });
    const result = await Promise.race([run(), timeout]);
    if (Date.now() > deadline) throw captureError(code);
    return result;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

let dragSequence = 0;
export async function runResumeDrag(automation, tabId, input, deadline, checkStopped, log) {
  const operationId = `${Date.now()}-${++dragSequence}`;
  const { x, startY, endY, steps } = input;
  const started = Date.now();
  const end = Math.min(deadline, started + 5000);
  const cancel = () => automation.cancelResumeDrag(tabId, operationId).catch(() => {});
  checkStopped();
  const watcher = setInterval(() => {
    try {
      checkStopped();
    } catch {
      clearInterval(watcher);
      void cancel();
    }
  }, 100);
  let result;
  try {
    result = await withinDeadline(() => automation.resumeDrag({
      tabId, operationId, x, startY, endY, steps, deadline: end
    }), end + 1100, "INPUT_UNCONFIRMED");
  } catch {
    void cancel();
    throw captureError("INPUT_UNCONFIRMED");
  } finally {
    clearInterval(watcher);
  }
  log({
    actionType: result.stage, durationMs: Date.now() - started,
    mainDurationMs: result.durationMs, inputEventCount: result.eventCount,
    inputSafe: result.safe, errorCode: result.code
  });
  checkStopped();
  if (!result.safe) throw captureError("INPUT_UNCONFIRMED");
  if (!result.ok) {
    if (result.code === "INPUT_CANCELLED") throw captureError("TASK_STOPPED");
    throw captureError(result.code || "CDP_FAILED");
  }
  return { inputMode: "scrollbar-drag", eventCount: result.eventCount };
}
