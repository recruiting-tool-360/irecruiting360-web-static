import { normalizeRecruitAccessTokenValid } from "./aiRecruitClientHeartbeat.js";

// 与桌面 ihrBridge.getAccessTokenStatus 的过期缓冲保持一致。仅使用本地状态，不请求招聘接口。
const REFRESH_BUFFER_MS = 30_000;

export function createBossCollectionAuthorization({ eligible, readStatus, onChange }) {
  let generation = 0;
  let valid = false;
  let deadline = 0;
  let timer;
  let pending;
  let stopped = false;

  function invalidate() {
    generation++;
    clearTimeout(timer);
    pending = null;
    deadline = 0;
    if (!valid) return;
    valid = false;
    onChange(false);
  }

  function ready() {
    return !stopped && valid && eligible() && Date.now() < deadline;
  }

  function verify() {
    if (stopped || !eligible()) {
      invalidate();
      return Promise.resolve(false);
    }
    if (pending) return pending;
    const current = generation;
    pending = Promise.resolve().then(readStatus).catch(() => null).then(status => {
      if (stopped || generation !== current) return false;
      const expires = Number(status?.expireAt);
      const until = expires > 0 ? expires - REFRESH_BUFFER_MS : Infinity;
      if (!eligible() || !normalizeRecruitAccessTokenValid(status) || Date.now() >= until) {
        invalidate();
        return false;
      }
      deadline = until;
      clearTimeout(timer);
      if (Number.isFinite(deadline)) {
        timer = setTimeout(() => {
          if (current !== generation || stopped) return;
          if (Date.now() >= deadline) invalidate();
          void verify();
        }, Math.min(deadline - Date.now(), 2147483647));
      }
      if (!valid) {
        valid = true;
        onChange(true);
      }
      return ready();
    }).finally(() => {
      if (current === generation) pending = null;
    });
    return pending;
  }

  return {
    verify, ready, invalidate,
    stop() {
      stopped = true;
      invalidate();
    }
  };
}
