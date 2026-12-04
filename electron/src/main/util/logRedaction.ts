const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi
const PHONE_PATTERN = /(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g
const SENSITIVE_KEY_PATTERN =
  /(?:access.?token|satoken|token|cookie|authorization|password|secret|api.?key|signature|phone|mobile|email|avatar|address|deep.?link|candidate|raw.?resume|resume.?content|resume.?info|resume.?url|file.?name|file.?url|original.?resume|chat.?content|chat.?body|message.?content|user.?name|display.?name|external.*user|boss.*user|open.?id|company.?name)/i

export function sanitizeLogUrl(value: unknown): string {
  const input = value == null ? '' : String(value)
  if (!input) return input
  try {
    const url = new URL(input)
    return `${url.protocol}//${url.host}${url.pathname}${url.search ? '?<redacted>' : ''}`
  } catch {
    return input.split(/[?#]/, 1)[0]
  }
}

export function maskLogIdentifier(
  value: unknown,
  visibleStart = 3,
  visibleEnd = 3
): string {
  const input = value == null ? '' : String(value)
  if (!input) return input
  if (input.length <= visibleStart + visibleEnd) return input
  return `${input.slice(0, visibleStart)}***${input.slice(-visibleEnd)}`
}

export function sanitizeLogText(value: unknown): string {
  const input = value == null ? '' : String(value)
  if (!input) return input
  return input
    .replace(URL_PATTERN, (url) => sanitizeLogUrl(url))
    .replace(EMAIL_PATTERN, '<email>')
    .replace(PHONE_PATTERN, '<phone>')
    .replace(
      /\b(accessToken|access_token|satoken|cookie|authorization|password|secret|signature)=([^&\s]+)/gi,
      '$1=<redacted>'
    )
    .replace(
      /("(?:accessToken|access_token|satoken|cookie|authorization|password|secret|signature)"\s*:\s*)"[^"]*"/gi,
      '$1"<redacted>"'
    )
}

export function summarizeErrorForLog(error: unknown): {
  name?: string
  code?: string
  message: string
} {
  if (error instanceof Error) {
    return {
      name: sanitizeLogText(error.name || 'Error'),
      code: sanitizeLogText((error as Error & { code?: unknown }).code || ''),
      message: sanitizeLogText(error.message || 'unknown error')
    }
  }
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>
    return {
      code: sanitizeLogText(record.code || record.errorCode || ''),
      message: sanitizeLogText(
        record.message || record.errorMessage || record.msg || 'unknown error'
      )
    }
  }
  return { message: sanitizeLogText(error || 'unknown error') }
}

export function redactSensitiveLogData(
  value: unknown,
  depth = 0
): unknown {
  if (value === null || value === undefined) return value
  if (depth > 5) return '<truncated>'
  if (typeof value === 'string') return sanitizeLogText(value)
  if (typeof value !== 'object') return value
  if (value instanceof Error) return summarizeErrorForLog(value)
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((item) => redactSensitiveLogData(item, depth + 1))
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 100)
      .map(([key, item]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key)
          ? '<redacted>'
          : redactSensitiveLogData(item, depth + 1)
      ])
  )
}

