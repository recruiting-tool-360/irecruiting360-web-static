export const BOSS_VERIFICATION_REQUIRED = "BOSS_VERIFICATION_REQUIRED";
export const BOSS_VERIFICATION_PROMPT = "BOSS直聘需要安全验证，本次权益采集已停止。请先在 BOSS 页面完成验证，再回到 i快招，点击";
export const BOSS_COLLECTION_ACTION = "手动采集 BOSS 权益";
export const BOSS_VERIFICATION_MESSAGE = `${BOSS_VERIFICATION_PROMPT}「${BOSS_COLLECTION_ACTION}」。`;

export function isBossVerificationDocument() {
  const compact = (text) => (text || "").replace(/\s+/g, "");
  const docs = [document];
  for (const frame of document.querySelectorAll("iframe")) {
    try {
      if (frame.getBoundingClientRect().height > 0 && frame.contentDocument) {
        docs.push(frame.contentDocument);
      }
    } catch {
      // 跨域框架由浏览器隔离。
    }
  }
  return docs.some((doc) => {
    const text = compact(doc.body?.innerText);
    return text.includes("安全验证") &&
      (text.includes("点击按钮进行验证") || /为了您的[帐账]户安全[，,]?请完成以下验证/.test(text));
  });
}

// 首次检查在显示蒙层之前完成。后续串行检查，结束后忽略在途结果。
export function monitorBossVerification(probe, onDetected) {
  let stopped = false;
  let timer;
  async function check() {
    let detected = false;
    try {
      detected = await probe();
    } catch {
      // 页面切换时执行上下文可能暂时不可用。
    }
    if (stopped) return;
    if (detected) onDetected();
    else timer = setTimeout(check, 800);
  }
  return {
    start: check,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
