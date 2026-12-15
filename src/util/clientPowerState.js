// 每次休眠使旧的异步任务和恢复回调失效。锁屏不参与状态切换。
let generation = 0;
let state = "awake";
let recoverySession = "";
let notifyRecovery = null;
let recoveryReady = null;
export function expectPowerHeartbeat(sessionId) {
  recoverySession = sessionId;
}
export function pendingPowerHeartbeat(sessionId) {
  return state === "recovering" && sessionId && sessionId === recoverySession ? recoveryReady : null;
}
export const powerGeneration = () => generation;
export const powerBlocksTasks = () => state !== "awake";
export function suspendTasks() {
  if (state === "sleeping") return false;
  notifyRecovery?.(false);
  recoverySession = "";
  state = "sleeping";
  generation++;
  return true;
}
export function beginPowerRecovery() {
  if (state !== "sleeping") return false;
  state = "recovering";
  recoveryReady = new Promise(resolve => { notifyRecovery = resolve; });
  return true;
}
export function finishPowerRecovery(expected) {
  if (generation !== expected || state !== "recovering") return;
  state = "awake";
  notifyRecovery?.(true);
  recoverySession = "";
  recoveryReady = null;
  notifyRecovery = null;
}
