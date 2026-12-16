import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBossPageReadyProbeScript,
  getBossSnapshotStageSkipReason,
  isBossPageReadySnapshot,
  resolveBossSnapshotTimeouts,
} from "./automation/bossSnapshotCollector.js";

test("BOSS snapshot timeouts separate page, API and total budgets", () => {
  assert.deepEqual(resolveBossSnapshotTimeouts(), {
    pageReadyTimeoutMs: 45000,
    apiTimeoutMs: 30000,
    totalTimeoutMs: 180000,
  });
  assert.deepEqual(
    resolveBossSnapshotTimeouts({
      pageReadyTimeoutMs: "52000",
      timeoutMs: "36000",
      totalTimeoutMs: "240000",
    }),
    {
      pageReadyTimeoutMs: 52000,
      apiTimeoutMs: 36000,
      totalTimeoutMs: 240000,
    }
  );
  assert.deepEqual(
    resolveBossSnapshotTimeouts({
      pageReadyTimeoutMs: 1,
      timeoutMs: 1,
      totalTimeoutMs: 1,
    }),
    {
      pageReadyTimeoutMs: 5000,
      apiTimeoutMs: 3000,
      totalTimeoutMs: 10000,
    }
  );
  assert.deepEqual(
    resolveBossSnapshotTimeouts({
      pageReadyTimeoutMs: null,
      timeoutMs: "",
      totalTimeoutMs: undefined,
    }),
    {
      pageReadyTimeoutMs: 45000,
      apiTimeoutMs: 30000,
      totalTimeoutMs: 180000,
    }
  );
});

test("BOSS page ready requires expected route, parsed document and selectors", () => {
  const ready = {
    tabUrl: "https://www.zhipin.com/web/chat/user-center?from=test",
    documentUrl: "https://www.zhipin.com/web/chat/user-center?from=test",
    expectedPaths: "/web/chat/user-center",
    readyState: "complete",
    hasBody: true,
    selectorResults: [true, true],
  };
  assert.equal(isBossPageReadySnapshot(ready), true);
  assert.equal(
    isBossPageReadySnapshot({ ...ready, readyState: "loading" }),
    false
  );
  assert.equal(
    isBossPageReadySnapshot({ ...ready, hasBody: false }),
    false
  );
  assert.equal(
    isBossPageReadySnapshot({
      ...ready,
      tabUrl: "https://www.zhipin.com/web/chat/job/list",
    }),
    false
  );
  assert.equal(
    isBossPageReadySnapshot({
      ...ready,
      documentUrl: "https://www.zhipin.com/web/chat/job/list",
    }),
    false
  );
  assert.equal(
    isBossPageReadySnapshot({ ...ready, selectorResults: [true, false] }),
    false
  );
});

test("required BOSS stages stop rights collection when account or jobs fail", () => {
  assert.equal(
    getBossSnapshotStageSkipReason("jobs", {
      account: { ok: false },
    }),
    "account_stage_failed"
  );
  assert.equal(
    getBossSnapshotStageSkipReason("purchasedJobPrivileges", {
      account: { ok: true },
      jobs: { ok: false },
    }),
    "jobs_stage_failed"
  );
  assert.equal(
    getBossSnapshotStageSkipReason("accountPrivileges", {
      account: { ok: true },
      jobs: { ok: true, value: { complete: false } },
    }),
    "jobs_incomplete"
  );
  assert.equal(
    getBossSnapshotStageSkipReason("accountPrivileges", {
      account: { ok: true },
      jobs: { ok: true, value: { complete: true } },
    }),
    ""
  );
});

test("occluded account center allows jobs and independent account rights before the final account check", () => {
  const deferred = { accountDeferred: true, account: { ok: false }, jobs: { ok: false } };
  assert.equal(getBossSnapshotStageSkipReason("jobs", deferred), "");
  assert.equal(getBossSnapshotStageSkipReason("accountPrivileges", deferred), "");
  assert.equal(getBossSnapshotStageSkipReason("purchasedJobPrivileges", deferred), "jobs_stage_failed");
});

test("BOSS page ready probe keeps selectors safe and bounded", () => {
  const script = buildBossPageReadyProbeScript({
    readySelectors: [
      "#header",
      "",
      null,
      ".job-list",
      "#main",
      "#extra",
      "#last",
      "#not-included",
    ],
  });
  assert.match(script, /"#header"/);
  assert.match(script, /"\.job-list"/);
  assert.doesNotMatch(script, /"#not-included"/);
});
