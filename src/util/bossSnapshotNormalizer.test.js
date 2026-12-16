import test from "node:test";
import assert from "node:assert/strict";

import {
  BOSS_JOB_STATUS,
  BOSS_RAW_RIGHTS_SOURCE,
  BOSS_RIGHTS_SOURCE,
  BossSnapshotParseError,
  isBossJobListComplete,
  mergeBossJobs,
  normalizeBossAccountPrivilegesResponse,
  normalizeBossAccountResponse,
  normalizeBossJob,
  normalizeBossPurchasedJobPrivilegesResponse,
  parseBossDisplayCount,
  shouldContinueBossJobPagination,
} from "./automation/bossSnapshotNormalizer.js";

function wrapped(zpData) {
  return { code: 0, message: "Success", zpData };
}

function rightsUrl(pathname, uid = "658444611") {
  const h5Url = `https://m.zhipin.com${pathname}?business=9&type=0`;
  const ba = encodeURIComponent(JSON.stringify({ uid }));
  return (
    `bosszp://bosszhipin.pc/openPage?type=openRightH5&h5url=${encodeURIComponent(
      h5Url
    )}` + `&ba=${ba}`
  );
}

test("normalizeBossAccountResponse keeps only whitelisted account fields", () => {
  const account = normalizeBossAccountResponse(
    wrapped({
      userInfo: {
        userId: "658444611",
        showName: "fallback-name",
        userBaseInfo: { id: "658444611", name: "招聘负责人" },
        password: "must-not-survive",
      },
      userExtra: {
        userId: "658444611",
        comId: 34716316,
        brandId: 19829142,
        companyFullName: "上海利唐信息科技有限公司大连分公司",
        title: "招聘者",
        birthday: "must-not-survive",
      },
      brand: { id: 19829142, name: "利唐" },
    }),
    { capturedAt: 100 }
  );

  assert.deepEqual(account, {
    externalUserId: "658444611",
    displayName: "招聘负责人",
    externalCompanyId: "34716316",
    externalCompanyName: "上海利唐信息科技有限公司大连分公司",
    brandId: "19829142",
    brandName: "利唐",
    userTitle: "招聘者",
    capturedAt: 100,
  });
  assert.equal(JSON.stringify(account).includes("password"), false);
});

test("normalizeBossAccountResponse rejects inconsistent account ids", () => {
  assert.throws(
    () =>
      normalizeBossAccountResponse(
        wrapped({
          userInfo: { userId: "658444611", userBaseInfo: { id: "658444611" } },
          userExtra: { userId: "535435066", comId: 34716316 },
        })
      ),
    (error) =>
      error instanceof BossSnapshotParseError &&
      error.code === "ACCOUNT_ID_MISMATCH"
  );
});

test("normalizeBossJob maps open purchased jobs and strips the raw rights url", () => {
  const job = normalizeBossJob(
    {
      encryptJobId: "job-1",
      jobName: "产品经理",
      jobStatus: 0,
      viewRightsUrl: rightsUrl("/mpa/html/vip/paid_rights_use"),
      salaryDesc: "20-30K",
      cityName: "大连",
      experienceName: "3-5年",
      degreeName: "本科",
      jobTypeName: "全职",
      viewCount: 28,
      concatCount: 4,
      interestCount: 0,
      remainDays: 16,
    },
    { externalUserId: "658444611", capturedAt: 200 }
  );

  assert.equal(job.externalJobId, "job-1");
  assert.equal(job.jobName, "产品经理");
  assert.equal(job.normalizedJobStatus, BOSS_JOB_STATUS.OPEN);
  assert.equal(job.rightsSource, BOSS_RIGHTS_SOURCE.PURCHASED);
  assert.equal(job.rawRightsSource, BOSS_RAW_RIGHTS_SOURCE.PURCHASED);
  assert.equal(job.rightsPagePath, "/mpa/html/vip/paid_rights_use");
  assert.equal(job.experienceName, "3-5年");
  assert.equal(job.degreeName, "本科");
  assert.equal(job.jobTypeName, "全职");
  assert.equal(job.viewCount, 28);
  assert.equal(job.contactCount, 4);
  assert.equal(job.interestCount, 0);
  assert.equal(job.remainDays, 16);
  assert.equal("viewRightsUrl" in job, false);
});

test("normalizeBossJob maps an open VIP_CREATED job to ACCOUNT_POOL", () => {
  const job = normalizeBossJob(
    {
      encryptJobId: "job-2",
      jobName: "后端开发工程师",
      jobStatus: 2,
      viewRightsUrl: rightsUrl("/mpa/v3/html/vip/privilege/boss"),
    },
    { externalUserId: "658444611" }
  );

  assert.equal(job.normalizedJobStatus, BOSS_JOB_STATUS.OPEN);
  assert.equal(job.rightsSource, BOSS_RIGHTS_SOURCE.ACCOUNT_POOL);
  assert.equal(job.rawRightsSource, BOSS_RAW_RIGHTS_SOURCE.VIP_CREATED);
  assert.equal(job.rightsPagePath, "/mpa/v3/html/vip/privilege/boss");
});

test("normalizeBossJob keeps unknown status and closed rights safely", () => {
  const job = normalizeBossJob(
    {
      encryptJobId: "job-closed",
      jobName: "后端开发工程师",
      jobStatus: 99,
      viewRightsUrl: rightsUrl("/mpa/v3/html/vip/privilege/boss"),
    },
    { externalUserId: "658444611" }
  );

  assert.equal(job.normalizedJobStatus, BOSS_JOB_STATUS.UNKNOWN);
  assert.equal(job.rightsSource, BOSS_RIGHTS_SOURCE.UNKNOWN);
  assert.equal(job.rawRightsSource, BOSS_RAW_RIGHTS_SOURCE.CLOSED);
});

test("job collection retains rights owners for deferred account validation", () => {
  const rightsAccountIds = new Set();
  normalizeBossJob({
    encryptJobId: "test-job", jobStatus: 0,
    viewRightsUrl: rightsUrl("/mpa/html/vip/paid_rights_use", "12345"),
  }, { rightsAccountIds });
  assert.deepEqual([...rightsAccountIds], ["12345"]);
});

test("normalizeBossJob rejects a rights uid that differs from the captured account", () => {
  assert.throws(
    () =>
      normalizeBossJob(
        {
          encryptJobId: "job-3",
          jobName: "测试工程师",
          jobStatus: 0,
          viewRightsUrl: rightsUrl(
            "/mpa/html/vip/paid_rights_use",
            "535435066"
          ),
        },
        { externalUserId: "658444611" }
      ),
    (error) =>
      error instanceof BossSnapshotParseError &&
      error.code === "RIGHTS_UID_MISMATCH"
  );
});

test("account privilege parsing exposes countType 1/2/4/7 and communication quotas", () => {
  const result = normalizeBossAccountPrivilegesResponse(
    wrapped({
      currentPrivilegeUsed: {
        privileges: [
          {
            countType: 1,
            name: "今日查看权益消耗",
            used: "2个",
            limit: "共20个",
          },
          {
            countType: 2,
            name: "今日沟通权益消耗",
            used: "1个",
            limit: "共3个",
          },
          { countType: 4, name: "在线普通职位", used: "0个", limit: "共26个" },
          { countType: 7, name: "在线竞招职位", used: "4个", limit: "共4个" },
        ],
      },
      otherPrivilegeUsed: {
        privileges: [
          { countType: 0, business: 9, name: "竞招职位", usedCount: "1" },
        ],
      },
      onlineJobCount: 1,
    }),
    { capturedAt: 300 }
  );

  assert.equal(result.view.used, 2);
  assert.equal(result.communication.total, 3);
  assert.equal(result.communicationQuotaRemaining, 2);
  assert.equal(result.onlineNormalJobs.total, 26);
  assert.equal(result.onlineCompetitiveJobs.used, 4);
  assert.equal(result.competitiveJobsOther.usedCountText, "1");
  assert.equal(result.quotaConfidence, "EXACT");
  assert.equal(result.capturedAt, 300);
});

test("purchase job privilege parsing keeps all price and usage rows", () => {
  const jobs = normalizeBossPurchasedJobPrivilegesResponse(
    wrapped({
      jobPrivilegeList: [
        {
          positionName: "产品经理",
          jobStatus: 0,
          jobPriceTypeDescList: ["基础版 2027.01.08 到期"],
          jobDayUsedPrivilegeList: [
            {
              privilegeDesc: "今日消耗查看权益",
              privilegeCount: 20,
              privilegeUsedCount: 4,
              privilegeUnit: "",
              iconClass: "icon_view",
            },
            {
              privilegeDesc: "今日消耗沟通权益",
              privilegeCount: 10,
              privilegeUsedCount: 3,
              privilegeUnit: "次",
              iconClass: "icon_vip_meirigoutongzongliang",
            },
          ],
          jobDetailUrl: "bosszp://job-detail",
        },
      ],
    }),
    { capturedAt: 400 }
  );

  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].normalizedJobStatus, BOSS_JOB_STATUS.OPEN);
  assert.equal(jobs[0].jobPriceTypeDescList[0], "基础版 2027.01.08 到期");
  assert.equal(jobs[0].viewPrivilege.privilegeCount, 20);
  assert.equal(jobs[0].viewPrivilege.privilegeUsedCount, 4);
  assert.equal(jobs[0].viewPrivilege.privilegeRemainingCount, 16);
  assert.equal(jobs[0].communicationPrivilege.privilegeRemainingCount, 7);
  assert.equal(jobs[0].capturedAt, 400);
});

test("job pagination merge deduplicates ids and completeness uses totalSize", () => {
  const page1 = normalizeBossJob({
    encryptJobId: "job-1",
    jobName: "A",
    jobStatus: 0,
  });
  const page1Updated = normalizeBossJob({
    encryptJobId: "job-1",
    jobName: "A2",
    jobStatus: 0,
  });
  const page2 = normalizeBossJob({
    encryptJobId: "job-2",
    jobName: "B",
    jobStatus: 3,
  });

  const first = mergeBossJobs([], [page1]);
  const second = mergeBossJobs(first.jobs, [page1Updated, page2]);

  assert.equal(first.addedCount, 1);
  assert.equal(second.addedCount, 1);
  assert.equal(second.jobs.length, 2);
  assert.equal(second.jobs[0].jobName, "A2");
  assert.equal(isBossJobListComplete(second.jobs, 2), true);
  assert.equal(isBossJobListComplete(second.jobs, 3), false);
  assert.equal(parseBossDisplayCount("0个（共20个）"), 0);
});

test("job pagination stops when the first page already matches totalSize", () => {
  const jobs = Array.from({ length: 20 }, (_, index) => ({
    externalJobId: index,
  }));

  assert.equal(shouldContinueBossJobPagination(jobs, 20, true), false);
  assert.equal(shouldContinueBossJobPagination(jobs, 63, true), true);
  assert.equal(shouldContinueBossJobPagination(jobs, 20, false), false);
  assert.equal(shouldContinueBossJobPagination(jobs, null, true), true);
});
