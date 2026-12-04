export const BOSS_RECOMMEND_GREETING_ERROR = {
  ENTITLEMENT_REQUIRED: "BOSS_ENTITLEMENT_REQUIRED",
  LOGIN_EXPIRED: "LOGIN_EXPIRED",
  ACTION_NOT_CONFIRMED: "GREET_ACTION_NOT_CONFIRMED"
};

const SUCCESS_ACTION_TEXT = /已沟通|继续沟通|打招呼成功|沟通成功/;
const LOGIN_URL_PATTERN = /passport\.zhipin\.com|\/web\/user\/login|\/login(?:\?|#|$)/i;
const LOGIN_TEXT_PATTERN = /扫码登录|账号登录|登录已失效|请重新登录|请先登录/;

export function isBossLoginLocation(url, pageText = "") {
  return LOGIN_URL_PATTERN.test(String(url || "")) ||
    LOGIN_TEXT_PATTERN.test(String(pageText || ""));
}

/**
 * 将点击后的页面观察结果转换为明确的成功、失败或继续等待状态。
 * 推荐列表只有按钮变成“继续沟通/已沟通”等可观察状态时才算消息已发出。
 */
export function resolveBossRecommendGreetingProbe(probe = {}) {
  if (probe.entitlementRequired) {
    return {
      done: true,
      ok: false,
      code: BOSS_RECOMMEND_GREETING_ERROR.ENTITLEMENT_REQUIRED,
      message: "BOSS直聘沟通权益不足，请开通权益后重试"
    };
  }

  if (probe.loginRequired || isBossLoginLocation(probe.url, probe.pageText)) {
    return {
      done: true,
      ok: false,
      code: BOSS_RECOMMEND_GREETING_ERROR.LOGIN_EXPIRED,
      message: "BOSS 登录已失效，请重新登录后再试"
    };
  }

  if (probe.greetingDialogVisible && probe.confirmSelector) {
    return {
      done: false,
      needDialogConfirm: true
    };
  }

  const action = String(probe.action || "").trim().toLowerCase();
  const actionText = String(probe.actionText || "").trim();
  if (action === "continue" || SUCCESS_ACTION_TEXT.test(actionText)) {
    return {
      done: true,
      ok: true,
      reason: action === "continue"
        ? "CARD_ACTION_CHANGED_TO_CONTINUE"
        : "CARD_MARKED_CONTACTED"
    };
  }

  return {
    done: false,
    pending: true
  };
}

export function createBossRecommendGreetingNotConfirmedResult() {
  return {
    ok: false,
    code: BOSS_RECOMMEND_GREETING_ERROR.ACTION_NOT_CONFIRMED,
    message: "已点击「打招呼」，但 BOSS 未确认消息发送成功，请到推荐列表检查后重试"
  };
}

export default {
  BOSS_RECOMMEND_GREETING_ERROR,
  isBossLoginLocation,
  resolveBossRecommendGreetingProbe,
  createBossRecommendGreetingNotConfirmedResult
};
