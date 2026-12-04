/**
 * 任务时间展示工具。
 *
 * 时长、预计开始和结束时间统一读取后端 `/search/task/estimate` 与任务队列，
 * 前端不再保留工作时段、跨时段排队或本地 schedule 兜底。
 */

/**
 * 格式化为 "MM-dd HH:mm"（跟 ihraisaas ConfigCard format(_, "MM-dd HH:mm") 一致）。
 *
 * @param {Date|string|number} d
 * @returns {string}
 */
export function formatScheduleTime(d) {
  if (!d) return "--:--";
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return "--:--";
  const MM = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const HH = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${MM}-${dd} ${HH}:${mm}`;
}
