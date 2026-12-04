import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAiRecruitHeartbeatLeasePatch,
  buildAiRecruitTaskLeaseContext,
  buildAiRecruitSearchExecutionContext,
  isAiRecruitHeartbeatLeaseResponseCurrent,
  isAiRecruitHeartbeatSessionCurrent,
  mergeAiRecruitExecutionResult,
  mergeAiRecruitTaskMetadata,
  mergeAiRecruitTaskLease,
  normalizeAiRecruitTaskKind,
  normalizeAiRecruitTriggerSource
} from "./aiRecruitTaskContext.js";

test("manual search reads the channel execution snapshot", () => {
  const context = buildAiRecruitSearchExecutionContext(
    {
      taskKind: "SEARCH",
      triggerSource: "USER_CLICK",
      configSnapshotJson: {
        expectedResumeCount: 10,
        channelFilters: { BOSS: { activeness: 2 } }
      }
    },
    {
      externalJobId: "job-from-channel",
      executionSnapshotJson: JSON.stringify({
        headcountId: "100001",
        externalJobId: "job-from-execution",
        filterMode: "FILTER_AND_GREET",
        bindingVersion: 7,
        allocatedLimit: 10,
        aiUsedCount: 3,
        accountRemainingCount: 20
      })
    }
  );
  assert.equal(context.automatic, false);
  assert.equal(context.externalJobId, "job-from-channel");
  assert.equal(context.filterMode, "FILTER_AND_GREET");
  assert.equal(context.expectedResumeCount, 10);
  assert.deepEqual(context.bossFilters, {
    activeness: 2,
    viewResume: 0,
    exchangeResume: 0
  });
  assert.equal(context.bindingVersion, 7);
  assert.equal(context.allocatedLimit, 10);
  assert.equal(context.aiUsedCount, 3);
  assert.equal(context.effectiveRemainingCount, 7);
});

test("automatic search reads the frozen task config before legacy channel config", () => {
  const context = buildAiRecruitSearchExecutionContext(
    {
      taskKind: "SEARCH",
      triggerSource: "SYSTEM",
      configVersion: 12,
      configSnapshotJson: JSON.stringify({
        expectedResumeCount: 6,
        filterMode: "FILTER_ONLY",
        channelFilters: { BOSS: { viewResume: 1 } }
      }),
      channelAccountId: "account-1",
      externalCompanyId: "company-1"
    },
    {
      externalJobId: "job-1",
      searchTaskConfig: JSON.stringify({
        maxResumeCount: 99,
        filterMode: "FILTER_AND_GREET"
      })
    }
  );
  assert.equal(context.automatic, true);
  assert.equal(context.expectedResumeCount, 6);
  assert.equal(context.filterMode, "FILTER_ONLY");
  assert.deepEqual(context.bossFilters, {
    activeness: 0,
    viewResume: 1,
    exchangeResume: 0
  });
  assert.equal(context.configVersion, 12);
});

test("AI recruit search without filters falls back to all-unlimited instead of historical defaults", () => {
  const context = buildAiRecruitSearchExecutionContext(
    {
      aiRecruit: true,
      taskKind: "SEARCH",
      triggerSource: "USER_CLICK",
      channelAccountId: "account-1",
      dayPlanId: "day-plan-1"
    },
    {
      externalJobId: "job-1",
      searchTaskConfig: "{}"
    }
  );

  assert.equal(context.aiRecruit, true);
  assert.deepEqual(context.bossFilters, {
    activeness: 0,
    viewResume: 0,
    exchangeResume: 0
  });
});

test("execution response restores frozen snapshots before the first recommendation run", () => {
  const merged = mergeAiRecruitExecutionResult(
    {
      taskId: "task-1",
      taskKind: "SEARCH",
      triggerSource: "SYSTEM",
      channelAccountId: "account-1",
      dayPlanId: "day-plan-1"
    },
    {
      taskChannelId: "channel-1",
      businessChannel: "RECOMMEND",
      channelSubType: "BOSS"
    },
    {
      aiRecruit: true,
      configSnapshotJson: JSON.stringify({
        channelFilters: { BOSS: { activeness: 0 } }
      }),
      executionSnapshotJson: JSON.stringify({
        channelFilters: { BOSS: { viewResume: 0 } }
      }),
      clientSessionId: "session-1",
      sessionEpoch: 9,
      taskLeaseEpoch: 3,
      leaseExpiresAt: "2026-11-28T12:00:00"
    }
  );

  assert.equal(merged.task.aiRecruit, true);
  assert.match(merged.task.configSnapshotJson, /channelFilters/);
  assert.equal(merged.task.taskLeaseEpoch, 3);
  assert.match(merged.channel.executionSnapshotJson, /viewResume/);
});

test("resume metadata keeps existing frozen values when current omits them", () => {
  const metadata = mergeAiRecruitTaskMetadata(
    {
      aiRecruit: true,
      triggerSource: "SYSTEM",
      configSnapshotJson: "{\"filterMode\":\"FILTER_ONLY\"}",
      channelAccountId: "account-1",
      dayPlanId: "day-plan-1",
      headcountId: "1001"
    },
    {
      taskId: "task-1",
      taskStatus: "WAITING"
    }
  );

  assert.equal(metadata.aiRecruit, true);
  assert.equal(metadata.triggerSource, "SYSTEM");
  assert.equal(metadata.channelAccountId, "account-1");
  assert.equal(metadata.dayPlanId, "day-plan-1");
  assert.equal(metadata.headcountId, "1001");
  assert.match(metadata.configSnapshotJson, /FILTER_ONLY/);
});

test("missing filter mode fails closed as greeting search", () => {
  const context = buildAiRecruitSearchExecutionContext(
    {
      taskKind: "SEARCH",
      triggerSource: "SYSTEM"
    },
    {
      externalJobId: "job-1",
      searchTaskConfig: "{}"
    }
  );

  assert.equal(context.filterMode, "FILTER_AND_GREET");
});

test("task kind and trigger source fail closed to search and user click", () => {
  assert.equal(normalizeAiRecruitTaskKind("reply"), "REPLY");
  assert.equal(normalizeAiRecruitTaskKind("unknown"), "SEARCH");
  assert.equal(normalizeAiRecruitTriggerSource("system"), "SYSTEM");
  assert.equal(normalizeAiRecruitTriggerSource("unknown"), "USER_CLICK");
});

test("task context keeps session identity but only borrows a lease from the matching client task", () => {
  const context = buildAiRecruitTaskLeaseContext(
    {
      taskId: "task-1",
      clientSessionId: "task-session",
      sessionEpoch: 4,
      taskLeaseEpoch: 9,
      leaseExpiresAt: "2026-11-28T10:00:00"
    },
    {
      currentTaskId: "task-2",
      clientSessionId: "global-session",
      sessionEpoch: 5,
      currentTaskLeaseEpoch: 10,
      taskLeaseExpiresAt: "2026-11-28T11:00:00"
    }
  );

  assert.deepEqual(context, {
    clientSessionId: "task-session",
    sessionEpoch: 4,
    taskLeaseEpoch: 9,
    leaseExpiresAt: "2026-11-28T10:00:00"
  });

  const fallback = buildAiRecruitTaskLeaseContext(
    { taskId: "task-2" },
    {
      currentTaskId: "task-2",
      clientSessionId: "global-session",
      sessionEpoch: 5,
      currentTaskLeaseEpoch: 10,
      taskLeaseExpiresAt: "2026-11-28T11:00:00"
    }
  );
  assert.equal(fallback.clientSessionId, "global-session");
  assert.equal(fallback.sessionEpoch, 5);
  assert.equal(fallback.taskLeaseEpoch, 10);
  assert.equal(fallback.leaseExpiresAt, "2026-11-28T11:00:00");

  const waitingTask = buildAiRecruitTaskLeaseContext(
    { taskId: "waiting-task" },
    {
      currentTaskId: "running-task",
      clientSessionId: "global-session",
      sessionEpoch: 5,
      currentTaskLeaseEpoch: 10,
      taskLeaseExpiresAt: "2026-11-28T11:00:00"
    }
  );
  assert.equal(waitingTask.clientSessionId, "global-session");
  assert.equal(waitingTask.sessionEpoch, 5);
  assert.equal(waitingTask.taskLeaseEpoch, 0);
  assert.equal(waitingTask.leaseExpiresAt, "");
});

test("execute lease response is merged back into the task", () => {
  const task = mergeAiRecruitTaskLease(
    {
      taskId: "task-1",
      clientSessionId: "old-session",
      sessionEpoch: 2,
      taskLeaseEpoch: 3
    },
    {
      clientSessionId: "new-session",
      sessionEpoch: 7,
      taskLeaseEpoch: 12,
      leaseExpiresAt: "2026-11-28T12:00:00"
    }
  );

  assert.equal(task.clientSessionId, "new-session");
  assert.equal(task.sessionEpoch, 7);
  assert.equal(task.taskLeaseEpoch, 12);
  assert.equal(task.leaseExpiresAt, "2026-11-28T12:00:00");
});

test("heartbeat lease patch updates only the active current task", () => {
  assert.deepEqual(
    buildAiRecruitHeartbeatLeasePatch(
      { currentTaskId: "task-1" },
      {
        taskLeaseState: "ACTIVE",
        taskLeaseEpoch: 12,
        leaseExpiresAt: "2026-11-28T12:02:00"
      }
    ),
    {
      taskId: "task-1",
      patch: {
        taskLeaseEpoch: 12,
        leaseExpiresAt: "2026-11-28T12:02:00"
      }
    }
  );

  assert.equal(
    buildAiRecruitHeartbeatLeasePatch(
      { currentTaskId: "task-1" },
      {
        taskLeaseState: "LOST",
        taskLeaseEpoch: 12,
        leaseExpiresAt: "2026-11-28T12:02:00"
      }
    ),
    null
  );
});

test("heartbeat lease responses must match the current session and task epoch", () => {
  const request = {
    clientSessionId: "session-1",
    sessionEpoch: 82,
    currentTaskId: "1768",
    taskLeaseEpoch: 1
  };
  const currentClient = {
    clientSessionId: "session-1",
    sessionEpoch: 82,
    currentTaskId: "1768",
    currentTaskLeaseEpoch: 2
  };

  assert.equal(isAiRecruitHeartbeatSessionCurrent(request, currentClient), true);
  assert.equal(
    isAiRecruitHeartbeatLeaseResponseCurrent(request, currentClient),
    false
  );
  assert.equal(
    isAiRecruitHeartbeatLeaseResponseCurrent(
      { ...request, taskLeaseEpoch: 2 },
      currentClient
    ),
    true
  );
  assert.equal(
    isAiRecruitHeartbeatLeaseResponseCurrent(request, {
      ...currentClient,
      clientSessionId: "session-2"
    }),
    false
  );
});
