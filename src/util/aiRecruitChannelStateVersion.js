/**
 * channelStateVersion 必须大于 0，且同一客户端会话内只能递增。
 * 使用时间戳作为初值，兼顾服务端重启后的单调性和前端进程重建。
 */
export function nextAiRecruitChannelStateVersion(currentVersion, now = Date.now()) {
  const current = Math.max(0, Math.trunc(Number(currentVersion) || 0));
  const timestamp = Math.max(1, Math.trunc(Number(now) || Date.now()));
  return Math.max(current + 1, timestamp);
}

export default { nextAiRecruitChannelStateVersion };
