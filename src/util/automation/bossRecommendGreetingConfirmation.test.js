import test from "node:test";
import assert from "node:assert/strict";

import {
  BOSS_RECOMMEND_GREETING_ERROR,
  createBossRecommendGreetingNotConfirmedResult,
  isBossLoginLocation,
  resolveBossRecommendGreetingProbe
} from "./bossRecommendGreetingConfirmation.js";

test("recommend greeting succeeds only after the card changes to continue communication", () => {
  const result = resolveBossRecommendGreetingProbe({
    candidateFound: true,
    action: "continue",
    actionText: "继续沟通"
  });

  assert.deepEqual(result, {
    done: true,
    ok: true,
    reason: "CARD_ACTION_CHANGED_TO_CONTINUE"
  });
});

test("contacted action text is treated as BOSS-confirmed success", () => {
  const result = resolveBossRecommendGreetingProbe({
    candidateFound: true,
    actionText: "已沟通"
  });

  assert.equal(result.done, true);
  assert.equal(result.ok, true);
  assert.equal(result.reason, "CARD_MARKED_CONTACTED");
});

test("greeting dialog is confirmed before success is declared", () => {
  const result = resolveBossRecommendGreetingProbe({
    greetingDialogVisible: true,
    confirmSelector: '[data-ikz-greeting-confirm="1"]',
    action: "greet"
  });

  assert.deepEqual(result, {
    done: false,
    needDialogConfirm: true
  });
});

test("entitlement and login states override residual card state", () => {
  assert.equal(
    resolveBossRecommendGreetingProbe({ entitlementRequired: true }).code,
    BOSS_RECOMMEND_GREETING_ERROR.ENTITLEMENT_REQUIRED
  );
  assert.equal(
    resolveBossRecommendGreetingProbe({ loginRequired: true }).code,
    BOSS_RECOMMEND_GREETING_ERROR.LOGIN_EXPIRED
  );
  assert.equal(isBossLoginLocation("https://passport.zhipin.com/web/user/login"), true);
});

test("an unchanged greet button remains pending and has a distinct failure result", () => {
  assert.deepEqual(
    resolveBossRecommendGreetingProbe({ candidateFound: true, action: "greet" }),
    { done: false, pending: true }
  );
  assert.equal(
    createBossRecommendGreetingNotConfirmedResult().code,
    BOSS_RECOMMEND_GREETING_ERROR.ACTION_NOT_CONFIRMED
  );
});
