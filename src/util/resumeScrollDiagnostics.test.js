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
