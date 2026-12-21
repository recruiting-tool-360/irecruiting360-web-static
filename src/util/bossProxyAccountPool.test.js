import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeBossJobs, normalizeBossAccountPrivilegesResponse,
  normalizeBossJobPageResponse
} from "./automation/bossSnapshotNormalizer.js";
import { findBossPurchasedJobTargets } from "./automation/bossSnapshotCollector.js";
import { buildAiRecruitChannelStatePayload } from "./aiRecruitChannelStatePayload.js";
import { beginJobDiagnostics, clearJobDiagnostics, getOpenJobRows, jobDiagnosticInfo } from "./bossJobDiagnostics.js";

import { isBossJobOpen } from "./bossSearchFilters.js";

const proxy = { jobStatus: 0, proxyJob: 1, proxyType: 1, viewRightsUrl: null };
const link = path => "https://example.org/?h5url=" + encodeURIComponent("https://example.org" + path);

function privileges(view = {}, communication = { used: "0个", limit: "共70个" }) {
  return normalizeBossAccountPrivilegesResponse({ zpData: {
    currentPrivilegeUsed: { privileges: [
      { countType: 1, used: "4个", ...view },
      { countType: 2, ...communication }
    ] }
  } });
}

function collect(rows, options = {}) {
  const data = rows.map((row, i) => ({ encryptJobId: String(i), ...proxy, ...row }));
  return normalizeBossJobPageResponse({ zpData: { data } }, options).jobs;
}

function snapshot(jobs, accountPrivileges) {
  return buildAiRecruitChannelStatePayload({
    channelLoginState: "LOGGED_IN", jobSnapshotVersion: 1,
    snapshot: {
      account: { externalCompanyId: "test", externalUserId: "test" },
      jobs, accountPrivileges,
      purchasedJobPrivileges: [{
        positionName: "同名职位", communicationPrivilege: { privilegeCount: 99 }
      }]
    }
  }).snapshot;
}

test("完整采集后代理职位使用本次账号权益，诊断和渠道上报保留原始 UNKNOWN", t => {
  t.after(clearJobDiagnostics);
  const batch = beginJobDiagnostics(123, true);
  const jobs = collect([
    { jobName: "同名职位" },
    { jobStatus: "2", proxyJob: "1", proxyType: "1", viewRightsUrl: "" },
    { jobName: "同名职位", viewRightsUrl: link("/vip/paid_rights_use") },
    { viewRightsUrl: link("/vip/privilege/boss") }
  ], { onOpenJob: batch.capture });
  const account = privileges({ limit: "不限" });
  assert.deepEqual(findBossPurchasedJobTargets(jobs).map(job => job.externalJobId), ["2"]);
  batch.finish(jobs, true);
  const rows = getOpenJobRows(jobDiagnosticInfo.value);
  assert.deepEqual(rows.map(row => row.reason), [
    "VIEW_RIGHTS_URL_MISSING", "VIEW_RIGHTS_URL_MISSING", "PURCHASED", "ACCOUNT_POOL"
  ]);
  assert.equal(rows[0].raw.viewRightsUrl, null);
  assert.equal(rows[0].rawRightsSource, "UNKNOWN");
  const payload = snapshot(jobs, account);
  assert.equal(payload.account.communicationQuotaRemaining, 70);
  assert.equal(payload.account.quotaConfidence, "EXACT");
  assert.deepEqual(payload.jobs.map(job => job.rightsSource),
    ["ACCOUNT_POOL", "ACCOUNT_POOL", "PURCHASED", "ACCOUNT_POOL"]);
  assert.equal(payload.jobs[0].channelExt.boss.proxyAccountPool, undefined);
  assert.equal(payload.jobs[0].channelExt.boss.rawRightsSource, "UNKNOWN");
  assert.equal(payload.jobs[0].jobPrivilegeCount, null);
  assert.equal(payload.jobs[2].jobPrivilegeCount, 99);
  assert.equal(payload.jobs[3].channelExt.boss.rawRightsSource, "VIP_CREATED");
  assert.equal(payload.jobs[3].channelExt.boss.proxyAccountPool, undefined);
});

test("开放中整页优先于原始状态，旧布局仅上报 0/2", () => {
  const rows = [0, "2", 1, 3, undefined].map(jobStatus => ({ jobStatus }));
  const open = collect(rows, { openJobsOnly: true });
  assert.ok(open.every(job => job.normalizedJobStatus === "OPEN" && isBossJobOpen(job)));
  assert.deepEqual(snapshot(open, privileges()).jobs.map(job => job.channelExt.boss.rawJobStatus),
    [0, "2", 1, 3, null]);
  const legacy = collect(rows);
  assert.deepEqual(legacy.filter(isBossJobOpen).map(job => job.jobStatus), [0, "2"]);
  assert.equal(snapshot(legacy, privileges()).jobs.length, 2);
});

test("普通、代理、畸形 URL 和新路径默认账号池，关闭职位保持未知", () => {
  const jobs = collect([
    { proxyJob: 0, proxyType: 0 }, { proxyType: 0 }, { proxyJob: 0 },
    { viewRightsUrl: "invalid" }, { viewRightsUrl: link("/unexpected") }, { jobStatus: 1 }
  ]);
  assert.ok(jobs.slice(0, -1).every(job => job.rightsSource === "ACCOUNT_POOL" && job.rawRightsSource === "UNKNOWN"));
  assert.equal(jobs.at(-1).rightsSource, "UNKNOWN");
});

test("账号池归属不依赖额度，分页替换使用新行且不增加可用量", () => {
  const jobs = collect([{ viewRightsUrl: link("/vip/paid_rights_use") }]);
  const replaced = mergeBossJobs(jobs, collect([{ proxyJob: 0 }])).jobs;
  assert.equal(replaced[0].rightsSource, "ACCOUNT_POOL");
  assert.equal(findBossPurchasedJobTargets(replaced).length, 0);
  const unknown = snapshot(replaced, privileges({}, {}));
  assert.equal(unknown.account.quotaConfidence, "UNKNOWN");
  assert.equal(unknown.jobs[0].rightsSource, "ACCOUNT_POOL");
  const zero = privileges({}, { used: "0", limit: "0" });
  assert.equal(snapshot(replaced, zero).account.communicationQuotaRemaining, 0);
});

test("查看权益仅在明确不限时标记，零、缺失与数字保持区分", () => {
  const view = fields => snapshot([], privileges(fields)).account.channelExt.boss.accountPrivileges.viewQuota;
  for (const fields of [{ limit: "不限" }, { usedCount: "4个（不限）" }]) {
    assert.deepEqual(view(fields), { usedCount: 4, unlimited: true, totalCount: null, remainingCount: null });
  }
  assert.deepEqual(view({ limit: "共0个" }), { usedCount: 4, totalCount: 0, remainingCount: 0 });
  assert.deepEqual(view({}), { usedCount: 4, totalCount: null, remainingCount: null });
  assert.deepEqual(view({ limit: "共20个" }), { usedCount: 4, totalCount: 20, remainingCount: 16 });
});
