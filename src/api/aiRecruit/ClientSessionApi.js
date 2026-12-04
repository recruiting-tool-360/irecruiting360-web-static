import request from "src/api/request";

/** 现有 SSO 登录成功后创建桌面客户端运行会话。 */
export function openAiRecruitClientSession(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/client/session/open",
    data
  });
}

/** 维持客户端会话存活；会话生命周期状态仍由 channel-state 和调度器推进。 */
export function heartbeatAiRecruitClientSession(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/client/session/heartbeat",
    data
  });
}

/** 上报 BOSS 登录态、账号权益和全量职位快照。 */
export function reportAiRecruitChannelState(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/client/channel-state",
    data
  });
}
