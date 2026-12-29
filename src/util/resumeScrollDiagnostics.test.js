import { viewBossOnlineResume } from "./automation/bossReplyScanner.js";
import test from "node:test";
import assert from "node:assert/strict";
import { captureBossResumeLongScreenshot } from "./automation/bossResumeScreenshot.js";
import { scrollFailureFields, scrollOutcome } from "./automation/resumeScrollDiagnostics.js";
import { runtimeEvent, runtimeFailure } from "./runtimeLog.js";
import { sanitizeEvent } from "../../shared/runtimeLog.mjs";

const context = {
  taskId: "1525", taskChannelId: "2098", collectionBatchNo: 3,
  batchNo: 1, candidateIndex: 0, detailAttempt: 2
};

function setup(t, automation) {
  const rows = [];
  const previous = globalThis.window;
  globalThis.window = {
    api: { automation },
    __IKUAIZHAO_NATIVE__: { runtimeLog: { record: row => rows.push(sanitizeEvent(row)) } }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  for (const name of ["info", "warn", "log"]) t.mock.method(console, name, () => {});
  return rows;
}

test("首屏回顶被 iframe 遮挡且无拖动输入，保留失败位置与第二次详情尝试", async t => {
  let visible = false;
  const rows = setup(t, {
    captureTab: assert.fail,
    mouseWheel: assert.fail,
    evalOnTab: async ({ code }) => {
      const options = JSON.parse(code.slice(code.lastIndexOf(")(") + 2, -1));
      if (options.action === "revealDetail") visible = true;
      const result = {
        ok: true, scrollerIndex: 0, scrollerClass: "resume-detail-wrap",
        scrollTop: 661, scrollHeight: 3000, clientHeight: 740, scrollerRange: 2260,
        readiness: { layoutReady: true, viewportReady: visible },
        diagnostics: { selectedFrameUrl: "private" }
      };
      if (options.action === "scroll") {
        result.scrollInput = {
          fromScrollTop: 661, toScrollTop: 0, deltaY: -661,
          target: { frameDepth: 1, insideScroller: false }
        };
      }
      return { ok: true, result };
    }
  });
  await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
    { code: "RESUME_CDP_SCROLL_FAILED" });
  assert.deepEqual(rows.map(r => r.reason), [undefined, "IFRAME_BLOCKED", "NO_DRAG_INPUT", "NO_MOVEMENT"]);
  assert.equal(rows[1].insideScroller, false);
  assert.equal(rows[1].frameDepth, 1);
  assert.equal(rows[1].inputMode, "blocked-by-iframe");
  const failure = rows.at(-1);
  for (const [key, value] of Object.entries({
    ...context, state: "REVEAL_TOP", sliceNo: 0, sliceCount: 0, phase: "FAILED",
    fromScrollTop: 661, actualScrollTop: 661, targetScrollTop: 0, actualDelta: 0,
    minimumProgress: 4, scrollerRange: 2260, clientHeight: 740
  })) assert.equal(failure[key], value, key);
  assert.doesNotMatch(JSON.stringify(rows), /private|resume-detail-wrap/);
});

test("分片滚动失败保留小数位移，重试、成功和其他模块的字段隔离", t => {
  const rows = setup(t);
  const error = Object.assign(new Error("timeout private"), {
    code: "RESUME_CDP_SCROLL_FAILED",
    details: {
      fromScrollTop: 660, targetScrollTop: 1320, actualScrollTop: 661.5, actualDelta: 1.5,
      minimumProgress: 4, requestedOffset: 1320, priorityScrollbarError: "private"
    }
  });
  runtimeFailure("search", "screenshot.capture", error, {
    ...context, ...scrollFailureFields(error), sliceNo: 3, coveredHeight: 1400, sliceCount: 2
  });
  runtimeEvent("search", "candidate.collection", "RETRY", { ...context, detailAttempt: 1 });
  runtimeEvent("search", "screenshot.scroll", "SUCCESS", {
    ...context, inputMode: "scrollbar-drag", progressed: true, targetReached: false, actualDelta: 660
  });
  runtimeEvent("reply", "screenshot.scroll", "SUCCESS", { ...context, actualDelta: 660 });
  runtimeEvent("search", "screenshot.scroll", "TIMEOUT", { inputMode: "private", actualDelta: Infinity });
  assert.equal(rows[0].reason, "INSUFFICIENT_PROGRESS");
  assert.equal(rows[0].actualDelta, 1.5);
  assert.equal(rows[0].coveredHeight, 1400);
  assert.equal(rows[1].detailAttempt, 1);
  assert.equal(rows[2].targetReached, false);
  assert.equal(rows[2].inputMode, "scrollbar-drag");
  assert.equal(rows[3].actualDelta, undefined);
  assert.equal(rows[4].actualDelta, undefined);
  assert.doesNotMatch(JSON.stringify(rows), /private/);
});

test("滚动校验、未就绪及位移异常分别判定", () => {
  assert.equal(scrollOutcome(-10, 1, 4), "WRONG_DIRECTION");
  assert.equal(scrollOutcome(undefined, 1, 4), "NO_MEASUREMENT");
  assert.equal(scrollOutcome(100, 1, 4), "TARGET_MISSED");
  const verify = scrollFailureFields({ details: {
    before: { scrollTop: 0, rootBounds: { top: 60 } },
    after: { ok: true, scrollTop: 28, rootBounds: { top: 60 } },
    restored: { scrollTop: 0 }
  } });
  assert.equal(verify.reason, "VISUAL_MISMATCH");
  assert.equal(verify.rootShift, 0);
  assert.equal(verify.restoredScrollTop, 0);
  const waiting = scrollFailureFields({ details: { stableReads: 1, layoutReady: false, waitedMs: 5000 } });
  assert.equal(waiting.layoutReady, false);
  assert.equal(waiting.waitedMs, 5000);
});

test("停止任务保留停止码，不误报滚动失败", async t => {
  const rows = setup(t, { captureTab: assert.fail, evalOnTab: assert.fail, mouseWheel: assert.fail });
  await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context, shouldAbort: () => true }),
    { code: "TASK_STOPPED" });
  assert.equal(rows.at(-1).errorCode, "TASK_STOPPED");
  assert.equal(rows.some(row => row.step === "screenshot.scroll"), false);
});

function setupOnlineResume(t, mode = "mixed") {
  let now = 0;
  let top = mode === "reverse" ? 3000 : 0;
  const nativeDeltas = [];
  let round = 0;
  let visible = false;
  const clicks = [];
  let writes = 0;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "setTimeout", (done, ms) => { now += ms; done(); });
  const rows = setup(t, {
    clickOnTab: async ({ selector }) => {
      clicks.push(selector);
      visible = selector !== "close";
      return { ok: true };
    },
    evalOnTab: async ({ code }) => {
      if (/\.scrollTop\s*[+-]?=(?!=)|\.scroll(?:To|By)?\s*\(/.test(code)) writes++;
      let result = { found: false };
      if (code.includes("resume-btn-online")) result = { found: true, visible: true, selector: "open" };
      else if (code.includes(".close-btn") && !code.includes("detectBossEntitlementDialog")) {
        result = { found: true, selector: "close" };
      } else if (code.includes("contentVisible")) {
        result = { dialogVisible: visible, contentVisible: visible };
      } else if (code.includes("buildElementKey")) {
        result = { targets: mode === "unmeasured" ? [] : [{ key: "private", scrollTop: top }] };
      }
      return { ok: true, result };
    },
    mouseWheel: async ({ deltaY }) => {
      nativeDeltas.push(deltaY);
      round++;
      if (mode === "error" || (mode === "mixed" && round === 2)) {
        throw Object.assign(new Error("private"), { code: "WHEEL_ERROR" });
      }
      if (mode === "mixed" && round === 1) top += 123.5;
      if (mode === "native") top = Math.max(0, top - deltaY);
      if (mode === "reverse") top -= 40;
      return { ok: true, data: { eventCount: 3 } };
    },
    sendCdp: async ({ params }) => {
      if (mode === "error") throw new Error("CDP failed");
      if (mode === "mixed" && round === 2 && params.type === "mouseWheel") top += params.deltaY;
      if (mode === "reverse" && params.type === "mouseWheel") top -= params.deltaY;
      return { ok: true };
    }
  });
  t.after(() => assert.equal(writes, 0, "在线简历禁止用脚本修改滚动位置"));
  return { rows, clicks, nativeDeltas };
}

test("回复在线简历原生向下滚动使用负输入，日志保留页面方向且无需 CDP", async t => {
  const { rows, nativeDeltas } = setupOnlineResume(t, "native");
  const result = await viewBossOnlineResume({ tabId: 1, random: () => 0 });
  assert.deepEqual(nativeDeltas, [-320, -320, -320]);
  assert.equal(result.scrolled, true);
  const inputs = rows.filter(row => row.inputMode);
  assert.equal(inputs.length, 6);
  assert.ok(inputs.every(row => row.inputMode === "native-wheel" && row.requestedDeltaY === 320));
  assert.deepEqual(inputs.filter(row => row.phase === "SUCCESS").map(row => row.actualDelta), [320, 320, 320]);
});

test("回复在线简历反向位移触发 CDP，仍反向时记录真实位移并正常关闭", async t => {
  const { rows, clicks } = setupOnlineResume(t, "reverse");
  const result = await viewBossOnlineResume({ tabId: 1, random: () => 0 });
  assert.equal(result.scrolled, false);
  assert.deepEqual(clicks, ["open", "close"]);
  const outcomes = rows.filter(row => row.inputMode && row.phase !== "START");
  assert.deepEqual(outcomes.map(row => row.actualDelta), [-40, -360, -40, -360, -40, -360]);
  assert.ok(outcomes.every(row => row.phase === "TIMEOUT" && row.scrolled === false &&
    row.reason === "WRONG_DIRECTION"));
});

test("回复在线简历每轮保留输入、回退与实测位移，导出不含 DOM 和候选人内容", async t => {
  const { rows } = setupOnlineResume(t);
  const result = await viewBossOnlineResume({ tabId: 1, random: () => 0, logContext: { ...context, jobName: "private" } });
  assert.equal(result.scrolled, true);
  const logs = rows.filter(row => row.step === "candidate.online_resume.scroll");
  assert.equal(logs[0].phase, "PLAN");
  assert.equal(logs[0].dwellMs, 4000);
  assert.equal(logs[0].scrollCount, 3);
  assert.equal(logs.filter(row => row.phase === "START").length, 5);
  assert.deepEqual(logs.filter(row => !["PLAN", "START"].includes(row.phase))
    .map(row => [row.scrollIndex, row.inputMode, row.phase, row.actualDelta]), [
    [1, "native-wheel", "SUCCESS", 123.5],
    [2, "native-wheel", "FAILED", undefined],
    [2, "cdp-wheel", "SUCCESS", 320],
    [3, "native-wheel", "TIMEOUT", 0],
    [3, "cdp-wheel", "TIMEOUT", 0]
  ]);
  assert.equal(logs.at(-1).reason, "NO_MOVEMENT");
  assert.equal(logs.at(-1).candidateIndex, 0);
  assert.equal(logs.at(-1).taskId, context.taskId);
  assert.doesNotMatch(JSON.stringify(rows), /private/);
});

for (const mode of ["stuck", "unmeasured", "error"]) {
  test("回复在线简历两种滚轮均未确认位移，按计划结束并关闭 " + mode, async t => {
    const { rows, clicks } = setupOnlineResume(t, mode);
    const result = await viewBossOnlineResume({ tabId: 1, random: () => 0 });
    assert.deepEqual(clicks, ["open", "close"]);
    assert.equal(result.closed, true);
    assert.equal(result.scrolled, false);
    const logs = rows.filter(row => row.step === "candidate.online_resume.scroll");
    const attempts = logs.filter(row => row.phase === "START");
    assert.deepEqual(attempts.map(row => row.inputMode), [
      "native-wheel", "cdp-wheel", "native-wheel", "cdp-wheel", "native-wheel", "cdp-wheel"
    ]);
    const phase = mode === "error" ? "FAILED" : "TIMEOUT";
    const outcomes = logs.filter(row => row.phase === phase);
    assert.equal(outcomes.length, 6);
    if (mode !== "error") {
      const reason = mode === "stuck" ? "NO_MOVEMENT" : "NO_MEASUREMENT";
      assert.ok(outcomes.every(row => row.reason === reason));
    }
  });
}

test("回复在线简历等待滚动期间停止，不再发出输入或强制关闭", async t => {
  const { rows, clicks } = setupOnlineResume(t, "stuck");
  const code = "BOSS_REPLY_TASK_STOPPED_USER";
  await assert.rejects(viewBossOnlineResume({
    tabId: 1,
    beforeOperation: () => {
      if (rows.some(row => row.inputMode === "native-wheel")) throw Object.assign(new Error(), { code });
    }
  }), { code });
  assert.deepEqual(clicks, ["open"]);
  assert.deepEqual(rows.filter(row => row.inputMode && row.phase === "START").map(row => row.inputMode), ["native-wheel"]);
});

test("搜索滚轮发出后中断仍能关联输入方式和请求位移", async t => {
  let stopped = false, visible = false;
  const rows = setup(t, {
    captureTab: assert.fail,
    mouseWheel: async () => {
      stopped = true;
      return { ok: true, data: { eventCount: 6 } };
    },
    evalOnTab: async ({ code }) => {
      const options = JSON.parse(code.slice(code.lastIndexOf(")(") + 2, -1));
      if (options.action === "revealDetail") visible = true;
      const result = {
        ok: true, scrollerClass: "resume-detail-wrap", scrollerIndex: 0, scrollTop: 661, scrollHeight: 3000,
        clientHeight: 740, scrollerRange: 2260, readiness: { layoutReady: true, viewportReady: visible }
      };
      if (options.action === "scroll") {
        result.scrollInput = { fromScrollTop: 661, toScrollTop: 0, deltaY: -661 };
      }
      return { ok: true, result };
    }
  });
  await assert.rejects(captureBossResumeLongScreenshot(1, {
    logContext: context, shouldAbort: () => stopped
  }), { code: "TASK_STOPPED" });
  const inputs = rows.filter(row => row.step === "screenshot.scroll");
  assert.deepEqual(inputs.map(row => row.phase), ["START", "DISPATCHED"]);
  assert.equal(inputs[1].scrollIndex, 1);
  assert.equal(inputs[1].requestedDeltaY, -661);
  assert.equal(inputs[1].inputMode, "native");
  assert.equal(inputs[1].inputEventCount, 6);
});

// 模拟两屏简历，记录真实拼接调用的目标区间，不依赖 BOSS 或桌面窗口。
function simulateSearchScroll(t, mode, missing = 0) {
  let now = 0, top = 0, fallback = false;
  const captures = [], inputs = [], spans = [];
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "setTimeout", (done, ms) => { now += ms; done(); });
  const previous = { Image: globalThis.Image, document: globalThis.document };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  globalThis.Image = class {
    constructor() {
      this.naturalWidth = 500;
      this.naturalHeight = 740;
    }
    async decode() {}
  };
  globalThis.document = { createElement: () => ({
    getContext: () => ({
      fillRect() {},
      drawImage(...args) {
        if (args.length === 9) spans.push([args[6], args[8]]);
      },
      getImageData: () => ({ data: [0, 0, 0, 255, 255, 255, 255, 255] })
    }),
    toDataURL: () => "data:image/png;base64,AAAA"
  }) };
  const rows = setup(t, {
    sendCdp: async () => ({ ok: true }),
    captureTab: async () => {
      captures.push(top);
      return { ok: true, data: { base64: "AAAA" } };
    },
    evalOnTab: async ({ code }) => {
      const opts = JSON.parse(code.slice(code.lastIndexOf(")(") + 2, -1));
      if (fallback && mode === "late") {
        top = 28.8;
        fallback = false;
      }
      const result = {
        ok: true, scrollerClass: "resume-detail-wrap", scrollerIndex: 4,
        scrollTop: top, scrollHeight: 1400, clientHeight: 740, scrollerRange: 660,
        readiness: { layoutReady: true, viewportReady: true },
        rect: { width: 500, height: 740 }, totalHeight: 1400,
        contentTop: mode === "gap" && captures.length < 2 ? 5 : Math.round(top),
        signature: String(top), rootBounds: { top: mode === "static" ? 0 : -top }
      };
      if (opts.action === "scrollbar") {
        const target = opts.targetScrollTop ?? opts.contentOffset;
        inputs.push(target);
        if (target !== top) {
          result.scrollbarInput = { x: 5, startY: 10, endY: 15, fromScrollTop: top,
            toScrollTop: target, deltaY: target - top };
          if (target !== 28 || !["late", "stuck"].includes(mode)) {
            if (missing && target > 28) {
              top = captures.length === 1 ? 660 - missing :
                mode === "advance" ? 660 : 659 - missing;
            } else {
              top = target === 28 && mode === "reverse" ? -28 : target;
            }
          }
        }
      }
      if (missing && opts.action === "scroll") {
        result.scrollInput = { target: { frameDepth: 2, insideScroller: false },
          fromScrollTop: top, toScrollTop: 660, deltaY: 660 - top };
      }
      if (opts.action === "wheelBy") {
        fallback = true;
        result.scrollInput = { target: { frameDepth: 2, insideScroller: false } };
      }
      return { ok: true, result };
    }
  });
  return { captures, inputs, spans, rows, advance: ms => { now += ms; } };
}

for (const mode of ["normal", "late"]) {
  test("验证下滚后直接拼接首屏，包含 iframe 跳过滚轮后的迟到位移 " + mode, async t => {
    const { captures, inputs, spans } = simulateSearchScroll(t, mode);
    const result = await captureBossResumeLongScreenshot(1, { logContext: context });
    assert.equal(result.sliceCount, 2);
    assert.deepEqual(captures, [0, 660]);
    assert.deepEqual(inputs.slice(0, 2), [28, 660]);
    assert.deepEqual(spans, [[0, 740], [740, 660]]);
  });
}

for (const mode of ["static", "reverse", "stuck"]) {
  test("内容未跟随、反向或无位移不能通过验证 " + mode, async t => {
    const { spans } = simulateSearchScroll(t, mode);
    await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
      { code: "RESUME_SCROLLER_VERIFICATION_FAILED" });
    assert.deepEqual(spans, []);
  });
}

test("首屏顶部有缺口时恢复原位并重截，不把缺片拼入长图", async t => {
  const { captures, inputs, spans } = simulateSearchScroll(t, "gap");
  await captureBossResumeLongScreenshot(1, { logContext: context });
  assert.deepEqual(inputs.slice(0, 2), [28, 0]);
  assert.deepEqual(captures, [0, 0, 0, 660]);
  assert.deepEqual(spans, [[0, 740], [740, 660]]);
});

for (const missing of [10, 70]) {
  test(`末屏停滞剩 ${missing}px，按真实覆盖高度拼接并记录原因`, async t => {
    const { captures, inputs, spans, rows } = simulateSearchScroll(t, "tail", missing);
    const result = await captureBossResumeLongScreenshot(1, { logContext: context });
    assert.equal(result.height, 1400 - missing);
    assert.equal(result.incomplete, true);
    assert.equal(result.totalHeight, 1400);
    assert.deepEqual(captures, [0, 660 - missing]);
    assert.deepEqual(spans, [[0, 740], [740, 660 - missing]]);
    assert.deepEqual(inputs, missing === 10 ? [28, 660, 1310, 0] : [28, 660, 1250, 660, 0]);
    const event = rows.find(row => row.step === "screenshot.capture" && row.phase === "SUCCESS");
    assert.equal(event.reason, "TAIL_STALLED");
    assert.equal(event.coveredHeight, 1400 - missing);
  });
}

test("不足 95% 时仍报告滚动失败", async t => {
  const { spans } = simulateSearchScroll(t, "tail", 71);
  await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
    { code: "RESUME_CDP_SCROLL_FAILED" });
  assert.deepEqual(spans, []);
});

test("达到 95% 后能继续滚动时优先截全", async t => {
  const { spans } = simulateSearchScroll(t, "advance", 70);
  const result = await captureBossResumeLongScreenshot(1, { logContext: context });
  assert.equal(result.height, 1400);
  assert.deepEqual(spans, [[0, 740], [740, 590], [1330, 70]]);
});

test("末屏复核时已停止则禁止拼接", async t => {
  const { spans, rows } = simulateSearchScroll(t, "tail", 10);
  await assert.rejects(captureBossResumeLongScreenshot(1, {
    logContext: context, shouldAbort: () => rows.some(row => row.phase === "TIMEOUT")
  }), { code: "TASK_STOPPED" });
  assert.deepEqual(spans, []);
});

test("首屏超时先重绘再复核视口，整份简历始终只用帧订阅", async t => {
  const { rows } = simulateSearchScroll(t, "normal");
  const api = window.api.automation;
  const capture = api.captureTab;
  const calls = [];
  api.captureTab = async options => {
    assert.equal(options.captureMode, "frameSubscription");
    assert.equal(options.rawFrame, true);
    calls.push([options.repaint, options.restoreViewport]);
    if (calls.length <= 2) return { ok: false, error: {
      code: "FRAME_SUBSCRIPTION_TIMEOUT", emptyFrameCount: 2, mainDurationMs: 2000,
      tabActive: false, windowMinimized: true
    } };
    return capture(options);
  };
  await captureBossResumeLongScreenshot(1, { logContext: context });
  assert.deepEqual(calls, [[true, false], [true, false], [true, true], [false, false]]);
  const frames = rows.filter(row => row.step === "screenshot.frame");
  assert.equal(frames[0].errorCode, "FRAME_SUBSCRIPTION_TIMEOUT");
  assert.equal(frames[0].repaintRequested, true);
  assert.equal(frames[0].emptyFrameCount, 2);
  assert.equal(frames[0].windowMinimized, true);
  assert.equal(frames[2].repaintRequested, true);
});

test("失败后任务停止，不再发起重绘或拼接", async t => {
  const { spans } = simulateSearchScroll(t, "normal");
  let count = 0;
  window.api.automation.captureTab = async () => {
    count++;
    return { ok: false, error: { code: "FRAME_SUBSCRIPTION_TIMEOUT" } };
  };
  await assert.rejects(captureBossResumeLongScreenshot(1, {
    logContext: context, shouldAbort: () => count > 0
  }), { code: "TASK_STOPPED" });
  assert.equal(count, 1);
  assert.deepEqual(spans, []);
});

for (const safe of [true, false]) {
  test("主进程拖动超时，复测前须确认已释放鼠标 " + safe, async t => {
    const { spans, rows } = simulateSearchScroll(t, "normal");
    const api = window.api.automation;
    let n = 0;
    api.sendCdp = assert.fail;
    api.cancelResumeDrag = async () => {};
    api.resumeDrag = async opts => {
      assert.ok(opts.deadline <= Date.now() + 5000);
      n++;
      if (n === 2) return { ok: false, safe, stage: "MOVE", code: "CDP_INPUT_TIMEOUT", durationMs: 3000 };
      return { ok: true, safe: true, stage: "RELEASE", eventCount: 4 };
    };
    const pending = captureBossResumeLongScreenshot(1, { logContext: context });
    if (safe) {
      assert.equal((await pending).height, 1400);
    } else {
      await assert.rejects(pending, { code: "INPUT_UNCONFIRMED" });
      assert.equal(n, 2);
      assert.deepEqual(spans, []);
    }
    const event = rows.find(row => row.step === "screenshot.input" && row.phase === "FAILED");
    assert.equal(event.mainDurationMs, 3000);
    assert.equal(event.inputSafe, safe);
  });
}

test("三轮首屏取帧耗尽时保留失败码，不切换截图方式", async t => {
  const { spans } = simulateSearchScroll(t, "normal");
  const modes = [];
  window.api.automation.captureTab = async options => {
    modes.push(options.captureMode);
    return { ok: false, error: { code: "FRAME_SUBSCRIPTION_TIMEOUT" } };
  };
  await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
    { code: "FRAME_SUBSCRIPTION_TIMEOUT" });
  assert.deepEqual(modes, Array(3).fill("frameSubscription"));
  assert.deepEqual(spans, []);
});

test("已确认鼠标释放的拖动超时仍可复用 95% 末屏容错", async t => {
  const { spans } = simulateSearchScroll(t, "tail", 70);
  const api = window.api.automation;
  let n = 0;
  api.cancelResumeDrag = async () => {};
  api.resumeDrag = async () => ++n === 3
    ? { ok: false, safe: true, code: "DRAG_TIMEOUT", stage: "MOVE" }
    : { ok: true, safe: true, eventCount: 4, stage: "RELEASE" };
  const result = await captureBossResumeLongScreenshot(1, { logContext: context });
  assert.equal(result.partialReason, "TAIL_STALLED");
  assert.deepEqual(spans, [[0, 740], [740, 590]]);
});

test("原始帧分别记录 IPC、解码、裁剪与导出，主进程时间包含在 IPC 内", async t => {
  const { rows, advance } = simulateSearchScroll(t, "normal");
  window.api.automation.captureTab = async () => {
    advance(30);
    return { ok: true, data: {
      rawFrame: true, base64: "AAAA", sourceViewport: { width: 500, height: 740 },
      mainDurationMs: 17, mainBase64Ms: 3
    } };
  };
  globalThis.Image.prototype.decode = async () => advance(11);
  globalThis.document.createElement = () => ({
    getContext: () => ({
      drawImage: () => advance(4), fillRect() {},
      getImageData: () => ({ data: [0, 0, 0, 255, 255, 255, 255, 255] })
    }),
    toDataURL: () => {
      advance(9);
      return "data:image/png;base64,AAAA";
    }
  });
  await captureBossResumeLongScreenshot(1, { logContext: context });
  const frames = rows.filter(row => row.step === "screenshot.frame");
  assert.equal(frames.length, 2);
  for (const row of frames) {
    assert.equal(row.frameStage, "PNG_EXPORT");
    assert.deepEqual([row.ipcMs, row.mainDurationMs, row.mainBase64Ms, row.decodeMs,
      row.canvasCropMs, row.pngExportMs, row.durationMs], [30, 17, 3, 11, 4, 9, 54]);
    assert.equal(row.base64, undefined);
  }
});

for (const stage of ["IPC", "DECODE", "CANVAS_CROP", "PNG_EXPORT"]) {
  test("分片超时保留最后阶段及耗时 " + stage, async t => {
    const { rows, advance } = simulateSearchScroll(t, "normal");
    const stall = current => {
      if (stage !== current) return;
      advance(17000);
      throw Object.assign(new Error(), { code: "RESUME_SLICE_TIMEOUT" });
    };
    window.api.automation.captureTab = async () => {
      stall("IPC");
      return { ok: true, data: {
        rawFrame: true, base64: "AAAA", sourceViewport: { width: 500, height: 740 }
      } };
    };
    globalThis.Image.prototype.decode = async () => stall("DECODE");
    globalThis.document.createElement = () => ({
      getContext: () => ({ drawImage: () => stall("CANVAS_CROP") }),
      toDataURL: () => stall("PNG_EXPORT")
    });
    await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
      { code: "RESUME_SLICE_TIMEOUT" });
    const row = rows.find(item => item.step === "screenshot.frame");
    assert.equal(row.frameStage, stage);
    assert.equal(row.phase, "FAILED");
    const keys = ["ipcMs", "decodeMs", "canvasCropMs", "pngExportMs"];
    const index = ["IPC", "DECODE", "CANVAS_CROP", "PNG_EXPORT"].indexOf(stage);
    keys.forEach((key, i) => assert.equal(row[key], i > index ? undefined : i === index ? 17000 : 0));
  });
}

test("分段字段限于搜索取帧事件，不接收未知阶段、负数或图片内容", () => {
  const event = { group: "search", step: "screenshot.frame", phase: "FAILED" };
  assert.deepEqual(sanitizeEvent({ ...event, frameStage: "UNKNOWN", decodeMs: -1,
    ipcMs: "AAAA", canvasCropMs: 0.3, pngExportMs: Infinity, base64: "AAAA" }), event);
  const other = { ...event, step: "screenshot.scroll" };
  assert.deepEqual(sanitizeEvent({ ...other, frameStage: "IPC", ipcMs: 1 }), other);
});

test("解码尚未返回时触发截止信号，保留等待时间且迟到结果不追加帧日志", async t => {
  const { rows, advance } = simulateSearchScroll(t, "normal");
  let current, finishDecode;
  t.mock.method(AbortSignal, "timeout", () => {
    current = new AbortController();
    return current.signal;
  });
  window.api.automation.captureTab = async () => ({
    ok: true, data: { rawFrame: true, base64: "AAAA", sourceViewport: { width: 500, height: 740 } }
  });
  globalThis.Image.prototype.decode = () => new Promise(resolve => {
    finishDecode = resolve;
    advance(16000);
    current.abort();
  });
  await assert.rejects(captureBossResumeLongScreenshot(1, { logContext: context }),
    { code: "RESUME_SLICE_TIMEOUT" });
  finishDecode();
  await new Promise(resolve => setImmediate(resolve));
  const frames = rows.filter(row => row.step === "screenshot.frame");
  assert.equal(frames.length, 1);
  assert.equal(frames[0].frameStage, "DECODE");
  assert.equal(frames[0].decodeMs, 16000);
  assert.equal(frames[0].canvasCropMs, undefined);
});
