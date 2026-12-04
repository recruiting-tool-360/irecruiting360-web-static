const SENSITIVE_KEY_PATTERN =
  /(?:access.?token|satoken|token|cookie|authorization|password|secret|api.?key|signature|phone|mobile|email|avatar|address|deep.?link|candidate|raw.?resume|resume.?content|resume.?info|resume.?url|file.?name|file.?url|original.?resume|chat.?content|chat.?body|message.?content|user.?name|display.?name|external.*user|boss.*user|open.?id|company.?name)/i;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN = /(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g;
const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;

function safeString(value) {
  if (value === null || value === undefined) return value;
  return String(value);
}

/**
 * URL 日志只保留协议、域名和路径，查询串和 hash 一律不输出。
 */
export function sanitizeLogUrl(value) {
  const input = safeString(value);
  if (!input) return input;
  try {
    const url = new URL(input);
    return `${url.protocol}//${url.host}${url.pathname}${
      url.search ? "?<redacted>" : ""
    }`;
  } catch {
    return input.split(/[?#]/, 1)[0];
  }
}

/**
 * 稳定标识只保留首尾字符，避免在控制台完整输出外部账号或职位标识。
 */
export function maskLogIdentifier(value, visibleStart = 3, visibleEnd = 3) {
  const input = safeString(value);
  if (!input) return input;
  if (input.length <= visibleStart + visibleEnd) return input;
  return `${input.slice(0, visibleStart)}***${input.slice(-visibleEnd)}`;
}

export function sanitizeLogText(value) {
  const input = safeString(value);
  if (!input) return input;
  return input
    .replace(URL_PATTERN, (url) => sanitizeLogUrl(url))
    .replace(EMAIL_PATTERN, "<email>")
    .replace(PHONE_PATTERN, "<phone>")
    .replace(
      /\b(accessToken|access_token|satoken|cookie|authorization|password|secret|signature)=([^&\s]+)/gi,
      "$1=<redacted>"
    )
    .replace(
      /("(?:accessToken|access_token|satoken|cookie|authorization|password|secret|signature)"\s*:\s*)"[^"]*"/gi,
      '$1"<redacted>"'
    );
}

/**
 * 仅用于明确需要打印结构化诊断数据的场景；业务代码应优先打印字段摘要。
 */
export function redactSensitiveLogData(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 5) return "<truncated>";
  if (typeof value === "string") return sanitizeLogText(value);
  if (typeof value !== "object") return value;
  if (value instanceof Error) {
    return {
      name: sanitizeLogText(value.name),
      code: sanitizeLogText(value.code),
      message: sanitizeLogText(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactSensitiveLogData(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 100)
      .map(([key, item]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key)
          ? "<redacted>"
          : redactSensitiveLogData(item, depth + 1),
      ])
  );
}

export function summarizeErrorForLog(error) {
  if (!error) return null;
  if (error instanceof Error) {
    return {
      name: sanitizeLogText(error.name || "Error"),
      code: sanitizeLogText(error.code || ""),
      message: sanitizeLogText(error.message || "unknown error"),
    };
  }
  if (typeof error === "object") {
    return {
      code: sanitizeLogText(error.errorCode || error.code || ""),
      message: sanitizeLogText(
        error.errorMessage || error.message || error.msg || "unknown error"
      ),
    };
  }
  return { message: sanitizeLogText(error) };
}

