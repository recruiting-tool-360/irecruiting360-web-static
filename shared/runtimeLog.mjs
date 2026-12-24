const groups = new Set(["search", "reply", "collection", "session", "boss", "client"]);
const ids = new Set(["taskId", "taskChannelId", "collectionId"]);
const powerFlags = new Set(["onBattery", "blockerActive", "homeThrottled", "bossThrottled", "windowVisible", "windowMinimized", "windowFocused"]);
const healthNumbers = new Set(["webLagMs", "healthyAgeMs", "tokenReadMs"]);
const numbers = new Set("taskLeaseEpoch candidateIndex candidateCount sliceCount durationMs jobCount resultCount batchNo coveredHeight scrollHeight clientHeight lastScrollTop line column httpStatus exitCode clickId netError".split(" "));
const codes = new Set("status actionType triggerSource errorCode reason state errorType".split(" "));
const flags = new Set(["targetFound", "targetVisible", "targetDisabled"]);
export const domTags = new Set("A BUTTON INPUT TEXTAREA SELECT OPTION LABEL DIV SPAN SVG PATH I IMG LI IFRAME CANVAS BODY UNKNOWN OTHER".split(" "));
const enums = new Map([
  ["actualTag", domTags], ["pointTag", domTags],
  ["clickStage", new Set(["HOVER", "LOCATE", "PRESS", "RELEASE"])],
  ["pointHit", new Set(["TARGET", "DESCENDANT", "ANCESTOR", "HOST", "NONE", "OTHER"])],
  ["domChange", new Set(["CHANGED", "UNCHANGED", "UNKNOWN"])],
]);

function id(value) {
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return undefined;
  return /^\d{1,20}$/.test(String(value)) ? String(value) : undefined;
}

// 搜索截图仅接收明确的数值、布尔值和输入模式，禁止整段透传页面诊断对象。
const captureSteps = new Set(["screenshot.frame", "screenshot.input", "screenshot.capture", "screenshot.scroll", "screenshot.slice", "candidate.collection"]);
const frameTimings = new Set(["ipcMs", "mainBase64Ms", "decodeMs", "canvasCropMs", "pngExportMs"]);
const frameStages = new Set(["IPC", "DECODE", "CANVAS_CROP", "PNG_EXPORT"]);
const captureNumbers = new Set((
  "mainDurationMs frameAttempt emptyFrameCount collectionBatchNo detailAttempt sliceNo requestedOffset fromScrollTop targetScrollTop " +
  "actualScrollTop actualDelta minimumProgress scrollerIndex scrollerRange totalHeight " +
  "inputEventCount frameDepth waitedMs stableReads restoredScrollTop rootShift"
).split(" "));
const captureFlags = new Set(["inputSafe", "tabActive", "windowMinimized", "repaintRequested", "insideScroller", "layoutReady", "viewportReady", "targetReached", "progressed"]);
const captureModes = new Set(["native", "cdp", "scrollbar-drag", "blocked-by-iframe"]);

const replyScrollModes = new Set(["native-wheel", "cdp-wheel", "dom-fallback"]);
const replyScrollNumbers = new Set([
  "scrollIndex", "scrollCount", "dwellMs", "inputEventCount", "changedCount",
  "requestedDeltaY", "fromScrollTop", "actualScrollTop", "actualDelta"
]);

const frameHits = new Set(["ATTACHMENT", "OTHER_IFRAME", "TOP_DOCUMENT", "NONE"]);
const warned = new Set();
function warnName(kind, key) {
  const name = typeof key === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(key) ? key : "[非标准名称]";
  const warning = `[runtimeLog] 未注册的${kind}: ${name}`;
  if (warned.size < 256 && !warned.has(warning)) {
    warned.add(warning);
    console.warn(warning);
  }
}

// 只允许附件布局的几何数据和容器类名进入导出日志。
const attachmentLayoutFields = [
  "captureRect.x", "captureRect.y", "captureRect.width", "captureRect.height",
  "innerClientHeight", "innerScrollHeight", "innerPageCount", "innerScrollerClass"
];

export function attachmentLayoutChanges(before, after) {
  const changes = {};
  for (const field of attachmentLayoutFields) {
    const key = field.split(".")[1];
    const read = frame => (key ? frame?.captureRect?.[key] : frame?.[field]) ?? null;
    const from = read(before);
    const to = read(after);
    if (from !== to) changes[field] = [from, to];
  }
  return changes;
}

export function sanitizeEvent(input, dev = false) {
  const { group, step, phase } = input;
  if (!groups.has(group)) {
    if (dev) warnName("分组", group);
    return null;
  }
  if (typeof step !== "string" || !/^[a-zA-Z][\w.:-]{0,63}$/.test(step) ||
      typeof phase !== "string" || !/^[A-Z_]{1,32}$/.test(phase)) return null;
  const row = { group, step, phase };
  const capture = group === "search" && captureSteps.has(step);
  const replyScroll = group === "reply" && step === "candidate.online_resume.scroll";
  const replyView = group === "reply" && step === "candidate.online_resume";
  const dom = step === "dom.click" || step === "dom.wait";
  const wheel = group === "reply" && step === "attachment.wheel";
  const attachmentInput = group === "reply" && (step === "attachment.drag" || step === "attachment.wheel");
  for (const [key, value] of Object.entries(input)) {
    if (key === "group" || key === "step" || key === "phase") continue;
    if (group === "client" && step === "power.guard" && powerFlags.has(key)) {
      if (typeof value === "boolean") row[key] = value;
    } else if (group === "session" && step === "heartbeat.health" && key === "heartbeatPending") {
      if (typeof value === "boolean") row[key] = value;
    } else if ((group === "client" && step === "power.guard" && ["mainLagMs", "signalAgeMs"].includes(key)) ||
               (group === "session" && step === "heartbeat.health" && healthNumbers.has(key))) {
      if (Number.isSafeInteger(value) && value >= 0) row[key] = value;
    } else if (ids.has(key)) {
      const normalized = id(value);
      if (normalized !== undefined) row[key] = normalized;
    } else if (group === "reply" && step === "attachment.layout" && key === "changes" && value) {
      row.changes = {};
      for (const field of attachmentLayoutFields) {
        const pair = value[field];
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const valid = v => v === null || (field === "innerScrollerClass"
          ? typeof v === "string" && /^[\w .:-]{0,256}$/.test(v) : Number.isFinite(v));
        if (pair.every(valid)) row.changes[field] = pair;
      }
    } else if (group === "collection" && step === "jobs.next_page_occluded" && key === "page") {
      if (Number.isSafeInteger(value)) row.page = value;
    } else if (group === "collection" && step === "jobs.next_page_occluded" && typeof value === "string" && key === "blockerClass") {
      if (/^[\w .:-]{0,120}$/.test(value)) row.blockerClass = value.replace(/\d{6,}/g, "_");
    } else if (group === "collection" && step === "jobs.next_page_occluded" && typeof value === "string" && key === "blockerText") {
      // 仅保存遮挡提示中的界面用语，避免写入职位或人员信息。
      const hints = value.match(/正在加载|加载中|请稍候|请稍等|安全验证|点击按钮进行验证|操作频繁|访问频繁|稍后再试|我知道了|知道了|关闭|取消|确认|确定|立即开通|购买|重试|刷新|loading/gi);
      row.blockerText = hints ? hints.join(" ").slice(0, 80) : value ? "[已脱敏]" : "";
    } else if (replyScroll && key === "inputMode") {
      if (replyScrollModes.has(value)) row[key] = value;
    } else if ((replyScroll && replyScrollNumbers.has(key)) ||
               (replyView && (key === "dwellMs" || key === "scrollCount"))) {
      if (Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) row[key] = value;
    } else if ((replyView && (key === "closed" || key === "scrolled")) ||
               (replyScroll && key === "scrolled")) {
      if (typeof value === "boolean") row[key] = value;
    } else if (group === "search" && step === "screenshot.scroll" &&
               (key === "scrollIndex" || key === "requestedDeltaY")) {
      if (Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) row[key] = value;
    } else if (capture && step === "screenshot.frame" && frameTimings.has(key)) {
      if (Number.isSafeInteger(value) && value >= 0) row[key] = value;
    } else if (capture && step === "screenshot.frame" && key === "frameStage") {
      if (frameStages.has(value)) row[key] = value;
    } else if (capture && captureNumbers.has(key)) {
      if (Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) row[key] = value;
    } else if (capture && captureFlags.has(key)) {
      if (typeof value === "boolean") row[key] = value;
    } else if (capture && key === "inputMode") {
      if (captureModes.has(value)) row[key] = value;
    } else if (numbers.has(key)) {
      if (Number.isSafeInteger(value)) row[key] = value;
    } else if (codes.has(key)) {
      if (typeof value === "string" && /^[A-Z][A-Z_0-9]{0,60}$/.test(value)) row[key] = value;
    } else if (wheel && key === "requestedDeltaY") {
      if (Number.isFinite(value)) row[key] = value;
    } else if (wheel && key === "wheelEvents" && Array.isArray(value)) {
      row[key] = [];
      for (const sample of value.slice(0, 128)) {
        if (!sample) continue;
        const { deltaY, deltaMode, hitPdfContainer, defaultPrevented } = sample;
        if (Number.isFinite(deltaY) && [0, 1, 2].includes(deltaMode) &&
            typeof hitPdfContainer === "boolean" && typeof defaultPrevented === "boolean") {
          row[key].push({ deltaY, deltaMode, hitPdfContainer, defaultPrevented });
        }
      }
    } else if (wheel && key === "wheelEventCount") {
      if (Number.isSafeInteger(value) && value >= 0) row[key] = value;
    } else if (wheel && key === "wheelTargetTag") {
      row[key] = domTags.has(value) ? value : "OTHER";
    } else if (attachmentInput && key === "frameHit") {
      if (frameHits.has(value)) row[key] = value;
    } else if (attachmentInput && (key === "outerTag" || key === "innerTag")) {
      row[key] = domTags.has(value) ? value : "OTHER";
    } else if (step === "collection.auto_ready" && key === "pagePath") {
      // 仅记录站点路由，不保存查询参数、片段或可识别用户的动态值。
      if (typeof value === "string" && /^\/(?:web\/(?:[a-z-]+\/)*[a-z-]*)?$/.test(value) && value.length <= 100) row.pagePath = value;
    } else if (step === "collection.auto_ready" && key === "targetVisible") {
      if (typeof value === "boolean") row.targetVisible = value;
    } else if (dom && flags.has(key)) {
      if (typeof value === "boolean") row[key] = value;
    } else if (dom && enums.has(key)) {
      if (enums.get(key).has(value)) row[key] = value;
    } else if (dev) {
      warnName("字段", key);
    }
  }
  return row;
}

export function createTaskContext() {
  let active = Object.freeze({});
  return {
    capture(taskId, taskChannelId) {
      const requestedChannel = id(taskChannelId);
      if (taskId == null && requestedChannel && requestedChannel !== active.taskChannelId) {
        return Object.freeze({ taskChannelId: requestedChannel });
      }
      const task = id(taskId ?? active.taskId);
      if (!task) return Object.freeze({});
      const channel = requestedChannel || (task === active.taskId ? active.taskChannelId : undefined);
      return Object.freeze(channel ? { taskId: task, taskChannelId: channel } : { taskId: task });
    },
    update(row) {
      if (!row.taskId) return;
      const begin = (row.step === "execution" && row.phase === "START") ||
        (row.step === "dispatch" && row.phase === "ACCEPT");
      if (begin || (row.step === "channel.execution" && row.phase === "START" && row.taskId === active.taskId)) {
        active = this.capture(row.taskId, row.taskChannelId);
      }
      if (row.taskId === active.taskId &&
          (!row.taskChannelId || !active.taskChannelId || row.taskChannelId === active.taskChannelId) &&
          (row.step === "execution" || row.step === "dispatch") && row.phase === "END") this.clear();
    },
    clear() { active = Object.freeze({}); },
  };
}

// 仅用于用户主动导出的文件。不得将原始职位交给常规运行日志或自动轮转。
export function jobExportLines({ start, end, taskId, jobBatch }, version) {
  if (jobBatch === undefined) return [];
  const { collectionId, capturedAt, rows, pages = [], complete = true } = jobBatch || {};
  if (taskId || typeof collectionId !== "string" || !/^\d{1,20}$/.test(collectionId) ||
      !Number.isSafeInteger(capturedAt) || capturedAt < start || capturedAt >= end ||
      !Array.isArray(rows) || !Array.isArray(pages) || pages.length > 50 ||
      typeof complete !== "boolean" || (!complete && rows.length) ||
      (!rows.length && !pages.length)) throw new Error("职位导出条件无效");
  const time = new Date(capturedAt).toISOString();
  const responses = pages.map((entry, index) => {
    const { page, type, bodyJson, normalizedCount } = entry || {};
    if (page !== index + 1 || !bodyJson || typeof bodyJson !== "object" ||
        (type !== null && (typeof type !== "string" || !/^\d{1,6}$/.test(type))) ||
        (normalizedCount !== null && (!Number.isSafeInteger(normalizedCount) || normalizedCount < 0))) {
      throw new Error("职位导出数据无效");
    }
    const data = bodyJson.zpData?.data;
    return JSON.stringify({
      time, version, group: "collection", step: "jobs.response", phase: "RESULT",
      collectionId, page, type, complete, rawCount: Array.isArray(data) ? data.length : null,
      normalizedCount, jobCount: rows.length, bodyJson
    }) + "\n";
  });
  const details = rows.map((entry, index) => {
    const { position, raw, reason, rightsSource, rawRightsSource, rightsPagePath } = entry || {};
    if (position !== index + 1 || !raw || typeof raw !== "object" || Array.isArray(raw) ||
        !(raw.encryptJobId || raw.encryptId) ||
        ((pages.length || entry.normalizedJobStatus !== undefined) && entry.normalizedJobStatus !== "OPEN") ||
        ![reason, rightsSource, rawRightsSource, rightsPagePath].every(value => typeof value === "string")) {
      throw new Error("职位导出数据无效");
    }
    return JSON.stringify({
      time, version, group: "collection", step: "jobs.raw", phase: "RESULT",
      collectionId, batchNo: position, jobCount: rows.length, raw, reason,
      rightsSource, rawRightsSource, rightsPagePath
    }) + "\n";
  });
  return [...responses, ...details];
}
