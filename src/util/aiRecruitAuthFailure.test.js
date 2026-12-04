import test from "node:test";
import assert from "node:assert/strict";

import {
  createRecruitAuthFailureGuard,
  isRecruitAuthFailureEventCurrent,
  normalizeRecruitAuthFailureEvent,
  RECRUIT_AUTH_FAILURE_CODE
} from "./aiRecruitAuthFailure.js";

test("normalizes a current recruit authentication failure", () => {
  const event = normalizeRecruitAuthFailureEvent({
    tokenGeneration: "7",
    httpStatus: 200,
    code: 9085,
    message: "无效的accessToken",
    sourcePath: "/candidate/AiManager/client/noauth/import",
    occurredAt: 100
  });

  assert.deepEqual(event, {
    code: RECRUIT_AUTH_FAILURE_CODE,
    tokenGeneration: 7,
    httpStatus: 200,
    gatewayCode: 9085,
    message: "无效的accessToken",
    sourcePath: "/candidate/AiManager/client/noauth/import",
    occurredAt: 100
  });
});

test("rejects only stale token generations", () => {
  const event = { tokenGeneration: 3, message: "expired" };
  assert.equal(
    isRecruitAuthFailureEventCurrent(event, { tokenGeneration: 3 }),
    true
  );
  assert.equal(
    isRecruitAuthFailureEventCurrent(event, { tokenGeneration: 4 }),
    false
  );
  assert.equal(isRecruitAuthFailureEventCurrent(event, {}), true);
  assert.equal(
    isRecruitAuthFailureEventCurrent({ message: "expired" }, { tokenGeneration: 3 }),
    false
  );
});

test("handles each token generation once", () => {
  const guard = createRecruitAuthFailureGuard();
  assert.ok(guard.accept({ tokenGeneration: 1 }));
  assert.equal(guard.accept({ tokenGeneration: 1 }), null);
  assert.ok(guard.accept({ tokenGeneration: 2 }));
  assert.equal(guard.accept({ tokenGeneration: "invalid" }), null);
});

test("keeps the one-shot generation window bounded", () => {
  const guard = createRecruitAuthFailureGuard(2);
  assert.ok(guard.accept({ tokenGeneration: 1 }));
  assert.ok(guard.accept({ tokenGeneration: 2 }));
  assert.ok(guard.accept({ tokenGeneration: 3 }));
  assert.ok(guard.accept({ tokenGeneration: 1 }));
});
