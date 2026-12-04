import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAiRecruitBooleanFlag,
  resolveAiRecruitManualReplyTriggerVisible
} from "./aiRecruitFeatureFlags.js";

test("AI recruit rollback flag accepts explicit true values only", () => {
  for (const value of ["1", "true", "TRUE", "yes", "on"]) {
    assert.equal(parseAiRecruitBooleanFlag(value, false), true);
  }
  for (const value of ["0", "false", "off", "no", "unknown"]) {
    assert.equal(parseAiRecruitBooleanFlag(value, true), false);
  }
});

test("AI recruit rollback flag uses safe fallback when omitted", () => {
  assert.equal(parseAiRecruitBooleanFlag(undefined, false), false);
  assert.equal(parseAiRecruitBooleanFlag("", true), true);
});

test("manual reply trigger is visible in development", () => {
  assert.equal(
    resolveAiRecruitManualReplyTriggerVisible({
      nodeEnv: "development",
      appEnv: "production"
    }),
    true
  );
});

test("manual reply trigger is hidden in production by default", () => {
  assert.equal(
    resolveAiRecruitManualReplyTriggerVisible({
      nodeEnv: "production",
      appEnv: "production"
    }),
    false
  );
});

test("manual reply trigger is visible in test deployments", () => {
  assert.equal(
    resolveAiRecruitManualReplyTriggerVisible({
      nodeEnv: "production",
      appEnv: "qa2"
    }),
    true
  );
});

test("manual reply trigger accepts an explicit environment override", () => {
  assert.equal(
    resolveAiRecruitManualReplyTriggerVisible({
      nodeEnv: "production",
      appEnv: "production",
      configuredFlag: "true"
    }),
    true
  );
  assert.equal(
    resolveAiRecruitManualReplyTriggerVisible({
      nodeEnv: "development",
      appEnv: "test",
      configuredFlag: "false"
    }),
    false
  );
});
