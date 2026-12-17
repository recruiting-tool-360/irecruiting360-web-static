import test from "node:test";
import assert from "node:assert/strict";
import {
  applyBossProxyAccountPool, mergeBossJobs, normalizeBossAccountPrivilegesResponse,
  normalizeBossJobPageResponse
} from "./automation/bossSnapshotNormalizer.js";
import { findBossPurchasedJobTargets } from "./automation/bossSnapshotCollector.js";
import { buildAiRecruitChannelStatePayload } from "./aiRecruitChannelStatePayload.js";
import { beginJobDiagnostics, clearJobDiagnostics, getOpenJobRows, jobDiagnosticInfo } from "./bossJobDiagnostics.js";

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

function collect(rows, proxyJobs, onOpenJob) {
  const data = rows.map((row, i) => ({ encryptJobId: String(i), ...proxy, ...row }));
  return normalizeBossJobPageResponse({ zpData: { data } }, { proxyJobs, onOpenJob }).jobs;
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
  const proxyJobs = new WeakSet();
  const jobs = collect([
    { jobName: "同名职位" },
    { jobStatus: "2", proxyJob: "1", proxyType: "1", viewRightsUrl: "" },
    { jobName: "同名职位", viewRightsUrl: link("/vip/paid_rights_use") },
    { viewRightsUrl: link("/vip/privilege/boss") }
  ], proxyJobs, batch.capture);
  const account = privileges({ limit: "不限" });
  applyBossProxyAccountPool(jobs, proxyJobs, account);
  assert.deepEqual(findBossPurchasedJobTargets(jobs).map(job => job.externalJobId), ["2"]);
  batch.finish(jobs, true);
  const rows = getOpenJobRows(jobDiagnosticInfo.value);
  assert.deepEqual(rows.map(row => row.reason), [
    "PROXY_JOB_ACCOUNT_POOL_FALLBACK", "PROXY_JOB_ACCOUNT_POOL_FALLBACK", "PURCHASED", "ACCOUNT_POOL"
  ]);
  assert.equal(rows[0].raw.viewRightsUrl, null);
  assert.equal(rows[0].rawRightsSource, "UNKNOWN");
  const payload = snapshot(jobs, account);
  assert.equal(payload.account.communicationQuotaRemaining, 70);
  assert.equal(payload.account.quotaConfidence, "EXACT");
  assert.deepEqual(payload.jobs.map(job => job.rightsSource),
    ["ACCOUNT_POOL", "ACCOUNT_POOL", "PURCHASED", "ACCOUNT_POOL"]);
  assert.equal(payload.jobs[0].channelExt.boss.proxyAccountPool, true);
  assert.equal(payload.jobs[0].channelExt.boss.rawRightsSource, "UNKNOWN");
  assert.equal(payload.jobs[0].jobPrivilegeCount, null);
  assert.equal(payload.jobs[2].jobPrivilegeCount, 99);
  assert.equal(payload.jobs[3].channelExt.boss.rawRightsSource, "VIP_CREATED");
  assert.equal(payload.jobs[3].channelExt.boss.proxyAccountPool, undefined);
});

test("普通、缺单个标记、关闭、畸形 URL 和新路径均不能推断为账号池", () => {
  const proxyJobs = new WeakSet();
  const jobs = collect([
    { proxyJob: 0, proxyType: 0 }, { proxyType: 0 }, { proxyJob: 0 }, { jobStatus: 1 },
    { viewRightsUrl: "invalid" }, { viewRightsUrl: link("/unexpected") }
  ], proxyJobs);
  applyBossProxyAccountPool(jobs, proxyJobs, privileges());
  assert.ok(jobs.every(job => job.rightsSource === "UNKNOWN" && !job.proxyAccountPool));
});

test("不使用旧账号额度或同 ID 旧行，沟通额度为零时不增加可用量", () => {
  const proxyJobs = new WeakSet();
  const jobs = collect([{}], proxyJobs);
  for (const account of [undefined, privileges({}, {}), privileges({}, { used: "0", limit: "不限" })]) {
    applyBossProxyAccountPool(jobs, proxyJobs, account);
    assert.equal(jobs[0].rightsSource, "UNKNOWN");
  }
  const replaced = mergeBossJobs(jobs, collect([{ proxyJob: 0 }], proxyJobs)).jobs;
  applyBossProxyAccountPool(replaced, proxyJobs, privileges());
  assert.equal(replaced[0].rightsSource, "UNKNOWN");
  const zero = privileges({}, { used: "0", limit: "0" });
  applyBossProxyAccountPool(jobs, proxyJobs, zero);
  assert.equal(jobs[0].rightsSource, "ACCOUNT_POOL");
  assert.equal(snapshot(jobs, zero).account.communicationQuotaRemaining, 0);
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
