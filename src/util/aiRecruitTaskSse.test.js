import test from "node:test";
import assert from "node:assert/strict";

import {
  canWakeSearchTaskQueue,
  getAiRecruitTaskSseContext,
  isReplyTaskContextEvent,
  resolveAiRecruitTaskLeaseEvent,
  shouldWakeSearchTasksForDayPlanEvent,
  shouldWakeSearchTasksForTaskEvent
} from "./aiRecruitTaskSse.js";

test("task SSE context is available only for a ready client session", () => {
  assert.deepEqual(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "READY"
    }),
    { clientSessionId: "session-1", sessionEpoch: 3 }
  );
  assert.deepEqual(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "BUSY"
    }),
    { clientSessionId: "session-1", sessionEpoch: 3 }
  );
  assert.deepEqual(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "DRAINING"
    }),
    { clientSessionId: "session-1", sessionEpoch: 3 }
  );
});

test("task SSE context fails closed before authorization or after closure", () => {
  assert.equal(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "SSO_AUTHENTICATED"
    }),
    null
  );
  assert.equal(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "CLOSED"
    }),
    null
  );
  assert.equal(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 3,
      state: "RUNNING"
    }),
    null
  );
  assert.equal(
    getAiRecruitTaskSseContext({
      clientSessionId: "session-1",
      sessionEpoch: 0,
      state: "READY"
    }),
    null
  );
});

test("task SSE extracts lease context and clears it on terminal events", () => {
  assert.deepEqual(
    resolveAiRecruitTaskLeaseEvent({
      commandType: "STEP_COMMAND",
      context: {
        taskId: "task-1",
        taskLeaseEpoch: 7,
        taskLeaseState: "active",
        leaseExpiresAt: "2026-11-23T10:10:00+08:00"
      }
    }),
    {
      action: "SET",
      taskId: "task-1",
      taskLeaseEpoch: 7,
      taskLeaseState: "ACTIVE",
      leaseExpiresAt: "2026-11-23T10:10:00+08:00"
    }
  );
  assert.deepEqual(
    resolveAiRecruitTaskLeaseEvent({
      commandType: "TASK_DONE",
      context: { taskId: "task-1" }
    }),
    { action: "CLEAR", taskId: "task-1" }
  );
});

test("task SSE ignores events without a lease epoch", () => {
  assert.equal(
    resolveAiRecruitTaskLeaseEvent({
      commandType: "CHANNEL_CONTEXT",
      context: { taskId: "task-1" }
    }),
    null
  );
});

test("reply task starts from task context only", () => {
  assert.equal(
    isReplyTaskContextEvent({
      commandType: "TASK_CONTEXT",
      context: { taskKind: "reply" }
    }),
    true
  );
  assert.equal(
    isReplyTaskContextEvent({
      commandType: "CHANNEL_CONTEXT",
      context: { taskKind: "REPLY" }
    }),
    false
  );
  assert.equal(
    isReplyTaskContextEvent({
      commandType: "TASK_CONTEXT",
      context: { taskKind: "SEARCH" }
    }),
    false
  );
});

test("search task events wake only the matching current client session", () => {
  const client = {
    clientSessionId: "session-1",
    sessionEpoch: 3
  };
  const event = {
    commandType: "TASK_CONTEXT",
    context: {
      taskId: "task-1",
      taskKind: "SEARCH",
      taskLeaseEpoch: 7,
      clientSessionId: "session-1",
      sessionEpoch: 3
    }
  };
  assert.equal(shouldWakeSearchTasksForTaskEvent(event, client), true);
  assert.equal(
    shouldWakeSearchTasksForTaskEvent(
      { ...event, commandType: "CHANNEL_CONTEXT" },
      client
    ),
    true
  );
  assert.equal(
    shouldWakeSearchTasksForTaskEvent(
      { ...event, context: { ...event.context, taskKind: "REPLY" } },
      client
    ),
    false
  );
  assert.equal(
    shouldWakeSearchTasksForTaskEvent(
      { ...event, context: { ...event.context, clientSessionId: "session-old" } },
      client
    ),
    false
  );
  assert.equal(
    shouldWakeSearchTasksForTaskEvent(
      { ...event, context: { ...event.context, sessionEpoch: 2 } },
      client
    ),
    false
  );
});

test("day plan events wake recovery only for the owned current search task", () => {
  const client = {
    clientSessionId: "session-1",
    sessionEpoch: 3
  };
  assert.equal(
    shouldWakeSearchTasksForDayPlanEvent(
      {
        commandType: "DAY_PLAN_SNAPSHOT",
        currentSearchTaskId: "task-1",
        ownerClientSessionId: "session-1"
      },
      client
    ),
    true
  );
  assert.equal(
    shouldWakeSearchTasksForDayPlanEvent(
      {
        commandType: "DAY_PLAN_CHANGED",
        currentSearchTaskId: "task-1",
        ownerClientSessionId: "session-old"
      },
      client
    ),
    false
  );
  assert.equal(
    shouldWakeSearchTasksForDayPlanEvent(
      {
        commandType: "DAY_PLAN_UNAVAILABLE",
        currentSearchTaskId: "task-1"
      },
      client
    ),
    false
  );
});

test("search task wakeup is skipped while local work is active", () => {
  assert.equal(canWakeSearchTaskQueue({ runningTaskId: "task-1", queue: [] }), false);
  assert.equal(canWakeSearchTaskQueue({ runningTaskId: "", queue: ["task-2"] }), false);
  assert.equal(canWakeSearchTaskQueue({ runningTaskId: "", queue: [] }), true);
});
