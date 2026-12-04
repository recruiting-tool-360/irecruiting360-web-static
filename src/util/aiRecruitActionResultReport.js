const DEFAULT_RETRY_DELAYS_MS = [500, 1000];

function responseMessage(response) {
  return (
    response?.errorMessage ||
    response?.message ||
    response?.error?.message ||
    "未返回 success"
  );
}

/**
 * 使用同一 action payload 重试回传，保证幂等键不因重试发生变化。
 */
export async function reportAiRecruitActionResultWithRetry({
  submit,
  payload,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  sleep = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs))
} = {}) {
  if (typeof submit !== "function") {
    throw new Error("submit is required");
  }

  const delays = Array.isArray(retryDelaysMs)
    ? retryDelaysMs.map((value) => Math.max(0, Number(value) || 0))
    : DEFAULT_RETRY_DELAYS_MS;
  const maxAttempts = delays.length + 1;
  let lastResponse = null;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      lastResponse = await submit(payload);
      lastError = null;
      if (lastResponse?.success === "success") {
        return {
          ok: true,
          payload,
          response: lastResponse,
          attempts: attempt + 1
        };
      }
    } catch (error) {
      lastError = error;
      lastResponse = null;
    }

    if (attempt < delays.length) {
      await sleep(delays[attempt]);
    }
  }

  return {
    ok: false,
    payload,
    response: lastResponse,
    attempts: maxAttempts,
    error: new Error(
      `打招呼结果回传失败：${responseMessage(lastResponse || lastError)}`
    )
  };
}

export default { reportAiRecruitActionResultWithRetry };
