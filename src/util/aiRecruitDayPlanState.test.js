import test from "node:test";
import assert from "node:assert/strict";

import { applyAiRecruitDayPlanEvent } from "./aiRecruitDayPlanState.js";

test("day plan snapshot establishes a versioned baseline", () => {
  const result = applyAiRecruitDayPlanEvent(null, {
    commandType: "DAY_PLAN_SNAPSHOT",
    dayPlanId: "day-1",
    planVersion: 3,
    status: "SEARCHING"
  });
  assert.equal(result.applied, true);
  assert.equal(result.plan.planVersion, 3);
});

test("day plan changes apply only when planVersion increases", () => {
  const current = {
    dayPlanId: "day-1",
    planVersion: 3,
    status: "SEARCHING"
  };
  const newer = applyAiRecruitDayPlanEvent(current, {
    commandType: "DAY_PLAN_CHANGED",
    dayPlanId: "day-1",
    planVersion: 4,
    status: "REPLY_WAITING"
  });
  assert.equal(newer.applied, true);
  assert.equal(newer.plan.status, "REPLY_WAITING");

  const duplicate = applyAiRecruitDayPlanEvent(current, {
    commandType: "DAY_PLAN_CHANGED",
    dayPlanId: "day-1",
    planVersion: 3,
    status: "COMPLETED"
  });
  assert.equal(duplicate.applied, false);
  assert.equal(duplicate.reason, "STALE_VERSION");
  assert.equal(duplicate.plan.status, "SEARCHING");
});

test("an older snapshot does not overwrite a newer local plan", () => {
  const result = applyAiRecruitDayPlanEvent(
    { dayPlanId: "day-1", planVersion: 5, status: "REPLY_RUNNING" },
    {
      commandType: "DAY_PLAN_SNAPSHOT",
      dayPlanId: "day-1",
      planVersion: 4,
      status: "SEARCHING"
    }
  );
  assert.equal(result.applied, false);
  assert.equal(result.plan.status, "REPLY_RUNNING");
});

test("unavailable clears the plan and versionless changes fail closed", () => {
  const unavailable = applyAiRecruitDayPlanEvent(
    { dayPlanId: "day-1", planVersion: 3 },
    { commandType: "DAY_PLAN_UNAVAILABLE", errorCode: "DAY_PLAN_CREATE_FAILED" }
  );
  assert.equal(unavailable.applied, true);
  assert.equal(unavailable.plan, null);

  const invalid = applyAiRecruitDayPlanEvent(
    { dayPlanId: "day-1", planVersion: 3 },
    { commandType: "DAY_PLAN_CHANGED", dayPlanId: "day-1", status: "COMPLETED" }
  );
  assert.equal(invalid.applied, false);
  assert.equal(invalid.reason, "INVALID_VERSION");
});
