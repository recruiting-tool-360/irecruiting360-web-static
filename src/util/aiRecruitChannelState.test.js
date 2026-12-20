import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAiRecruitChannelStatePayload,
  currentBusinessDate
} from "./aiRecruitChannelStatePayload.js";

import { normalizeBossJob } from "./automation/bossSnapshotNormalizer.js";

const session = {
  clientSessionId: "session-1",
  sessionEpoch: 3
};

test("reports open BOSS jobs with status 0 or 2 in channel-state", () => {
  const jobs = [0, 1, "2", 3, 99].map((jobStatus) =>
    normalizeBossJob({ encryptJobId: `job-${jobStatus}`, jobStatus })
  );
  const payload = buildAiRecruitChannelStatePayload({
    session,
    channelLoginState: "LOGGED_IN",
    channelStateVersion: 1,
    jobSnapshotVersion: 1,
    snapshot: { account: {}, jobs }
  });
  assert.deepEqual(payload.snapshot.jobs.map((job) => job.externalJobId), ["job-0", "job-2"]);
});

test("builds a full BOSS snapshot without raw sensitive URLs", () => {
  const payload = buildAiRecruitChannelStatePayload({
    session,
    channelLoginState: "LOGGED_IN",
    channelStateVersion: 100,
    jobSnapshotVersion: 200,
    occurredAt: "2026-11-23T02:00:00.000Z",
    snapshot: {
      adapterVersion: "1.0.0-local",
      extSchemaVersion: 1,
      account: {
        externalUserId: "658444611",
        displayName: "招聘负责人",
        externalCompanyId: "34716316",
        externalCompanyName: "测试公司",
        brandId: "19829142",
        brandName: "测试品牌",
        userTitle: "招聘者",
        rightsH5Url: "must-not-survive"
      },
      accountPrivileges: {
        view: {
          used: 3,
          total: 20,
          remaining: 17
        },
        onlineCompetitiveJobs: {
          used: 3,
          total: 3,
          remaining: 0
        },
        communicationQuotaTotal: 10,
        communicationQuotaUsed: 2,
        communicationQuotaRemaining: 8,
        quotaConfidence: "EXACT",
        capturedAt: 1763863200000
      },
      jobs: [
        {
          externalJobId: "boss-job-1",
          jobName: "产品经理",
          normalizedJobStatus: "OPEN",
          rightsSource: "PURCHASED",
          rawRightsSource: "PURCHASED",
          jobStatus: 0,
          rightsH5Url: "must-not-survive"
        }
      ],
      purchasedJobPrivileges: [
        {
          positionName: "竞招职位-产品经理",
          jobPriceTypeDescList: ["基础版"],
          jobDayUsedPrivilegeList: [
            {
              privilegeDesc: "今日消耗查看权益",
              privilegeCount: 20,
              privilegeUsedCount: 3,
              privilegeRemainingCount: 17,
              iconClass: "icon_view"
            },
            {
              privilegeDesc: "今日消耗沟通权益",
              privilegeCount: 5,
              privilegeUsedCount: 1,
              privilegeRemainingCount: 4,
              iconClass: "icon_vip_meirigoutongzongliang"
            }
          ]
        }
      ]
    }
  });

  assert.equal(payload.channelStateVersion, 100);
  assert.equal("jobSnapshotVersion" in payload, false);
  assert.equal("channelJobSnapshotId" in payload.snapshot.jobs[0], false);
  assert.equal(payload.clientSessionId, "session-1");
  assert.equal(payload.channelLoginState, "LOGGED_IN");
  assert.equal(payload.snapshot.account.communicationQuotaTotal, 10);
  assert.deepEqual(
    payload.snapshot.account.channelExt.boss.accountPrivileges.viewQuota,
    { usedCount: 3, totalCount: 20, remainingCount: 17 }
  );
  assert.deepEqual(
    payload.snapshot.account.channelExt.boss.accountPrivileges.onlineCompetitiveJobQuota,
    { usedCount: 3, totalCount: 3, remainingCount: 0 }
  );
  assert.equal(payload.snapshot.jobs.length, 1);
  assert.equal(payload.snapshot.jobs[0].jobPrivilegeCount, 5);
  assert.equal(payload.snapshot.jobs[0].channelRemainingCount, 4);
  assert.deepEqual(payload.snapshot.jobs[0].channelExt.boss.viewQuota, {
    usedCount: 3,
    totalCount: 20,
    remainingCount: 17
  });
  assert.equal(JSON.stringify(payload).includes("must-not-survive"), false);
});

test("unknown quota is normalized to zero", () => {
  const payload = buildAiRecruitChannelStatePayload({
    session,
    channelLoginState: "LOGGED_IN",
    channelStateVersion: 101,
    jobSnapshotVersion: 201,
    snapshot: {
      account: {
        externalUserId: "u1",
        externalCompanyId: "c1"
      },
      accountPrivileges: { capturedAt: Date.now() },
      jobs: []
    }
  });

  assert.equal(payload.snapshot.account.communicationQuotaTotal, 0);
  assert.equal(payload.snapshot.account.communicationQuotaUsed, 0);
  assert.equal(payload.snapshot.account.communicationQuotaRemaining, 0);
});

test("channel-state only sends open jobs", () => {
  const payload = buildAiRecruitChannelStatePayload({
    session,
    channelLoginState: "LOGGED_IN",
    channelStateVersion: 104,
    jobSnapshotVersion: 204,
    snapshot: {
      account: {
        externalUserId: "u1",
        externalCompanyId: "c1"
      },
      accountPrivileges: { capturedAt: Date.now() },
      jobs: [
        {
          externalJobId: "open-job",
          jobName: "开放职位",
          normalizedJobStatus: "OPEN",
          rightsSource: "ACCOUNT_POOL"
        },
        {
          externalJobId: "closed-job",
          jobName: "关闭职位",
          normalizedJobStatus: "NOT_OPEN",
          rightsSource: "UNKNOWN"
        },
        {
          externalJobId: "unknown-job",
          jobName: "未知状态职位",
          normalizedJobStatus: "UNKNOWN",
          rightsSource: "UNKNOWN"
        }
      ]
    }
  });

  assert.deepEqual(
    payload.snapshot.jobs.map((job) => job.externalJobId),
    ["open-job"]
  );
  assert.equal(JSON.stringify(payload).includes("closed-job"), false);
  assert.equal(JSON.stringify(payload).includes("unknown-job"), false);
});

test("empty full snapshot leaves version allocation to server", () => {
  const payload = buildAiRecruitChannelStatePayload({
    session, channelLoginState: "LOGGED_IN", channelStateVersion: 104,
    snapshot: { account: {}, jobs: [] }
  });
  assert.deepEqual(payload.snapshot.jobs, []);
  assert.equal("jobSnapshotVersion" in payload, false);
});

test("logout event does not carry an old snapshot", () => {
  const payload = buildAiRecruitChannelStatePayload({
    session,
    channelLoginState: "NOT_LOGGED_IN",
    channelStateVersion: 102
  });

  assert.deepEqual(payload, {
    clientSessionId: "session-1",
    sessionEpoch: 3,
    channelStateVersion: 102,
    channelCode: "BOSS",
    channelLoginState: "NOT_LOGGED_IN",
    occurredAt: payload.occurredAt
  });
});

test("uses the Asia/Shanghai business date", () => {
  assert.equal(currentBusinessDate(new Date("2026-11-22T16:30:00.000Z")), "2026-11-23");
});

test("fails closed for an unsupported adapter version", () => {
  assert.throws(
    () =>
      buildAiRecruitChannelStatePayload({
        session,
        channelLoginState: "LOGGED_IN",
        channelStateVersion: 103,
        jobSnapshotVersion: 203,
        snapshot: {
          adapterVersion: "2.0.0",
          extSchemaVersion: 1,
          account: {
            externalUserId: "u1",
            externalCompanyId: "c1",
          },
          accountPrivileges: { capturedAt: Date.now() },
          jobs: [],
        },
      }),
    (error) => error.code === "ADAPTER_VERSION_UNSUPPORTED"
  );
});
