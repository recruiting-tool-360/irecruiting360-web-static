import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAiRecruitRecommendFinishPayload,
  resolveAiRecruitRecommendTaskStatus
} from "./aiRecruitRecommendOutcome.js";

test("quota and in-run entitlement exhaustion complete with a terminal stop reason", () => {
  const quota = buildAiRecruitRecommendFinishPayload({
    outcome: { code: "AI_COMMUNICATION_LIMIT_REACHED" }
  });
  const entitlement = buildAiRecruitRecommendFinishPayload({
    outcome: { code: "BOSS_ENTITLEMENT_REQUIRED" }
  });

  assert.equal(quota.status, "COMPLETED");
  assert.equal(quota.errorCode, "AI_COMMUNICATION_LIMIT_REACHED");
  assert.equal(entitlement.status, "COMPLETED");
  assert.equal(entitlement.errorCode, "RIGHTS_EXHAUSTED");
});

test("login and session loss terminate the job as interrupted", () => {
  for (const code of [
    "BOSS_CHANNEL_LOGGED_OUT",
    "CLIENT_SESSION_CLOSED",
    "LOGIN_EXPIRED",
    "TASK_LEASE_LOST"
  ]) {
    const payload = buildAiRecruitRecommendFinishPayload({
      outcome: { code, message: `${code}-message` }
    });
    assert.equal(payload.status, "FAILED");
    assert.equal(payload.errorCode, "INTERRUPTED");
    assert.equal(payload.errorMessage, `${code}-message`);
  }
});

test("execution window and user stop terminate as stopped", () => {
  for (const code of ["OUTSIDE_EXECUTION_WINDOW", "USER_STOPPED"]) {
    const payload = buildAiRecruitRecommendFinishPayload({
      outcome: { code }
    });
    assert.equal(payload.status, "STOPPED");
    assert.equal(payload.errorCode, code);
  }
});

test("generic recommendation failure remains failed", () => {
  const payload = buildAiRecruitRecommendFinishPayload({
    outcome: { code: "TIMEOUT", message: "recommend timeout" }
  });
  assert.deepEqual(payload, {
    status: "FAILED",
    errorCode: "TIMEOUT",
    errorMessage: "recommend timeout"
  });
  assert.equal(resolveAiRecruitRecommendTaskStatus(payload), "FAILED");
});

test("no recommendation outcome keeps the legacy success path", () => {
  assert.deepEqual(buildAiRecruitRecommendFinishPayload(), {
    status: "COMPLETED"
  });
  assert.deepEqual(
    buildAiRecruitRecommendFinishPayload({
      runFailed: true,
      runError: { code: "RUN_FAILED", message: "run failed" }
    }),
    {
      status: "FAILED",
      errorCode: "RUN_FAILED",
      errorMessage: "run failed"
    }
  );
});

test("启动前额度耗尽按停止收口，无需等待评分批次", () => {
  for (const [code, errorCode] of [
    ["AI_COMMUNICATION_LIMIT_REACHED", "AI_COMMUNICATION_LIMIT_REACHED"],
    ["BOSS_ENTITLEMENT_REQUIRED", "RIGHTS_EXHAUSTED"]
  ]) {
    const result = buildAiRecruitRecommendFinishPayload({
      outcome: { phase: "QUOTA_PRECHECK", code, message: "额度已耗尽" }
    });
    assert.deepEqual(result, { status: "STOPPED", errorCode, errorMessage: "额度已耗尽" });
  }
});
