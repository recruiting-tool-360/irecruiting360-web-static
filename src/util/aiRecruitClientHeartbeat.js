export function normalizeRecruitAccessTokenValid(status) {
  return status?.hasToken === true && status?.expired === false;
}

export async function resolveRecruitAccessTokenValid(ihrBridge) {
  const getAccessTokenStatus = ihrBridge?.getAccessTokenStatus;
  if (typeof getAccessTokenStatus !== "function") return null;
  try {
    const status = await getAccessTokenStatus.call(ihrBridge);
    return normalizeRecruitAccessTokenValid(status);
  } catch {
    return false;
  }
}

export function buildAiRecruitClientHeartbeatPayload({
  client,
  state,
  appVersion,
  recruitAccessTokenValid
}) {
  const payload = {
    clientSessionId: client?.clientSessionId,
    sessionEpoch: client?.sessionEpoch,
    channelStateVersion: Math.max(Number(client?.channelStateVersion) || 0, 1),
    channelCode: "BOSS",
    channelAccountId: client?.channelAccountId || null,
    state: state || client?.state || "SSO_AUTHENTICATED",
    channelLoginState: client?.channelLoginState || "UNKNOWN",
    currentTaskId: client?.currentTaskId || null,
    taskLeaseEpoch: Number(client?.currentTaskLeaseEpoch) || null,
    appVersion
  };
  if (typeof recruitAccessTokenValid === "boolean") {
    payload.recruitAccessTokenValid = recruitAccessTokenValid;
  }
  return payload;
}
