import test from "node:test";
import assert from "node:assert/strict";

import { reportAiRecruitActionResultWithRetry } from "./aiRecruitActionResultReport.js";

const payload = Object.freeze({
  taskId: "task-1",
  idempotencyKey: "SEARCH:task-1:channel-1:candidate-1:GREETING"
});

test("action result report succeeds without retry", async () => {
  const attempts = [];
  const result = await reportAiRecruitActionResultWithRetry({
    payload,
    submit: async (submitted) => {
      attempts.push(submitted);
      return { success: "success" };
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.attempts, 1);
  assert.deepEqual(attempts, [payload]);
});

test("action result report retries the same idempotent payload after network failure", async () => {
  const attempts = [];
  const delays = [];
  const result = await reportAiRecruitActionResultWithRetry({
    payload,
    retryDelaysMs: [25, 50],
    sleep: async (delayMs) => delays.push(delayMs),
    submit: async (submitted) => {
      attempts.push(submitted);
      if (attempts.length < 3) throw new Error("network unavailable");
      return { success: "success" };
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.attempts, 3);
  assert.deepEqual(delays, [25, 50]);
  assert.equal(attempts.every((item) => item === payload), true);
});

test("action result report stops after all retries fail", async () => {
  let attempts = 0;
  const result = await reportAiRecruitActionResultWithRetry({
    payload,
    retryDelaysMs: [0, 0],
    sleep: async () => {},
    submit: async () => {
      attempts += 1;
      return { success: "fail", errorMessage: "server busy" };
    }
  });

  assert.equal(attempts, 3);
  assert.equal(result.ok, false);
  assert.equal(result.attempts, 3);
  assert.match(result.error.message, /server busy/);
});
