import test from "node:test";
import assert from "node:assert/strict";

import {
  canDisplayManualSearchBossJobs,
  createAiRecruitManualSearchRequestId,
  deriveManualBindingState,
  deriveManualSearchState,
  filterManualBossJobOptions,
  isManualSearchClientSessionReady,
  isManualSearchJobSnapshotCurrent,
  manualSearchContextRefreshDelay,
  resolveManualBindingEchoJobId,
  resolveManualBindingLockedJobIds,
  resolveManualSearchAccount,
  shouldLoadManualSearchDisplayContext,
  shouldLoadManualSearchContext
} from "./aiRecruitManualSearch.js";

test("manual search requires synced config, completion and active binding", () => {
  const state = deriveManualSearchState({
    headcountId: "100001",
    chatId: "chat-1",
    channelCode: "BOSS",
    autoSearchCompleted: true,
    config: {
      aiEnabled: true,
      expectedResumeCount: 10,
      syncStatus: "SYNCED"
    },
    binding: {
      channelAccountId: "ca-1",
      externalCompanyId: "company-1",
      externalJobId: "job-1",
      jobName: "产品经理",
      bindingVersion: 3,
      bindingStatus: "ACTIVE"
    },
    currentAccount: {
      channelAccountId: "ca-1",
      externalUserId: "boss-user-1",
      externalCompanyId: "company-1"
    }
  });
  assert.equal(state.ready, true);
  assert.equal(state.expectedResumeCount, 10);
  assert.equal(state.externalJobId, "job-1");
  assert.equal(state.bindingStatus, "ACTIVE");
  assert.equal(state.externalUserId, "boss-user-1");
  assert.equal(state.previousBinding.bindingVersion, 3);
});

test("manual search honors explicit early filter-only permission", () => {
  const state = deriveManualSearchState({
    autoSearchCompleted: false,
    manualSearchAllowed: true,
    manualSearchAllowedUntil: "2026-11-23T08:00+08:00",
    config: {
      aiEnabled: true,
      expectedResumeCount: 10,
      syncStatus: "SYNCED"
    },
    binding: {
      externalJobId: "job-1",
      bindingVersion: 3,
      bindingStatus: "ACTIVE"
    }
  });

  assert.equal(state.ready, true);
  assert.equal(state.manualSearchAllowed, true);
  assert.equal(state.manualSearchAllowedUntil, "2026-11-23T08:00+08:00");
  assert.deepEqual(state.blockingReasons, []);
});

test("manual search keeps the greeting work-period block explicit", () => {
  const state = deriveManualSearchState({
    autoSearchCompleted: false,
    manualSearchAllowed: false,
    manualSearchBlockedReason: "GREETING_OUTSIDE_WORK_PERIOD",
    config: {
      aiEnabled: true,
      expectedResumeCount: 10,
      syncStatus: "SYNCED"
    },
    binding: {
      externalJobId: "job-1",
      bindingVersion: 3,
      bindingStatus: "ACTIVE"
    }
  });

  assert.equal(state.ready, false);
  assert.equal(state.manualSearchAllowed, false);
  assert.equal(state.manualSearchBlockedReason, "GREETING_OUTSIDE_WORK_PERIOD");
  assert.deepEqual(state.blockingReasons, ["GREETING_OUTSIDE_WORK_PERIOD"]);
});

test("manual search fails closed before auto completion and active binding", () => {
  const state = deriveManualSearchState({
    autoSearchCompleted: false,
    config: {
      aiEnabled: false,
      expectedResumeCount: 0,
      filterMode: "FILTER_ONLY",
      syncStatus: "PENDING"
    },
    binding: { bindingStatus: "INACTIVE" }
  });
  assert.equal(state.ready, false);
  assert.deepEqual(state.blockingReasons, [
    "AUTO_SEARCH_NOT_COMPLETED",
    "AI_DISABLED",
    "EXPECTED_RESUME_COUNT_EMPTY",
    "BINDING_INACTIVE",
    "CONFIG_NOT_SYNCED"
  ]);
});

test("manual greeting search allows zero expected resumes", () => {
  const state = deriveManualSearchState({
    autoSearchCompleted: true,
    config: {
      aiEnabled: true,
      expectedResumeCount: 0,
      filterMode: "FILTER_AND_GREET",
      syncStatus: "SYNCED"
    },
    binding: {
      externalJobId: "job-1",
      bindingVersion: 3,
      bindingStatus: "ACTIVE"
    }
  });

  assert.equal(state.ready, true);
  assert.equal(state.filterMode, "FILTER_AND_GREET");
  assert.deepEqual(state.blockingReasons, []);
});

test("manual filter-only search still requires expected resumes", () => {
  const state = deriveManualSearchState({
    autoSearchCompleted: true,
    config: {
      aiEnabled: true,
      expectedResumeCount: 0,
      filterMode: "FILTER_ONLY",
      syncStatus: "SYNCED"
    },
    binding: {
      externalJobId: "job-1",
      bindingVersion: 3,
      bindingStatus: "ACTIVE"
    }
  });

  assert.equal(state.ready, false);
  assert.deepEqual(state.blockingReasons, ["EXPECTED_RESUME_COUNT_EMPTY"]);
});

test("manual binding keeps the original job name when the BOSS account changed", () => {
  const context = {
    channelAccountId: "ca-2",
    config: {
      aiEnabled: true,
      expectedResumeCount: 10,
      syncStatus: "SYNCED"
    },
    currentAccount: {
      channelAccountId: "ca-2",
      externalUserId: "boss-user-2",
      externalCompanyId: "company-2"
    },
    binding: {
      channelAccountId: "ca-1",
      externalCompanyId: "company-1",
      externalJobId: "job-1",
      jobName: "产品经理",
      bindingVersion: 3,
      bindingStatus: "CHANNEL_ACCOUNT_MISMATCH"
    },
    autoSearchCompleted: true
  };

  const binding = deriveManualBindingState(context);
  const state = deriveManualSearchState(context);

  assert.equal(binding.bindingActive, false);
  assert.equal(binding.previousBindingMessage, "原关联职位：产品经理");
  assert.equal(binding.bindingMessage, "BOSS 账号已切换，请重新选择当前账号下的职位");
  assert.equal(state.ready, false);
  assert.deepEqual(state.blockingReasons, ["CHANNEL_ACCOUNT_MISMATCH"]);
  assert.equal(state.externalJobId, "");
  assert.equal(state.currentAccount.channelAccountId, "ca-2");
  assert.equal(state.previousBinding.jobName, "产品经理");
  assert.equal(state.previousBinding.bindingVersion, 3);
});

test("manual binding distinguishes BOSS company changes", () => {
  const state = deriveManualSearchState({
    config: { aiEnabled: true, expectedResumeCount: 10, syncStatus: "SYNCED" },
    currentAccount: {
      channelAccountId: "ca-1",
      externalUserId: "boss-user-1",
      externalCompanyId: "company-2"
    },
    binding: {
      channelAccountId: "ca-1",
      externalCompanyId: "company-1",
      externalJobId: "job-1",
      jobName: "后端开发工程师",
      bindingStatus: "EXTERNAL_COMPANY_MISMATCH"
    },
    autoSearchCompleted: true
  });

  assert.deepEqual(state.blockingReasons, ["EXTERNAL_COMPANY_MISMATCH"]);
  assert.equal(state.previousBindingMessage, "原关联职位：后端开发工程师");
  assert.equal(state.bindingMessage, "BOSS 公司已切换，请重新选择当前公司下的职位");
});

test("BOSS job options only use the current account snapshot", () => {
  const currentAccount = {
    externalUserId: "boss-user-2",
    externalCompanyId: "company-2"
  };
  assert.equal(
    isManualSearchJobSnapshotCurrent(
      { externalUserId: "boss-user-2", externalCompanyId: "company-2" },
      currentAccount
    ),
    true
  );
  assert.equal(
    isManualSearchJobSnapshotCurrent(
      { externalUserId: "boss-user-1", externalCompanyId: "company-1" },
      currentAccount
    ),
    false
  );
  assert.equal(isManualSearchJobSnapshotCurrent({}, {}), true);
});

test("BOSS job options can render before the client session is executable", () => {
  const base = {
    snapshotAccount: {
      externalUserId: "boss-user-1",
      externalCompanyId: "boss-company-1"
    },
    currentAccount: {},
    jobsComplete: true,
    collecting: false,
    optionCount: 3
  };

  assert.equal(canDisplayManualSearchBossJobs(base), true);
  assert.equal(canDisplayManualSearchBossJobs({ ...base, jobsComplete: false }), false);
  assert.equal(canDisplayManualSearchBossJobs({ ...base, collecting: true }), false);
  assert.equal(canDisplayManualSearchBossJobs({ ...base, optionCount: 0 }), false);
  assert.equal(
    canDisplayManualSearchBossJobs({
      ...base,
      jobsComplete: false,
      currentAccount: {
        externalUserId: "boss-user-1",
        externalCompanyId: "boss-company-1"
      }
    }),
    false
  );
  assert.equal(
    canDisplayManualSearchBossJobs({
      ...base,
      currentAccount: {
        externalUserId: "boss-user-2",
        externalCompanyId: "boss-company-2"
      }
    }),
    false
  );
});

test("manual search request id remains stable when explicitly supplied", () => {
  assert.equal(
    createAiRecruitManualSearchRequestId("request-id-123"),
    "request-id-123"
  );
});

test("manual search context waits for an executable client session", () => {
  assert.equal(isManualSearchClientSessionReady("READY"), true);
  assert.equal(isManualSearchClientSessionReady("busy"), true);
  assert.equal(isManualSearchClientSessionReady("SYNCING_CHANNEL_DATA"), false);
  assert.equal(isManualSearchClientSessionReady(""), false);
});

test("manual search context only loads for an editable desktop card", () => {
  const base = {
    desktopMode: true,
    disabled: false,
    actionExecuted: false,
    headcountId: "100001",
    chatId: "chat-1",
    clientState: "READY"
  };

  assert.equal(shouldLoadManualSearchContext(base), true);
  assert.equal(shouldLoadManualSearchContext({ ...base, desktopMode: false }), false);
  assert.equal(shouldLoadManualSearchContext({ ...base, disabled: true }), false);
  assert.equal(shouldLoadManualSearchContext({ ...base, actionExecuted: true }), false);
  assert.equal(shouldLoadManualSearchContext({ ...base, chatId: "" }), false);
  assert.equal(
    shouldLoadManualSearchContext({ ...base, clientState: "SYNCING_CHANNEL_DATA" }),
    false
  );
});

test("manual search display context loads before the client session is executable", () => {
  const base = {
    desktopMode: true,
    disabled: false,
    actionExecuted: false,
    headcountId: "100001",
    chatId: "chat-1"
  };

  assert.equal(shouldLoadManualSearchDisplayContext(base), true);
  assert.equal(
    shouldLoadManualSearchDisplayContext({ ...base, desktopMode: false }),
    false
  );
  assert.equal(
    shouldLoadManualSearchDisplayContext({ ...base, actionExecuted: true }),
    false
  );
});

test("display context echoes the saved binding only for the same BOSS account", () => {
  const context = {
    headcountId: "100001",
    clientSessionReady: false,
    binding: {
      externalUserId: "boss-user-1",
      externalCompanyId: "boss-company-1",
      externalJobId: "job-1",
      bindingStatus: "CLIENT_SESSION_NOT_READY"
    }
  };

  assert.equal(
    resolveManualBindingEchoJobId(context, {
      externalUserId: "boss-user-1",
      externalCompanyId: "boss-company-1"
    }),
    "job-1"
  );
  assert.equal(
    resolveManualBindingEchoJobId(context, {
      externalUserId: "boss-user-2",
      externalCompanyId: "boss-company-1"
    }),
    ""
  );
  assert.equal(
    resolveManualBindingEchoJobId(
      { ...context, binding: { ...context.binding, bindingStatus: "ACTIVE" } },
      {}
    ),
    "job-1"
  );
});

test("manual boss job options exclude jobs locked by other system positions", () => {
  const context = {
    headcountId: "100001",
    clientSessionReady: false,
    bindingLocks: [
      {
        headcountId: "100002",
        channelCode: "BOSS",
        channelAccountId: "ca-1",
        externalUserId: "boss-user-1",
        externalCompanyId: "boss-company-1",
        externalJobId: "job-locked"
      },
      {
        headcountId: "100001",
        channelCode: "BOSS",
        channelAccountId: "ca-1",
        externalUserId: "boss-user-1",
        externalCompanyId: "boss-company-1",
        externalJobId: "job-current"
      },
      {
        headcountId: "100003",
        channelCode: "BOSS",
        externalUserId: "boss-user-2",
        externalCompanyId: "boss-company-2",
        externalJobId: "job-other-account"
      }
    ]
  };
  const account = {
    channelAccountId: "ca-1",
    externalUserId: "boss-user-1",
    externalCompanyId: "boss-company-1"
  };
  const options = [
    { value: "job-current" },
    { value: "job-free" },
    { value: "job-locked" },
    { value: "job-other-account" }
  ];

  assert.deepEqual([...resolveManualBindingLockedJobIds(context, account)], ["job-locked"]);
  assert.deepEqual(
    filterManualBossJobOptions(options, context, account).map((item) => item.value),
    ["job-current", "job-free", "job-other-account"]
  );
  assert.deepEqual(resolveManualSearchAccount(context, account), account);
});

test("manual search state keeps session readiness as an explicit blocker", () => {
  const state = deriveManualSearchState({
    clientSessionReady: false,
    manualSearchAllowed: false,
    manualSearchBlockedReason: "CLIENT_SESSION_NOT_READY",
    config: {
      aiEnabled: true,
      expectedResumeCount: 10,
      syncStatus: "SYNCED"
    },
    binding: {
      externalJobId: "job-1",
      bindingVersion: 3,
      bindingStatus: "CLIENT_SESSION_NOT_READY"
    }
  });

  assert.equal(state.ready, false);
  assert.deepEqual(state.blockingReasons, ["CLIENT_SESSION_NOT_READY"]);
});

test("manual search refreshes just after the early work-period boundary", () => {
  assert.equal(
    manualSearchContextRefreshDelay(
      { manualSearchAllowedUntil: "2026-11-23T08:00+08:00" },
      Date.parse("2026-11-23T07:59:50+08:00")
    ),
    11000
  );
  assert.equal(
    manualSearchContextRefreshDelay(
      { manualSearchAllowedUntil: "not-a-time" },
      Date.parse("2026-11-23T07:59:50+08:00")
    ),
    null
  );
  assert.equal(manualSearchContextRefreshDelay({}), null);
});
