export const AI_RECRUIT_CHANNEL_RETRY_ACTION = Object.freeze({
  NONE: "NONE",
  LOGOUT_STATE: "LOGOUT_STATE",
  SNAPSHOT: "SNAPSHOT",
  WAIT_FOR_SNAPSHOT: "WAIT_FOR_SNAPSHOT"
});

/**
 * 选择下一次延迟重试要补发的数据。
 *
 * 退出态优先于快照：退出后旧快照不再属于当前账号。登录成功不能只发送
 * LOGGED_IN，必须等待完整快照；快照暂时不完整时由后续变更继续尝试。
 */
export function selectAiRecruitChannelRetryAction(options = {}) {
  const {
    pendingLogout = false,
    pendingSnapshot = false,
    hasSession = false,
    canReportSnapshot = false,
    stopped = false
  } = options;

  if (stopped || !hasSession) return AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE;
  if (pendingLogout) return AI_RECRUIT_CHANNEL_RETRY_ACTION.LOGOUT_STATE;
  if (!pendingSnapshot) return AI_RECRUIT_CHANNEL_RETRY_ACTION.NONE;
  return canReportSnapshot
    ? AI_RECRUIT_CHANNEL_RETRY_ACTION.SNAPSHOT
    : AI_RECRUIT_CHANNEL_RETRY_ACTION.WAIT_FOR_SNAPSHOT;
}

export default { selectAiRecruitChannelRetryAction };
