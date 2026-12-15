import request from "src/api/request";

const manualSearchContextInflight = new Map();

/** 读取招聘同步配置、当前有效 BOSS 绑定和自动搜索完成状态。 */
export function getAiRecruitManualSearchContext({
  headcountId,
  chatId,
  force = false,
  displayOnly = false
}) {
  const key = `${String(headcountId || "")}|${String(chatId || "")}|${
    displayOnly ? "display" : "strict"
  }`;
  if (!force && manualSearchContextInflight.has(key)) {
    return manualSearchContextInflight.get(key);
  }
  const pending = request({
    method: "GET",
    url: "/ai-recruit/client/manual-search-context",
    params: {
      headcountId,
      chatId,
      displayOnly
    }
  }).finally(() => {
    if (manualSearchContextInflight.get(key) === pending) {
      manualSearchContextInflight.delete(key);
    }
  });
  manualSearchContextInflight.set(key, pending);
  return pending;
}

/** 修改系统职位与 BOSS 职位的关联，由 i快招后端同步招聘权威关联。 */
export function updateAiRecruitBossBinding(headcountId, data) {
  return request({
    method: "PUT",
    url: `/ai-recruit/client/positions/${encodeURIComponent(
      headcountId
    )}/bindings/BOSS`,
    data
  });
}
