// runningTaskId 控制界面显示，用户停止会立即清空它。执行权需保留到异步清理结束。
export function createSearchExecutionGate() {
  let running = false;
  let stopping = 0;
  let pending = false;

  function resume(wake) {
    if (running || stopping || !pending) return;
    pending = false;
    wake();
  }

  return {
    async run(execute, wake) {
      if (running || stopping) {
        pending = true;
        return;
      }
      running = true;
      try {
        return await execute();
      } finally {
        running = false;
        resume(wake);
      }
    },
    async stop(cleanup, wake) {
      stopping++;
      try {
        return await cleanup();
      } finally {
        stopping--;
        resume(wake);
      }
    }
  };
}

export async function executeSearchWhenFree(
  execute, cancelled,
  wait = () => new Promise(resolve => setTimeout(resolve, 500)),
  retries = 2400
) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (cancelled()) return { status: "FAILED", message: "任务已停止" };
    const result = await execute();
    if (result?.status !== "SKIPPED") return result;
    if (attempt < retries) await wait();
  }
  return { status: "FAILED", message: "等待搜索执行权超时" };
}

// 权益耗尽、额度用尽有独立的终止协议，普通成功必须由推荐执行器确认。
export function canFinishRecommendation(payload, phase) {
  return payload.status !== "COMPLETED" || phase === "DONE" ||
    payload.errorCode === "RIGHTS_EXHAUSTED" || payload.errorCode === "AI_COMMUNICATION_LIMIT_REACHED";
}
