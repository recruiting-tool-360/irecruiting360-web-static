import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateAiRecruitSearchExecution,
  isAiRecruitExecutionWindowOpen
} from "./aiRecruitTaskExecutionGuard.js";

test("execution window follows Asia/Shanghai 08:00-24:00", () => {
  assert.equal(
    isAiRecruitExecutionWindowOpen("2026-11-23T00:00:00+08:00"),
    false
  );
  assert.equal(
    isAiRecruitExecutionWindowOpen("2026-11-23T08:00:00+08:00"),
    true
  );
  assert.equal(
    isAiRecruitExecutionWindowOpen("2026-11-23T23:59:59+08:00"),
    true
  );
  assert.equal(
    isAiRecruitExecutionWindowOpen("2026-11-24T00:00:00+08:00"),
    false
  );
});

test("filter-only search can run before eight but greeting and reply cannot", () => {
  const earlyMorning = "2026-11-23T01:00:00+08:00";
  const base = {
    client: { state: "READY", channelLoginState: "LOGGED_IN" },
    now: earlyMorning
  };

  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      task: { taskKind: "SEARCH" },
      filterMode: "FILTER_ONLY"
    }).canContinue,
    true
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      task: { taskKind: "SEARCH" },
      filterMode: "FILTER_AND_GREET"
    }).code,
    "OUTSIDE_EXECUTION_WINDOW"
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      task: { taskKind: "REPLY" },
      filterMode: "FILTER_ONLY"
    }).code,
    "OUTSIDE_EXECUTION_WINDOW"
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      task: { taskKind: "SEARCH" }
    }).code,
    "OUTSIDE_EXECUTION_WINDOW"
  );
});

test("logged out BOSS and lost client session stop execution", () => {
  assert.equal(
    evaluateAiRecruitSearchExecution({
      channelLoginState: "NOT_LOGGED_IN",
      now: "2026-11-23T10:00:00+08:00"
    }).code,
    "BOSS_CHANNEL_LOGGED_OUT"
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      client: { state: "CLOSED" },
      channelLoginState: "LOGGED_IN",
      now: "2026-11-23T10:00:00+08:00"
    }).code,
    "CLIENT_SESSION_CLOSED"
  );
});

test("expired recruit authorization blocks execution before a closed session", () => {
  const result = evaluateAiRecruitSearchExecution({
    client: {
      state: "READY",
      channelLoginState: "LOGGED_IN",
      recruitAuthFailure: { code: "RECRUIT_ACCESS_TOKEN_EXPIRED" }
    },
    now: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(result.canContinue, false);
  assert.equal(result.code, "RECRUIT_AUTH_EXPIRED");
});

test("stale task lease and exhausted quota stop execution", () => {
  assert.equal(
    evaluateAiRecruitSearchExecution({
      task: { taskId: "task-1", taskLeaseEpoch: 4 },
      client: {
        state: "READY",
        channelLoginState: "LOGGED_IN",
        currentTaskId: "task-1",
        currentTaskLeaseEpoch: 5,
        taskLeaseState: "ACTIVE"
      },
      now: "2026-11-23T10:00:00+08:00"
    }).code,
    "TASK_LEASE_LOST"
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      client: { state: "READY", channelLoginState: "LOGGED_IN" },
      effectiveRemainingCount: 0,
      now: "2026-11-23T10:00:00+08:00"
    }).code,
    "AI_COMMUNICATION_LIMIT_REACHED"
  );
});

test("filter-only search ignores communication quota while greeting search does not", () => {
  const base = {
    task: { taskKind: "SEARCH" },
    client: { state: "READY", channelLoginState: "LOGGED_IN" },
    effectiveRemainingCount: 0,
    now: "2026-11-23T10:00:00+08:00"
  };

  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      filterMode: "FILTER_ONLY"
    }).canContinue,
    true
  );
  assert.equal(
    evaluateAiRecruitSearchExecution({
      ...base,
      filterMode: "FILTER_AND_GREET"
    }).code,
    "AI_COMMUNICATION_LIMIT_REACHED"
  );
});

test("renewed client lease prevents a stale task expiry from stopping execution", () => {
  const result = evaluateAiRecruitSearchExecution({
    task: {
      taskId: "task-1",
      taskLeaseEpoch: 4,
      leaseExpiresAt: "2026-11-23T09:58:00+08:00"
    },
    client: {
      state: "READY",
      channelLoginState: "LOGGED_IN",
      currentTaskId: "task-1",
      currentTaskLeaseEpoch: 4,
      taskLeaseState: "ACTIVE",
      taskLeaseExpiresAt: "2026-11-23T10:02:00+08:00"
    },
    now: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(result.canContinue, true);
});

test("client lease is not borrowed without a matching current task id", () => {
  const result = evaluateAiRecruitSearchExecution({
    task: {
      taskId: "task-1",
      taskLeaseEpoch: 4,
      leaseExpiresAt: "2026-11-23T09:58:00+08:00"
    },
    client: {
      state: "READY",
      channelLoginState: "LOGGED_IN",
      currentTaskId: "",
      currentTaskLeaseEpoch: 9,
      taskLeaseState: "ACTIVE",
      taskLeaseExpiresAt: "2026-11-23T10:05:00+08:00"
    },
    now: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(result.canContinue, false);
  assert.equal(result.code, "TASK_LEASE_LOST");
});

test("unknown lease information does not create a false stop", () => {
  const result = evaluateAiRecruitSearchExecution({
    task: { taskId: "task-1" },
    client: { state: "READY", channelLoginState: "LOGGED_IN" },
    now: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(result.canContinue, true);
});
