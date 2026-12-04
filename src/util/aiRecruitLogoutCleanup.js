import { closeAiRecruitClientSession } from "src/util/aiRecruitClientSession";
import { isElectronClient } from "src/util/openChannelLoginUrl";
import { summarizeErrorForLog } from "src/util/logRedaction";

/**
 * 用户主动退出前先关闭 AI 寻聘客户端会话，再清理 Electron 持久化的 launcher 数据。
 *
 * 会话关闭必须发生在 satoken 删除之前，否则 CLOSED 心跳会因缺少鉴权而无法上报。
 * 单步失败不阻塞后续退出，避免用户因网络或本地文件异常无法退出登录。
 */
export async function teardownAiRecruitClientForLogout(reason = "USER_LOGOUT") {
  const result = {
    sessionClosed: false,
    launcherCleared: false,
    errors: []
  };

  try {
    await closeAiRecruitClientSession(reason);
    result.sessionClosed = true;
  } catch (error) {
    result.errors.push({
      step: "close-session",
      error: summarizeErrorForLog(error)
    });
  }

  if (!isElectronClient()) return result;

  try {
    const cleared = await window?.api?.handover?.clearStoredLauncherData?.();
    result.launcherCleared = cleared !== false;
  } catch (error) {
    result.errors.push({
      step: "clear-launcher-data",
      error: summarizeErrorForLog(error)
    });
  }

  return result;
}

export default teardownAiRecruitClientForLogout;
