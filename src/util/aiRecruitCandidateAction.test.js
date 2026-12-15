import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSearchGreetingActionPayload,
  buildSearchGreetingQuotaPrecheckPayload,
  resolveSearchGreetingCollectionState,
  shouldGreetSearchCandidate
} from "./aiRecruitCandidateAction.js";

test("greeting is allowed only after successful collection in FILTER_AND_GREET", () => {
  assert.equal(
    shouldGreetSearchCandidate({
      filterMode: "FILTER_AND_GREET",
      collected: true,
      status: "SUCCESS"
    }),
    true
  );
  assert.equal(
    shouldGreetSearchCandidate({
      filterMode: "FILTER_ONLY",
      collected: true,
      status: "SUCCESS"
    }),
    false
  );
  assert.equal(
    shouldGreetSearchCandidate({
      filterMode: "FILTER_AND_GREET",
      collected: false,
      status: "SUCCESS"
    }),
    false
  );
});

test("greeting action payload carries task, lease and channel context", () => {
  const payload = buildSearchGreetingActionPayload({
    task: {
      taskId: "task-1",
      taskKind: "SEARCH",
      triggerSource: "SYSTEM",
      channelAccountId: "account-1",
      externalCompanyId: "company-1",
      clientSessionId: "session-1",
      sessionEpoch: 3,
      taskLeaseEpoch: 8,
      configSnapshotJson: { filterMode: "FILTER_AND_GREET" }
    },
    channel: {
      taskChannelId: "channel-1",
      channelSubType: "BOSS",
      externalJobId: "job-1"
    },
    candidate: { encryptGeekId: "candidate-1" },
    status: "SUCCESS",
    occurredAt: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(payload.taskType, "SEARCH");
  assert.equal(payload.actionType, "GREETING");
  assert.equal(payload.status, "SUCCESS");
  assert.equal(payload.taskChannelId, "channel-1");
  assert.equal(payload.externalJobId, "job-1");
  assert.equal(payload.candidateRef, "candidate-1");
  assert.match(payload.idempotencyKey, /^SEARCH:task-1:channel-1:candidate-1:GREETING$/);
});

test("unknown action status is not treated as success", () => {
  assert.equal(
    shouldGreetSearchCandidate({
      filterMode: "FILTER_AND_GREET",
      collected: true,
      status: "UNKNOWN"
    }),
    false
  );
});

test("collection outcome only treats collected or already collected candidates as ready for greeting", () => {
  const candidate = {
    encryptGeekId: "encrypted-1~~",
    geekCard: { geekId: "plain-1" }
  };
  assert.equal(
    resolveSearchGreetingCollectionState(candidate, {
      collectedGeekIds: ["encrypted-1"],
      alreadyCollectedGeekIds: [],
      errors: []
    }).status,
    "COLLECTED"
  );
  assert.equal(
    resolveSearchGreetingCollectionState(candidate, {
      collectedGeekIds: [],
      alreadyCollectedGeekIds: ["plain-1"],
      errors: []
    }).status,
    "ALREADY_COLLECTED"
  );
  const failed = resolveSearchGreetingCollectionState(candidate, {
    collectedGeekIds: [],
    alreadyCollectedGeekIds: [],
    errors: [{ geekId: "encrypted-1", errorCode: "COLLECT_FAILED" }]
  });
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.collected, false);
});

test("greeting payload prefers the channel candidate reference", () => {
  const payload = buildSearchGreetingActionPayload({
    task: { taskId: "task-1" },
    channel: { taskChannelId: "channel-1", channelSubType: "BOSS" },
    candidate: {
      candidateRef: "rec_plain-1",
      encryptGeekId: "encrypted-1"
    },
    status: "SUCCESS",
    occurredAt: "2026-11-23T10:00:00+08:00"
  });
  assert.equal(payload.candidateRef, "rec_plain-1");
});

test("quota precheck payload carries task lease without a candidate result", () => {
  const payload = buildSearchGreetingQuotaPrecheckPayload({
    task: {
      taskId: "task-1",
      taskKind: "SEARCH",
      clientSessionId: "session-1",
      sessionEpoch: 3,
      taskLeaseEpoch: 8
    },
    channel: {
      taskChannelId: "channel-1",
      channelSubType: "BOSS"
    },
    occurredAt: "2026-11-30T10:00:00+08:00"
  });

  assert.deepEqual(payload, {
    taskType: "SEARCH",
    taskId: "task-1",
    taskChannelId: "channel-1",
    clientSessionId: "session-1",
    sessionEpoch: 3,
    taskLeaseEpoch: 8,
    actionType: "GREETING",
    occurredAt: "2026-11-30T10:00:00+08:00"
  });
});
