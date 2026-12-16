import test from "node:test";
import assert from "node:assert/strict";

import {
  canReportBossFullSnapshot,
  createSnapshotReporter,
  shouldRunBossBusinessDayRefresh,
  shouldReportBossLogout,
  shouldReportBossSnapshot
} from "./aiRecruitChannelSyncPolicy.js";

test("does not report channel-state for logged-in BOSS before collection", () => {
  assert.equal(
    shouldReportBossLogout({ hasSession: true, login: true }),
    false
  );
  assert.equal(
    shouldReportBossSnapshot({
      hasSession: true,
      login: true,
      collecting: false,
      snapshotContextReady: false,
      canReportFullSnapshot: false
    }),
    false
  );
});

test("reports logout even though no channel identity is available", () => {
  assert.equal(
    shouldReportBossLogout({ hasSession: true, login: false }),
    true
  );
  assert.equal(
    shouldReportBossLogout({ hasSession: false, login: false }),
    false
  );
});

test("reports a BOSS snapshot only after the current login cycle is complete", () => {
  const completeSnapshot = {
    hasSession: true,
    login: true,
    collecting: false,
    snapshotContextReady: true,
    canReportFullSnapshot: true
  };
  assert.equal(shouldReportBossSnapshot(completeSnapshot), true);
  assert.equal(
    shouldReportBossSnapshot({ ...completeSnapshot, collecting: true }),
    false
  );
  assert.equal(
    shouldReportBossSnapshot({
      ...completeSnapshot,
      snapshotContextReady: false
    }),
    false
  );
  assert.equal(
    shouldReportBossSnapshot({
      ...completeSnapshot,
      canReportFullSnapshot: false
    }),
    false
  );
});

test("rejects partial or incomplete BOSS snapshots from full channel-state sync", () => {
  const completeSnapshot = {
    login: true,
    account: {
      externalUserId: "boss-user-1",
      externalCompanyId: "boss-company-1"
    },
    jobsComplete: true,
    accountPrivileges: { capturedAt: 100 },
    jobList: [],
    snapshotStatus: "SUCCESS"
  };

  assert.equal(canReportBossFullSnapshot(completeSnapshot), true);
  assert.equal(
    canReportBossFullSnapshot({
      ...completeSnapshot,
      snapshotStatus: "PARTIAL"
    }),
    false
  );
  assert.equal(
    canReportBossFullSnapshot({
      ...completeSnapshot,
      jobsComplete: false
    }),
    false
  );
  assert.equal(
    canReportBossFullSnapshot({
      ...completeSnapshot,
      accountPrivileges: null
    }),
    false
  );
});

test("runs one business-day refresh only for the active day and ready session", () => {
  const ready = {
    dueBusinessDate: "2026-11-29",
    currentBusinessDate: "2026-11-29",
    hasSession: true,
    login: true,
    collecting: false,
    stopped: false
  };
  assert.equal(shouldRunBossBusinessDayRefresh(ready), true);
  assert.equal(
    shouldRunBossBusinessDayRefresh({ ...ready, currentBusinessDate: "2026-11-30" }),
    false
  );
  assert.equal(shouldRunBossBusinessDayRefresh({ ...ready, collecting: true }), false);
  assert.equal(shouldRunBossBusinessDayRefresh({ ...ready, login: false }), false);
});

test("queued notifications send each confirmed session snapshot once and allow retries", async () => {
  const reporter = createSnapshotReporter();
  const sent = [];
  const report = key => reporter.send(key, async () => { sent.push(key); return {}; });
  await assert.rejects(reporter.send("session1/snapshot1", async () => { throw Error("timeout"); }));
  await report("session1/snapshot1");
  await report("session1/snapshot1");
  await report("session2/snapshot1");
  await report("session2/snapshot2");
  reporter.reset();
  await report("session2/snapshot2");
  assert.deepEqual(sent, ["session1/snapshot1", "session2/snapshot1", "session2/snapshot2", "session2/snapshot2"]);
});
