const ERROR_DEFINITIONS = Object.freeze({
  NETWORK_ERROR: { retryable: true, message: "网络连接异常，请稍后重试" },
  TIMEOUT: { retryable: true, message: "请求超时，请稍后重试" },
  COMPANY_MAPPING_NOT_FOUND: {
    retryable: false,
    message: "当前招聘企业尚未建立客户端账号映射",
  },
  SSO_COMPANY_MISMATCH: {
    retryable: false,
    message: "客户端登录企业与当前招聘企业不一致，请重新登录",
  },
  CLIENT_INSTANCE_CONFLICT: {
    retryable: false,
    message: "客户端安装标识冲突，请重新启动客户端",
  },
  SESSION_CONTEXT_CHANGED: {
    retryable: true,
    message: "渠道账号或公司已变化，需要重新建立客户端会话",
  },
  CLIENT_SESSION_NOT_READY: {
    retryable: true,
    message: "客户端会话尚未就绪",
  },
  CLIENT_SESSION_CLOSED: {
    retryable: false,
    message: "客户端会话已关闭",
  },
  CLIENT_SESSION_EPOCH_MISMATCH: {
    retryable: false,
    message: "客户端会话版本已失效，请重新登录",
  },
  RECRUIT_AUTH_EXPIRED: {
    retryable: false,
    message: "招聘授权已失效，当前任务已停止，请重新登录",
  },
  AUTH_EXPIRED: {
    retryable: false,
    message: "招聘授权已失效，当前任务已停止，请重新登录",
  },
  AI_RECRUIT_API_ERROR: {
    retryable: false,
    message: "AI 寻聘服务请求失败",
  },
});

function text(value) {
  return value == null ? "" : String(value).trim();
}

function responseData(input) {
  return input?.response?.data || input?.data || input;
}

function messageErrorCode(message) {
  const match = text(message).match(/\b([A-Z][A-Z0-9_]{2,})\s*:/);
  return match?.[1] || "";
}

function isGenericErrorCode(code) {
  return ["USER_001", "SYSTEM_001"].includes(text(code).toUpperCase());
}

function inferNetworkError(input) {
  const code = text(input?.code).toUpperCase();
  const name = text(input?.name).toUpperCase();
  if (code === "ECONNABORTED" || code === "ETIMEDOUT" || name === "TIMEOUTERROR") {
    return "TIMEOUT";
  }
  if (
    code === "ERR_NETWORK" ||
    code === "ECONNRESET" ||
    code === "ENOTFOUND" ||
    input?.response == null && typeof navigator !== "undefined" && navigator.onLine === false
  ) {
    return "NETWORK_ERROR";
  }
  return "";
}

export class AiRecruitApiError extends Error {
  constructor(code, message, options = {}) {
    const normalizedCode = text(code).toUpperCase() || "AI_RECRUIT_API_ERROR";
    const definition = ERROR_DEFINITIONS[normalizedCode] || ERROR_DEFINITIONS.AI_RECRUIT_API_ERROR;
    super(text(message) || definition.message);
    this.name = "AiRecruitApiError";
    this.code = normalizedCode;
    this.retryable = options.retryable ?? definition.retryable;
    this.status = options.status ?? null;
    this.details = options.details ?? null;
  }
}

export function normalizeAiRecruitApiError(
  input,
  fallbackCode = "AI_RECRUIT_API_ERROR",
  fallbackMessage = ""
) {
  if (input instanceof AiRecruitApiError) return input;
  const data = responseData(input) || {};
  const explicitCode = text(data.errorCode || data.code || input?.code);
  const stableMessageCode = messageErrorCode(data.errorMessage || data.message);
  const code =
    (isGenericErrorCode(explicitCode) && stableMessageCode
      ? stableMessageCode
      : explicitCode || stableMessageCode || inferNetworkError(input) || fallbackCode
    ).toUpperCase();
  const message =
    text(data.errorMessage || data.message || input?.message || fallbackMessage) ||
    ERROR_DEFINITIONS[code]?.message ||
    ERROR_DEFINITIONS.AI_RECRUIT_API_ERROR.message;
  return new AiRecruitApiError(code, message, {
    status: input?.response?.status || data.status || null,
    details: data.details || null,
  });
}

export function isAiRecruitApiSuccess(response) {
  return response?.success === "success";
}

export function assertAiRecruitApiSuccess(response, options = {}) {
  if (isAiRecruitApiSuccess(response)) return response.data || {};
  throw normalizeAiRecruitApiError(
    response,
    options.fallbackCode || "AI_RECRUIT_API_ERROR",
    options.fallbackMessage || "AI 寻聘服务请求失败"
  );
}

export function serializeAiRecruitApiError(error) {
  const normalized = normalizeAiRecruitApiError(error);
  return {
    code: normalized.code,
    message: normalized.message,
    retryable: normalized.retryable,
    status: normalized.status,
  };
}

export default {
  AiRecruitApiError,
  assertAiRecruitApiSuccess,
  isAiRecruitApiSuccess,
  normalizeAiRecruitApiError,
  serializeAiRecruitApiError,
};
