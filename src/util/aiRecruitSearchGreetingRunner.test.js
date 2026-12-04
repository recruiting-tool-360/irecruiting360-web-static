import test from "node:test";
import assert from "node:assert/strict";

import { runAiRecruitSearchGreetingLoop } from "./aiRecruitSearchGreetingRunner.js";

const candidate = {
  encryptGeekId: "geek-1",
  candidateRef: "uniq-1"
};

const allowQuota = async () => ({
  allowed: true,
  aiUsedCount: 0,
  effectiveRemainingCount: 5
});

test("FILTER_ONLY skips all greeting actions", async () => {
  let greeted = false;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [candidate],
    collectResult: { collectedGeekIds: ["geek-1"] },
    executionContext: { filterMode: "FILTER_ONLY" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => {
      greeted = true;
      return { ok: true };
    },
    reportResult: async () => ({ ok: true })
  });

  assert.equal(result.skipped, true);
  assert.equal(greeted, false);
});

test("collection failure is reported and does not block the next candidate", async () => {
  const reports = [];
  let greetCount = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [
      { encryptGeekId: "geek-failed", candidateRef: "uniq-failed" },
      candidate
    ],
    collectResult: {
      collectedGeekIds: ["geek-1"],
      errors: [{ geekId: "geek-failed", errorCode: "COLLECT_FAILED" }]
    },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: true };
    },
    reportResult: async (payload) => {
      reports.push(payload);
      return { ok: true };
    },
    onGreetingSuccess: () => ({ remaining: 5 })
  });

  assert.equal(result.collectionFailed, 1);
  assert.equal(result.succeeded, 1);
  assert.equal(greetCount, 1);
  assert.equal(reports[0].status, "FAILED");
  assert.equal(reports[1].status, "SUCCESS");
});

test("greeting click failure continues and success consumes the frozen quota", async () => {
  const first = { encryptGeekId: "geek-failed", candidateRef: "uniq-failed" };
  const reports = [];
  let usageUpdates = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [first, candidate],
    collectResult: {
      collectedGeekIds: ["geek-failed", "geek-1"]
    },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async (item) => ({
      ok: item.candidateRef === "uniq-1",
      code: item.candidateRef === "uniq-1" ? null : "GREET_CLICK_FAILED"
    }),
    reportResult: async (payload) => {
      reports.push(payload);
      return { ok: true };
    },
    onGreetingSuccess: () => {
      usageUpdates += 1;
      return { remaining: 4 };
    }
  });

  assert.equal(result.failed, 1);
  assert.equal(result.succeeded, 1);
  assert.equal(usageUpdates, 1);
  assert.deepEqual(
    reports.map((item) => item.status),
    ["FAILED", "SUCCESS"]
  );
});

test("successful BOSS click stops task if result reporting fails", async () => {
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [candidate],
    collectResult: { collectedGeekIds: ["geek-1"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => ({ ok: true }),
    reportResult: async () => ({
      ok: false,
      error: new Error("network")
    }),
    onGreetingSuccess: () => ({ remaining: 2 })
  });

  assert.equal(result.succeeded, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "GREETING_RESULT_REPORT_FAILED");
});

test("success that exhausts quota stops before the next candidate", async () => {
  let greetCount = 0;
  let guardChecks = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [
      candidate,
      { encryptGeekId: "geek-2", candidateRef: "uniq-2" }
    ],
    collectResult: { collectedGeekIds: ["geek-1", "geek-2"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: true };
    },
    reportResult: async () => ({ ok: true }),
    onGreetingSuccess: () => ({ remaining: 0 }),
    evaluateGuard: () => {
      guardChecks += 1;
      return guardChecks === 1
        ? { canContinue: true, code: null, message: "" }
        : {
            canContinue: false,
            code: "AI_COMMUNICATION_LIMIT_REACHED",
            message: "quota exhausted"
          };
    }
  });

  assert.equal(greetCount, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "AI_COMMUNICATION_LIMIT_REACHED");
});

test("entitlement exhaustion stops immediately and is reported before the next candidate", async () => {
  let greetCount = 0;
  const reports = [];
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [
      candidate,
      { encryptGeekId: "geek-2", candidateRef: "uniq-2" }
    ],
    collectResult: { collectedGeekIds: ["geek-1", "geek-2"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => {
      greetCount += 1;
      return {
        ok: false,
        code: "BOSS_ENTITLEMENT_REQUIRED",
        message: "BOSS直聘沟通权益不足"
      };
    },
    reportResult: async (payload) => {
      reports.push(payload);
      return { ok: true };
    }
  });

  assert.equal(greetCount, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "BOSS_ENTITLEMENT_REQUIRED");
  assert.deepEqual(
    reports.map((item) => item.status),
    ["FAILED"]
  );
});

test("BOSS login expiry interrupts the greeting loop", async () => {
  let greetCount = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [
      candidate,
      { encryptGeekId: "geek-2", candidateRef: "uniq-2" }
    ],
    collectResult: { collectedGeekIds: ["geek-1", "geek-2"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: allowQuota,
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: false, code: "LOGIN_EXPIRED", message: "BOSS 登录已失效" };
    },
    reportResult: async () => ({ ok: true })
  });

  assert.equal(greetCount, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "LOGIN_EXPIRED");
});

test("server quota rejection prevents the BOSS greeting click", async () => {
  let greetCount = 0;
  let reportCount = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [candidate],
    collectResult: { collectedGeekIds: ["geek-1"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: async () => ({
      allowed: false,
      reasonCode: "AI_COMMUNICATION_LIMIT_REACHED",
      reasonMessage: "当前职位的 AI 沟通上限已用尽"
    }),
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: true };
    },
    reportResult: async () => {
      reportCount += 1;
      return { ok: true };
    }
  });

  assert.equal(greetCount, 0);
  assert.equal(reportCount, 0);
  assert.equal(result.quotaBlocked, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "AI_COMMUNICATION_LIMIT_REACHED");
});

test("already communicated candidate is skipped and the next candidate continues", async () => {
  const checks = [];
  let greetCount = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [
      candidate,
      { encryptGeekId: "geek-2", candidateRef: "uniq-2" }
    ],
    collectResult: { collectedGeekIds: ["geek-1", "geek-2"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: async (item) => {
      checks.push(item.candidateRef);
      return item.candidateRef === "uniq-1"
        ? { allowed: false, reasonCode: "ALREADY_COMMUNICATED" }
        : { allowed: true, aiUsedCount: 1, effectiveRemainingCount: 4 };
    },
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: true };
    },
    reportResult: async () => ({ ok: true }),
    onGreetingSuccess: () => ({ remaining: 3 })
  });

  assert.deepEqual(checks, ["uniq-1", "uniq-2"]);
  assert.equal(greetCount, 1);
  assert.equal(result.alreadyCommunicated, 1);
  assert.equal(result.succeeded, 1);
  assert.equal(result.stopped, false);
});

test("quota check failure fails closed without clicking BOSS greeting", async () => {
  let greetCount = 0;
  const result = await runAiRecruitSearchGreetingLoop({
    candidates: [candidate],
    collectResult: { collectedGeekIds: ["geek-1"] },
    executionContext: { filterMode: "FILTER_AND_GREET" },
    checkGreetingQuota: async () => {
      throw new Error("network unavailable");
    },
    greetCandidate: async () => {
      greetCount += 1;
      return { ok: true };
    },
    reportResult: async () => ({ ok: true })
  });

  assert.equal(greetCount, 0);
  assert.equal(result.quotaCheckFailed, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.stopReason.code, "GREETING_QUOTA_CHECK_FAILED");
});
