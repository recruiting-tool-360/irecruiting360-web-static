import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAiRecruitClientHeartbeatPayload,
  normalizeRecruitAccessTokenValid,
  resolveRecruitAccessTokenValid
} from "./aiRecruitClientHeartbeat.js";

test("recruit access token validity only accepts an unexpired existing token", () => {
  assert.equal(
    normalizeRecruitAccessTokenValid({ hasToken: true, expired: false }),
    true
  );
  assert.equal(
    normalizeRecruitAccessTokenValid({ hasToken: true, expired: true }),
    false
  );
  assert.equal(
    normalizeRecruitAccessTokenValid({ hasToken: false, expired: false }),
    false
  );
  assert.equal(normalizeRecruitAccessTokenValid(null), false);
});

test("old preload without token status retains legacy heartbeat behavior", async () => {
  assert.equal(await resolveRecruitAccessTokenValid({}), null);
  assert.equal(await resolveRecruitAccessTokenValid(null), null);
});

test("token status read failures fail closed", async () => {
  const bridge = {
    async getAccessTokenStatus() {
      throw new Error("ipc unavailable");
    }
  };
  assert.equal(await resolveRecruitAccessTokenValid(bridge), false);
});

test("heartbeat payload includes only the token validity boolean", () => {
  const payload = buildAiRecruitClientHeartbeatPayload({
    client: {
      clientSessionId: "session-1",
      sessionEpoch: 3,
      channelStateVersion: 5,
      channelAccountId: "account-1",
      state: "READY",
      channelLoginState: "LOGGED_IN",
      currentTaskId: "task-1",
      currentTaskLeaseEpoch: 7
    },
    appVersion: "2.1.0",
    recruitAccessTokenValid: false
  });

  assert.equal(payload.recruitAccessTokenValid, false);
  assert.equal(payload.clientSessionId, "session-1");
  assert.equal(payload.sessionEpoch, 3);
  assert.equal(payload.channelStateVersion, 5);
  assert.equal(payload.currentTaskId, "task-1");
  assert.equal(payload.taskLeaseEpoch, 7);
  assert.equal(
    Object.keys(payload).some(
      (key) => /token$/i.test(key) && key !== "recruitAccessTokenValid"
    ),
    false
  );
});

test("heartbeat payload omits token validity for legacy clients", () => {
  const payload = buildAiRecruitClientHeartbeatPayload({
    client: {
      clientSessionId: "session-1",
      sessionEpoch: 3,
      channelStateVersion: 5,
      state: "READY"
    },
    appVersion: "2.1.0",
    recruitAccessTokenValid: null
  });

  assert.equal("recruitAccessTokenValid" in payload, false);
});
