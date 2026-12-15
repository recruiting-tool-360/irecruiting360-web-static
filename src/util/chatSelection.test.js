import test from "node:test";
import assert from "node:assert/strict";

import {
  findChatItemByJobId,
  findLatestTaskForChat,
  matchesTaskChatIdentity,
  resolveChatItemForTask,
  resolvePreferredChatItem,
  resolveTaskUiChatId
} from "./chatSelection.js";

const chatList = [
  { id: "chat-frontend", positionId: "10001", name: "前端开发" },
  { id: "chat-product", positionId: "10019", name: "产品经理" }
];

test("keeps the current chat instead of replacing it with navigation fallback", () => {
  const result = resolvePreferredChatItem({
    chatList,
    currentChatId: "chat-product",
    chosenJobId: "10019",
    fallbackJobId: "10001"
  });

  assert.equal(result.source, "current");
  assert.equal(result.item.positionId, "10019");
});

test("restores the persisted chosen job when no current chat exists", () => {
  const result = resolvePreferredChatItem({
    chatList,
    currentChatId: "",
    chosenJobId: "10019",
    fallbackJobId: "10001"
  });

  assert.equal(result.source, "chosen");
  assert.equal(result.item.positionId, "10019");
});

test("uses candidate navigation only when current and chosen jobs are invalid", () => {
  const result = resolvePreferredChatItem({
    chatList,
    currentChatId: "not-visible",
    chosenJobId: "also-not-visible",
    fallbackJobId: "10001"
  });

  assert.equal(result.source, "fallback");
  assert.equal(result.item.positionId, "10001");
});

test("matches positionId and chat id consistently across string and number values", () => {
  const numericList = [
    { id: 1, positionId: 10019, name: "产品经理" },
    { id: 2, positionId: 10001, name: "前端开发" }
  ];

  assert.equal(findChatItemByJobId(numericList, "10019")?.name, "产品经理");
  assert.equal(findChatItemByJobId(numericList, "1")?.name, "产品经理");
  assert.equal(findChatItemByJobId(numericList, ""), null);
});

test("returns an empty selection when no candidate matches", () => {
  const result = resolvePreferredChatItem({
    chatList,
    currentChatId: "",
    chosenJobId: "",
    fallbackJobId: ""
  });

  assert.deepEqual(result, { item: null, source: "none" });
});

test("maps an automatic task keyed by headcountId back to the UI chat UUID", () => {
  const task = {
    taskId: "2001",
    chatId: "10019",
    positionId: "10019",
    headcountId: 10019
  };

  assert.equal(resolveChatItemForTask(chatList, task)?.id, "chat-product");
});

test("prefers an exact UI chat UUID over a position match", () => {
  const task = {
    taskId: "2001",
    chatId: "chat-product",
    positionId: "10019"
  };

  assert.equal(resolveChatItemForTask(chatList, task)?.id, "chat-product");
});

test("resolves a loaded automatic task to its UI chat UUID", () => {
  const task = {
    taskId: "2001",
    chatId: "10019",
    positionId: "10019"
  };

  assert.equal(resolveTaskUiChatId(chatList, task), "chat-product");
});

test("keeps a UUID execution key usable before chatList has loaded", () => {
  const task = {
    taskId: "2001",
    chatId: "612738bb-7048-474c-843c-32ab476e439f",
    positionId: "10019"
  };

  assert.equal(
    resolveTaskUiChatId([], task),
    "612738bb-7048-474c-843c-32ab476e439f"
  );
});

test("does not use a numeric headcount as the UI chat before chatList has loaded", () => {
  const task = {
    taskId: "2001",
    chatId: "10019",
    positionId: "10019"
  };

  assert.equal(resolveTaskUiChatId([], task), "");
});

test("matches tasks by chat UUID, execution key, or positionId", () => {
  const autoTask = {
    taskId: "2001",
    chatId: "10019",
    positionId: "10019",
    headcountId: 10019
  };
  const taskWithUiId = {
    taskId: "2002",
    chatId: "10019",
    uiChatId: "chat-product",
    positionId: "10019"
  };

  assert.equal(matchesTaskChatIdentity(autoTask, "chat-product", "10019"), true);
  assert.equal(matchesTaskChatIdentity(autoTask, "10019"), true);
  assert.equal(matchesTaskChatIdentity(taskWithUiId, "chat-product"), true);
  assert.equal(matchesTaskChatIdentity(autoTask, "other-chat", "10001"), false);
});

test("returns the latest task for a UI chat and position pair", () => {
  const tasksById = {
    2001: {
      taskId: "2001",
      chatId: "10019",
      positionId: "10019",
      createdAt: 100
    },
    2002: {
      taskId: "2002",
      chatId: "chat-product",
      positionId: "10019",
      createdAt: 200
    }
  };

  assert.equal(
    findLatestTaskForChat(tasksById, "chat-product", "10019")?.taskId,
    "2002"
  );
});
