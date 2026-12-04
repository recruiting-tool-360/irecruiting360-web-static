import assert from "node:assert/strict";
import test from "node:test";
import {
  nextAiRecruitChannelStateVersion
} from "./aiRecruitChannelStateVersion.js";

test("creates a positive channel state version for a new session", () => {
  assert.equal(nextAiRecruitChannelStateVersion(0, 1700000000000), 1700000000000);
});

test("increments when the timestamp does not advance", () => {
  assert.equal(
    nextAiRecruitChannelStateVersion(1700000000000, 1700000000000),
    1700000000001
  );
});

test("keeps monotonic versions for invalid input and clock rollback", () => {
  assert.equal(nextAiRecruitChannelStateVersion("invalid", 42), 42);
  assert.equal(nextAiRecruitChannelStateVersion(100, 42), 101);
});
