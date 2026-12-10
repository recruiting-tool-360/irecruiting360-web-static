import { runtimeEvent } from "../../util/runtimeLog.js";
import request from "src/api/request";

/** 使用当前职位画像执行列表字段硬规则预筛。 */
export function prefilterAiRecruitCandidate(taskId, data) {
  return request({
    method: "POST",
    url: `/ai-recruit/task/${encodeURIComponent(taskId)}/prefilter`,
    data
  });
}

/** 批量提交 BOSS 列表候选人，由 i快招异步调用招聘 Harness。 */
export function prefilterAiRecruitCandidates(taskId, data) {
  runtimeEvent("search", "prefilter.batch", "REQUEST", { ...data, taskId, batchNo: data.prefilterBatchNo });
  return request({
    method: "POST",
    url: `/ai-recruit/task/${encodeURIComponent(taskId)}/prefilter-batch`,
    data
  });
}

/** 统一上报搜索任务的自动打招呼结果。 */
export function reportAiRecruitCandidateAction(data) {
  runtimeEvent("search", "greeting.report", "REQUEST", { taskId: data.taskId, taskChannelId: data.taskChannelId, status: data.actionStatus || data.status, errorCode: data.errorCode });
  return request({
    method: "POST",
    url: "/ai-recruit/task/candidate-action-result",
    data
  });
}

/** 真实点击 BOSS 打招呼前，由服务端校验职位分配额度与渠道权益。 */
export function checkAiRecruitGreetingQuota(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/greeting-quota/check",
    data
  });
}

/** 启动 BOSS 推荐 RPA 前，按任务和渠道预检查剩余沟通额度。 */
export function precheckAiRecruitGreetingQuota(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/greeting-quota/precheck",
    data
  });
}
