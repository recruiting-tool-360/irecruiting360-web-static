// 以本地执行与当前租约的交集为准，排队、定时等待和其他客户端的任务不持有保护。
export function hasLocalTask({ AiRecruitClient: client, SearchTasks: search }) {
  if (!client?.clientSessionId || !client.sessionEpoch || client.recruitAuthFailure?.code ||
      ["CLOSED", "ERROR"].includes(client.state) || client.taskLeaseState !== "ACTIVE") return false;
  const id = String(client.currentTaskId || "");
  if (!id) return false;
  return (String(search?.runningTaskId) === id && !search?.userStoppedTaskIds?.[id]) ||
    (client.replyRun?.state === "RUNNING" && String(client.replyRun.taskId) === id);
}

export function watchTaskPower(store, lifecycle) {
  if (!lifecycle?.syncTaskActive) return null;
  const sync = active => {
    try {
      lifecycle.syncTaskActive(active);
    } catch {
      // 主页卸载或旧壳不可用时不干扰任务与心跳。
    }
  };
  const unwatch = store.watch(hasLocalTask, sync, { immediate: true });
  return {
    refresh() {
      if (hasLocalTask(store.state)) sync(true);
    },
    stop() {
      unwatch();
      sync(false);
    }
  };
}
