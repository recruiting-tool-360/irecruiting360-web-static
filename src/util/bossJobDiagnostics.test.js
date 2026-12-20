import test from "node:test";
import assert from "node:assert/strict";
import { jobExportLines, sanitizeEvent } from "../../shared/runtimeLog.mjs";
import { beginJobDiagnostics, clearJobDiagnostics, jobDiagnosticInfo, getExportBatch, getOpenJobRows } from "./bossJobDiagnostics.js";
import { mergeBossJobs, normalizeBossJobPageResponse, parseBossRightsPage } from "./automation/bossSnapshotNormalizer.js";

function page(batch, data) {
  return normalizeBossJobPageResponse({ bodyJson: { code: 0, zpData: { data } } },
    { onOpenJob: batch.capture }).jobs;
}

test("权益解析区分链接缺失、格式、路径和已知权益", () => {
  const link = path => "https://example.org/?h5url=" + encodeURIComponent("https://example.org" + path);
  for (const [value, reason] of [
    [undefined, "VIEW_RIGHTS_URL_MISSING"], ["invalid", "OUTER_URL_INVALID"],
    ["https://example.org/", "H5_URL_MISSING"],
    ["https://example.org/?h5url=invalid", "INNER_URL_INVALID"],
    [link("/other"), "UNSUPPORTED_RIGHTS_PATH"],
    [link("/vip/paid_rights_use"), "PURCHASED"],
    [link("/vip/privilege/boss"), "ACCOUNT_POOL"]
  ]) assert.equal(parseBossRightsPage(value).reason, reason);
});

test("导出只含最终开放职位原始行，日志经过两次过滤后可按序号对应", () => {
  const logs = [];
  globalThis.window = { __IKUAIZHAO_NATIVE__: { runtimeLog: { record: e => logs.push(sanitizeEvent(e)) } } };
  try {
    const batch = beginJobDiagnostics(123, true);
    const first = { encryptJobId: "a", jobStatus: 0, viewRightsUrl: "https://example.org/?foo=private", extra: { custom: true } };
    const second = { encryptId: "b", jobStatus: "2", jobName: "示例" };
    const old = { encryptJobId: "old", jobStatus: 0 };
    const jobs = mergeBossJobs(page(batch, [old, { ...first, extra: null }]),
      page(batch, [first, { ...old, jobStatus: 1 }, second, { encryptId: "closed", jobStatus: 3 }])).jobs;
    batch.finish(jobs, true);
    const batchInfo = jobDiagnosticInfo.value;
    const data = jobExportLines({
      start: 0, end: Date.now() + 1, taskId: "",
      jobBatch: { ...batchInfo, rows: getOpenJobRows(batchInfo) }
    }, "test").map(line => JSON.parse(line));
    assert.deepEqual(data.map(item => item.raw), [first, second]);
    assert.equal(data[1].step, "jobs.raw");
    assert.equal(data[1].batchNo, 2);
    assert.equal(data[1].collectionId, "123");
    assert.equal(JSON.stringify(jobs).includes("private"), false);
    assert.deepEqual(logs, ["H5_URL_MISSING", "VIEW_RIGHTS_URL_MISSING"].map((reason, i) => ({
      group: "collection", step: "jobs.rights", phase: "RESULT", collectionId: "123",
      batchNo: i + 1, jobCount: 2, state: "OPEN", status: "ACCOUNT_POOL", reason
    })));
  } finally {
    delete globalThis.window;
    clearJobDiagnostics();
  }
});

test("重采、未完整分页、空列表、退出和过时回调均不能导出旧批次", () => {
  const batch = beginJobDiagnostics(1, true);
  const jobs = page(batch, [{ encryptId: "a", jobStatus: 0 }]);
  batch.finish(jobs, true);
  const previous = jobDiagnosticInfo.value;
  assert.ok(previous);
  const next = beginJobDiagnostics(2, true);
  assert.throws(() => getOpenJobRows(previous), /STALE_BATCH/);
  batch.finish(jobs, true);
  const current = page(next, [{ encryptId: "b", jobStatus: 2 }]);
  next.finish(current, false);
  assert.equal(jobDiagnosticInfo.value, null);
  clearJobDiagnostics();
  next.finish(current, true);
  assert.equal(jobDiagnosticInfo.value, null);
  beginJobDiagnostics(3, true).finish([], true);
  assert.equal(jobDiagnosticInfo.value, null);
});

test("导出时间左闭右开，任务日志不带职位，失效后拒绝读取", () => {
  const batch = beginJobDiagnostics(99, true);
  const raw = { encryptId: "open", jobStatus: 0, custom: ["test"] };
  batch.finish(page(batch, [raw]), true);
  const info = jobDiagnosticInfo.value;
  const start = info.capturedAt;
  assert.equal(getExportBatch({ start, end: start + 1 }), info);
  assert.equal(getExportBatch({ start: start - 1, end: start }), null);
  assert.equal(getExportBatch({ start, end: start + 1, taskId: "1" }), null);
  assert.deepEqual(getOpenJobRows(info)[0].raw, raw);
  clearJobDiagnostics();
  assert.throws(() => getOpenJobRows(info), /STALE_BATCH/);
});

test("首次保存时追加一行原始职位，普通导出无附加内容，拒绝超范围或非开放职位", () => {
  const raw = { encryptJobId: "1", jobStatus: "0", viewRightsUrl: "test", extra: { label: "换\n行" } };
  const batch = beginJobDiagnostics(1234, true);
  batch.finish(page(batch, [raw]), true);
  const info = jobDiagnosticInfo.value;
  const filter = { start: info.capturedAt, end: info.capturedAt + 1, taskId: "" };
  assert.deepEqual(jobExportLines(filter, "test"), []);
  const jobBatch = { ...info, rows: getOpenJobRows(info) };
  const lines = jobExportLines({ ...filter, jobBatch }, "test");
  assert.equal(lines.length, 1);
  assert.equal(lines[0].split("\n").length, 2);
  const row = JSON.parse(lines[0]);
  assert.deepEqual(row.raw, raw);
  assert.equal(row.step, "jobs.raw");
  assert.equal(row.version, "test");
  assert.equal(row.batchNo, 1);
  assert.equal(row.reason, "OUTER_URL_INVALID");
  for (const invalid of [
    { taskId: "1" }, { start: info.capturedAt + 1 }, { end: info.capturedAt },
    { jobBatch: { ...jobBatch, collectionId: "../bad" } },
    { jobBatch: { ...jobBatch, rows: [] } },
    { jobBatch: { ...jobBatch, rows: [{ ...jobBatch.rows[0], raw: { ...raw, jobStatus: 1 } }] } }
  ]) assert.throws(() => jobExportLines({ ...filter, jobBatch, ...invalid }, "test"));
  clearJobDiagnostics();
});

test("旧版客户端只记录普通权益事件，不保留可导出的原始批次", () => {
  const logs = [];
  globalThis.window = { __IKUAIZHAO_NATIVE__: { runtimeLog: { record: e => logs.push(e) } } };
  try {
    const batch = beginJobDiagnostics(88);
    batch.finish(page(batch, [{ encryptId: "example", jobStatus: 0, viewRightsUrl: "private" }]), true);
    assert.equal(jobDiagnosticInfo.value, null);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].step, "jobs.rights");
    assert.equal(JSON.stringify(logs).includes("private"), false);
  } finally {
    delete globalThis.window;
    clearJobDiagnostics();
  }
});

test("开放中原始状态与桌面导出校验冲突时保留普通日志，不附加残缺批次", t => {
  const events = [];
  const previous = globalThis.window;
  globalThis.window = { __IKUAIZHAO_NATIVE__: { runtimeLog: { record: e => events.push(e) } } };
  t.after(() => {
    globalThis.window = previous;
    clearJobDiagnostics();
  });
  const batch = beginJobDiagnostics(123, true);
  const data = [{ encryptId: "a", jobStatus: 0 }, { encryptId: "b", jobStatus: 3 }];
  const { jobs } = normalizeBossJobPageResponse({ zpData: { data } }, {
    openJobsOnly: true, onOpenJob: batch.capture
  });
  batch.finish(jobs, true);
  assert.equal(jobDiagnosticInfo.value, null);
  assert.deepEqual(events.map(event => event.status), ["ACCOUNT_POOL", "ACCOUNT_POOL"]);
});
