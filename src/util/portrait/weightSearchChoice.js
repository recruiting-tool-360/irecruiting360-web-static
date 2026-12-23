import { matchesProfileBase, profileBase } from "./profilePersistence.js";

// 过期方案已由服务端清除，此时只确认是否使用新版。两条路径都要复查正式版本。
export async function resolveWeightSearch({
  confirmation, expired = false, profile, current, choose, discard, onDiscard, refresh
}) {
  if (!confirmation?.id || !current() || !(await choose(confirmation)) || !current()) return null;
  if (!expired) {
    const notice = await discard(confirmation.id);
    if (!current()) return null;
    if (String(notice?.weightPending) !== "false") throw new Error("WEIGHT_PLAN_CHANGED");
    onDiscard(notice);
  }
  const latest = await refresh();
  if (!current()) return null;
  if (latest.error || latest.expired || latest.confirmation || !latest.profile
      || !matchesProfileBase(profileBase(profile), latest.profile)) {
    throw new Error("PROFILE_CHANGED");
  }
  return latest.profile;
}
