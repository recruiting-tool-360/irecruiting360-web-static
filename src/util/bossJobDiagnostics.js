import { shallowRef } from "vue";
import { runtimeEvent } from "./runtimeLog.js";

// 原始行只保存在当前页面的私有内存中，组件和 Vuex 只需知道导出批次。
export const jobDiagnosticInfo = shallowRef(null);
let rows = [];
let pages = [];
let generation = 0;

export function clearJobDiagnostics() {
  generation++;
  rows = [];
  pages = [];
  jobDiagnosticInfo.value = null;
}

export function beginJobDiagnostics(
  collectionId,
  supportsJobBatch = globalThis.window?.__IKUAIZHAO_NATIVE__?.runtimeLog?.supportsJobBatch === true,
  supportsJobListResponses = globalThis.window?.__IKUAIZHAO_NATIVE__?.runtimeLog?.supportsJobListResponses === true
) {
  clearJobDiagnostics();
  const current = generation;
  const captured = new WeakMap();
  const responses = [];
  return {
    // 在业务解析前保留响应正文，不传递 URL、请求头、Cookie 或其他网络元数据。
    capturePage(response, page) {
      if (current !== generation || !supportsJobBatch || !supportsJobListResponses) return;
      const bodyJson = response?.bodyJson;
      if (!bodyJson || typeof bodyJson !== "object") return;
      let type = null;
      try {
        const value = new URL(response.url).searchParams.get("type");
        if (value && /^\d{1,6}$/.test(value)) type = value;
      } catch {
        // 旧监听器可能没有 URL，诊断数据不能阻断采集。
      }
      const entry = { page, type, bodyJson, normalizedCount: null };
      responses.push(entry);
      return entry;
    },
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
          position, raw: entry.raw, reason, normalizedJobStatus: job.normalizedJobStatus,
          rightsSource: job.rightsSource, rawRightsSource: job.rawRightsSource,
          rightsPagePath: job.rightsPagePath
        };
      });
      if (!supportsJobBatch) return;
      const details = complete && !result.includes(null) ? result : [];
      if (!responses.length && !details.length) return;
      // 旧壳拒绝未知原始状态，不能让它连普通运行日志也无法保存。
      if (!supportsJobListResponses && details.some(row => ![0, 2, "0", "2"].includes(row.raw?.jobStatus))) return;
      rows = details;
      pages = responses.slice();
      jobDiagnosticInfo.value = {
        collectionId: String(collectionId), capturedAt: Date.now(), jobCount: rows.length,
        pageCount: pages.length, complete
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

export function getJobExportData(batch) {
  const currentRows = getOpenJobRows(batch);
  return { ...batch, rows: currentRows, ...(pages.length ? { pages } : {}) };
}
