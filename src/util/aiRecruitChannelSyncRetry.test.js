import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_RECRUIT_CHANNEL_RETRY_ACTION,
  selectAiRecruitChannelRetryAction
} from "./aiRecruitChannelSyncRetry.js";

test("retries logout state before waiting for a full snapshot", () => {
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingLogout: true,
      pendingSnapshot: true,
      hasSession: true,
      canReportSnapshot: false
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.LOGOUT_STATE
  );
});

test("does not retry a logged-in state without snapshot work", () => {
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingLoginState: true,
      hasSession: true,
      canReportSnapshot: false
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE
  );
});

test("retries the full snapshot once it is complete", () => {
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingSnapshot: true,
      hasSession: true,
      canReportSnapshot: true
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.SNAPSHOT
  );
});

test("keeps an incomplete snapshot pending for the next retry", () => {
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingSnapshot: true,
      hasSession: true,
      canReportSnapshot: false
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.WAIT_FOR_SNAPSHOT
  );
});

test("does nothing without a session or after the sync loop stops", () => {
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingLogout: true,
      hasSession: false
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE
  );
  assert.equal(
    selectAiRecruitChannelRetryAction({
      pendingLogout: true,
      hasSession: true,
      stopped: true
    }),
    AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE
  );
});
