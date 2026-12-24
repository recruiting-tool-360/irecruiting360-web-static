// 仅统计单份简历重试结束后的结果。统计跨采集批次，不跨任务。
const stages = {
  RESUME_OPEN_FAILED: "打开详情",
  RESUME_CAPTURE_FAILED: "截图",
  RESUME_UPLOAD_FAILED: "上传"
};

export function createCollectionStats() {
  return { success: 0, failed: 0, failures: {} };
}

export function recordCollectionResult(stats, failureCode) {
  if (!failureCode) return { ...stats, success: stats.success + 1 };
  return {
    ...stats,
    failed: stats.failed + 1,
    failures: { ...stats.failures, [failureCode]: (stats.failures[failureCode] || 0) + 1 }
  };
}

export function collectionCounts(stats) {
  const detail = Object.entries(stats.failures)
    .map(([code, count]) => (stages[code] || "其他") + count + "份")
    .join("、");
  return `简历采集成功 ${stats.success} 份，失败 ${stats.failed} 份${detail ? "（" + detail + "）" : ""}`;
}

export function collectionOutcome(stats) {
  if (!stats?.failed) return null;
  const counts = collectionCounts(stats);
  if (!stats.success) {
    return {
      code: "RESUME_COLLECTION_FAILED",
      message: `${counts}。请检查 BOSS 页面和网络后重试。`,
      failed: true
    };
  }
  return { code: "RESUME_COLLECTION_PARTIAL", message: counts, failed: false };
}
