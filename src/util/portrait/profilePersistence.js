const READY_STATUS = "READY";

function containsProfileSource(data) {
  if (!data || typeof data !== "object") return false;
  return [
    "structured",
    "structuredContent",
    "tagContent",
    "tagContentContent",
    "profile",
    "positionProfile",
    "harnessPositionProfile"
  ].some((key) => data[key] !== null && data[key] !== undefined && data[key] !== "");
}

/**
 * 将 updateHarnessProfile 响应收敛成前端可应用的结果。
 * 只有招聘侧保存成功且重新读取为 READY 时，才允许覆盖本地画像。
 */
export function resolveProfileSaveResult(response, submittedPayload) {
  if (!response || response.success !== "success") {
    return {
      ok: false,
      errorCode: response?.errorCode || "PROFILE_SAVE_FAILED",
      errorMessage:
        response?.errorMessage || "职位画像保存失败，请稍后重试"
    };
  }

  const data = response.data || null;
  if (!data || (data.status && data.status !== READY_STATUS)) {
    return {
      ok: false,
      errorCode: data?.status || "PROFILE_NOT_READY",
      errorMessage: "职位画像尚未同步完成，请稍后重试"
    };
  }

  const profileSource = containsProfileSource(data) ? data : submittedPayload;
  if (!profileSource) {
    return {
      ok: false,
      errorCode: "PROFILE_EMPTY",
      errorMessage: "职位画像保存后未返回有效内容，请稍后重试"
    };
  }

  return {
    ok: true,
    profileSource,
    version: data.profileVersion || ""
  };
}

export default resolveProfileSaveResult;

// 历史消息位置、是否紧跟用户发言都不能说明画像有变化。
export function shouldSaveProfile({ dirty, message, published }) {
  return dirty || (!published && message?.profileChanged === true && !!message.positionProfile);
}

// 编辑基线来自画面中的原始画像。草稿禁止借用刷新后新版本作为自己的基线。
export function profileBase(profile) {
  return {
    expectedProfileId: String(profile?.subjectId ?? ""),
    expectedProfileVersion: profile?.versionCode || "",
    expectedProfileStatus: profile?.versionStatus || profile?.status || ""
  };
}

export function matchesProfileBase(base, profile) {
  const latest = profileBase(profile);
  return ["CANDIDATE", "PUBLISHED"].includes(latest.expectedProfileStatus) &&
    Object.keys(latest).every((key) => latest[key] && latest[key] === base?.[key]);
}
