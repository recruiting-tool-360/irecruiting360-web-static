import request from "src/api/request";

/** 由桌面端手动创建并排队当前账号的回复任务。 */
export function triggerAiRecruitReplyTask(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-task/trigger",
    data
  });
}

/** 停止当前回复轮次，并保留自动回复的下一轮调度。 */
export function stopAiRecruitReplyTask(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-task/stop",
    data
  });
}

/** 上报当前 BOSS 职位扫描到的未读会话。 */
export function reportReplyCandidateScan(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-candidates/scan-result",
    data
  });
}

/** 只读分类当前 BOSS 职位下的未读候选人，不写入当前态。 */
export function classifyReplyCandidates(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-candidates/classify",
    data
  });
}

/** 上报单个候选人的回复动作结果。 */
export function reportReplyCandidateAction(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/candidate-action-result",
    data
  });
}

/** 上报候选人真实附件已上传招聘文件中心，并返回当前评分状态。 */
export function reportReplyAttachment(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-candidate/attachment-result",
    data
  });
}

/** 查询回复候选人的附件评分和导入当前态。 */
export function getReplyAttachmentStatus(replyTaskCandidateId) {
  return request({
    method: "GET",
    url: `/ai-recruit/task/reply-candidates/${encodeURIComponent(
      replyTaskCandidateId
    )}/attachment-status`
  });
}

/** 回传招聘两阶段附件导入结果。 */
export function reportReplyImportResult(data) {
  return request({
    method: "POST",
    url: "/ai-recruit/task/reply-candidate/import-result",
    data
  });
}

