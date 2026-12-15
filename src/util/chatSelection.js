function normalizeId(value) {
  if (value == null) return "";
  return String(value).trim();
}

function taskTimestamp(task) {
  const numericCreatedAt = Number(task?.createdAt);
  if (Number.isFinite(numericCreatedAt) && numericCreatedAt > 0) {
    return numericCreatedAt;
  }
  const parsedCreatedAt = Date.parse(task?.createdAt || "");
  if (Number.isFinite(parsedCreatedAt) && parsedCreatedAt > 0) {
    return parsedCreatedAt;
  }
  const taskId = Number(task?.taskId);
  return Number.isFinite(taskId) ? taskId : 0;
}

export function findChatItemByJobId(chatList, jobId) {
  const expectedId = normalizeId(jobId);
  if (!expectedId || !Array.isArray(chatList)) return null;

  return (
    chatList.find((item) => {
      if (!item) return false;
      return [item.positionId, item.id].some(
        (candidateId) => normalizeId(candidateId) === expectedId
      );
    }) || null
  );
}

/**
 * 自动日计划任务可能把 headcountId 作为执行 chatId，真实界面会话仍是 UUID。
 * 该函数只负责把任务映射回左侧职位卡片，不修改任务自身的执行 chatId。
 */
export function resolveChatItemForTask(chatList, task) {
  if (!Array.isArray(chatList) || !task) return null;

  const taskChatId = normalizeId(task.chatId);
  const exactChatItem = chatList.find(
    (item) => item && normalizeId(item.id) === taskChatId
  );
  if (exactChatItem) return exactChatItem;

  const chatItem = findChatItemByJobId(chatList, taskChatId);
  if (chatItem) return chatItem;

  return findChatItemByJobId(chatList, task.positionId ?? task.headcountId);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Resolve the conversation identity used by the UI. Automatic tasks can load
 * before chatList is ready, so a UUID execution key is also a safe UI key.
 * Numeric headcount IDs remain execution-only until the list mapping exists.
 */
export function resolveTaskUiChatId(chatList, task) {
  if (!task) return "";
  const chatItem = resolveChatItemForTask(chatList, task);
  const mappedChatId = normalizeId(chatItem?.id);
  if (mappedChatId) return mappedChatId;

  const explicitUiChatId = normalizeId(task.uiChatId);
  if (explicitUiChatId) return explicitUiChatId;

  const executionChatId = normalizeId(task.chatId);
  return UUID_PATTERN.test(executionChatId) ? executionChatId : "";
}

export function matchesTaskChatIdentity(task, chatId = "", positionId = "") {
  if (!task) return false;
  const expectedChatId = normalizeId(chatId);
  const expectedPositionId = normalizeId(positionId);
  if (!expectedChatId && !expectedPositionId) return false;

  const taskChatIds = [task.chatId, task.uiChatId].map(normalizeId).filter(Boolean);
  if (expectedChatId && taskChatIds.includes(expectedChatId)) {
    return true;
  }

  const taskPositionIds = [task.positionId, task.headcountId]
    .map(normalizeId)
    .filter(Boolean);
  if (expectedPositionId && taskPositionIds.includes(expectedPositionId)) {
    return true;
  }

  // 有些调用方只有 headcountId 作为 chatId，仍需命中同一职位的任务。
  return !!expectedChatId && taskPositionIds.includes(expectedChatId);
}

export function findLatestTaskForChat(tasksById, chatId = "", positionId = "") {
  if (!tasksById || typeof tasksById !== "object") return null;
  const matches = Object.values(tasksById).filter((task) =>
    matchesTaskChatIdentity(task, chatId, positionId)
  );
  if (matches.length === 0) return null;

  return matches.reduce((latest, task) => {
    if (!latest) return task;
    if (taskTimestamp(task) > taskTimestamp(latest)) return task;
    return latest;
  }, null);
}

/**
 * 按“当前会话 > 用户上次选择 > 候选人详情来源”的顺序解析选中职位。
 * 当前会话优先，是因为任务执行会主动切换到正在运行的职位。
 */
export function resolvePreferredChatItem({
  chatList,
  currentChatId = "",
  chosenJobId = "",
  fallbackJobId = ""
} = {}) {
  const currentItem = findChatItemByJobId(chatList, currentChatId);
  if (currentItem) {
    return { item: currentItem, source: "current" };
  }

  const chosenItem = findChatItemByJobId(chatList, chosenJobId);
  if (chosenItem) {
    return { item: chosenItem, source: "chosen" };
  }

  const fallbackItem = findChatItemByJobId(chatList, fallbackJobId);
  if (fallbackItem) {
    return { item: fallbackItem, source: "fallback" };
  }

  return { item: null, source: "none" };
}
