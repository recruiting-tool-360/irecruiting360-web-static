import { shallowRef } from "vue";
import { runtimeEvent } from "./runtimeLog.js";

// 原始行只保存在当前页面的私有内存中，组件和 Vuex 只需知道导出批次。
export const jobDiagnosticInfo = shallowRef(null);
let rows = [];
let generation = 0;

export function clearJobDiagnostics() {
  generation++;
  rows = [];
  jobDiagnosticInfo.value = null;
}

export function beginJobDiagnostics(
  collectionId,
  supportsJobBatch = globalThis.window?.__IKUAIZHAO_NATIVE__?.runtimeLog?.supportsJobBatch === true
) {
  clearJobDiagnostics();
  const current = generation;
  const captured = new WeakMap();
  return {
    capture(job, raw, reason) {
      if (current === generation) captured.set(job, { raw: supportsJobBatch ? raw : undefined, reason });
    },
    finish(jobs, complete) {
      if (current !== generation) return;
      // 使用业务分页合并后的顺序和最终对象，避免同一职位被关闭后仍导出旧行。
      const open = jobs.filter(job => job.normalizedJobStatus === "OPEN");
      const result = open.map((job, index) => {
        const entry = captured.get(job);
        if (!entry) return null;
        const position = index + 1;
        const { reason } = entry;
        runtimeEvent("collection", "jobs.rights", "RESULT", {
          collectionId, batchNo: position, jobCount: open.length,
          state: "OPEN", status: job.rightsSource, reason
        });
        return {
          position, raw: entry.raw, reason,
          rightsSource: job.rightsSource, rawRightsSource: job.rawRightsSource,
          rightsPagePath: job.rightsPagePath
        };
      });
      if (!supportsJobBatch || !complete || !result.length || result.includes(null)) return;
      // 桌面端 jobExportLines 只允许原始状态 0/2。整批不兼容时仍可导出普通日志。
      if (result.some(row => ![0, 2, "0", "2"].includes(row.raw?.jobStatus))) return;
      rows = result;
      jobDiagnosticInfo.value = {
        collectionId: String(collectionId), capturedAt: Date.now(), jobCount: rows.length
      };
    }
  };
}

// 只允许本次导出时间范围内、当前仍有效的完整批次。
export function getExportBatch({ start, end, taskId }) {
  const batch = jobDiagnosticInfo.value;
  return !taskId && batch && batch.capturedAt >= start && batch.capturedAt < end ? batch : null;
}

export function getOpenJobRows(batch) {
  if (!batch || batch !== jobDiagnosticInfo.value) throw new Error("STALE_BATCH");
  return rows;
}
