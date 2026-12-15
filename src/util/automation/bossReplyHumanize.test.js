import assert from "node:assert/strict";
import test from "node:test";

import {
  REPLY_OPERATION_DELAY_RANGES,
  randomReplyOperationDelayMs,
  waitReplyOperationInterval,
} from "./bossReplyHumanize.js";

test("reply operation delay stays inside the configured range", () => {
  const expectedRanges = {
    "chat.open": [1000, 2500],
    "chat.job.toggle": [1000, 2500],
    "chat.job.option": [1000, 2000],
    "unread.filter": [1000, 2000],
    "unread.scan": [500, 1100],
    "candidate.reveal": [500, 1100],
    "candidate.open": [1000, 2500],
    "candidate.next": [1000, 3000],
    "attachment.open": [1000, 2000],
    "attachment.close": [1000, 2000],
    "onlineResume.open": [1000, 2000],
    "onlineResume.dwell": [4000, 8000],
    "onlineResume.close": [1000, 2000],
    "reply.input": [1000, 2000],
    "reply.send": [1000, 2000],
    "toolbar.trigger": [1000, 2000],
    "toolbar.confirm": [1000, 2000],
  };
  assert.deepEqual(REPLY_OPERATION_DELAY_RANGES, expectedRanges);
  for (const [operation, [minimum, maximum]] of Object.entries(
    expectedRanges
  )) {
    assert.equal(
      randomReplyOperationDelayMs(operation, () => 0),
      minimum
    );
    assert.equal(
      randomReplyOperationDelayMs(operation, () => 0.999999),
      maximum
    );
  }
});

test("unknown and invalid random values use a safe delay", () => {
  assert.equal(
    randomReplyOperationDelayMs("unknown", () => Number.NaN),
    400
  );
  assert.equal(
    randomReplyOperationDelayMs("unknown", () => 0.999999),
    900
  );
});

test("wait callback observes the same delay that is awaited", async () => {
  let observed = 0;
  let waited = 0;
  const actual = await waitReplyOperationInterval("candidate.open", {
    random: () => 0.5,
    delay: async (ms) => {
      waited = ms;
    },
    onDelay: (ms) => {
      observed = ms;
    },
  });

  assert.equal(actual, 1750);
  assert.equal(observed, actual);
  assert.equal(waited, actual);
});
