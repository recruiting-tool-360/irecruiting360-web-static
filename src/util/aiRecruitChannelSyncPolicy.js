/**
 * BOSS 渠道状态上报门禁。
 *
 * 后端要求 LOGGED_IN 的 channel-state 携带账号和公司身份。在首次采集完成前
 * 前端没有可信身份，因此只允许上报退出登录，不允许上报登录态或空快照。
 */
export function shouldReportBossLogout({ hasSession, login }) {
  return Boolean(hasSession && login === false);
}

export function shouldReportBossSnapshot({
  hasSession,
  login,
  collecting,
  snapshotContextReady,
  canReportFullSnapshot
}) {
  return Boolean(
    hasSession &&
      login === true &&
      collecting !== true &&
      snapshotContextReady === true &&
      canReportFullSnapshot === true
  );
}

export function canReportBossFullSnapshot({
  login,
  account,
  jobsComplete,
  accountPrivileges,
  jobList,
  snapshotStatus
}) {
  return Boolean(
    login === true &&
      snapshotStatus === "SUCCESS" &&
      account?.externalUserId &&
      account?.externalCompanyId &&
      jobsComplete === true &&
      accountPrivileges?.capturedAt &&
      Array.isArray(jobList)
  );
}

export function shouldRunBossBusinessDayRefresh({
  dueBusinessDate,
  currentBusinessDate,
  hasSession,
  login,
  collecting,
  stopped
}) {
  return Boolean(
    !stopped &&
      hasSession === true &&
      login === true &&
      collecting !== true &&
      dueBusinessDate &&
      dueBusinessDate === currentBusinessDate
  );
}

export default {
  shouldReportBossLogout,
  shouldReportBossSnapshot,
  canReportBossFullSnapshot,
  shouldRunBossBusinessDayRefresh
};

// 登录、采集和会话监听共用串行队列。只记住服务端已确认的发送，失败留给重试。
export function createSnapshotReporter() {
  let confirmedKey = null;
  let generation = 0;
  return {
    reset() {
      generation++;
      confirmedKey = null;
    },
    async send(key, operation) {
      if (key === confirmedKey) return;
      const started = generation;
      const result = await operation();
      if (result && generation === started) confirmedKey = key;
      return result;
    }
  };
}
