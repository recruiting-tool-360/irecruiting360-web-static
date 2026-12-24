import test from "node:test";
import assert from "node:assert/strict";

import {
  getBossRecommendDetailFailureCode,
  isBossRecommendDetailLoadingOcclusion,
  isBossRecommendDetailLoadingState,
  isBossRecommendDetailOpenRetryableError,
  resolveBossRecommendDetailPhase
} from "./bossRecommendDetailRecovery.js";
import {
  isBossResumeScrollerRetryableError,
  isReplyAttachmentBottomCovered,
  isSearchTailStalled,
  recoverSearchFirstSlice,
  resolveBossReplyAttachmentScrollMetrics,
  resolveBossReplyAttachmentStitchRatio,
  resolveBossResumeDetailReadiness
} from "./bossResumeScreenshot.js";

test("waits for the detail container before waiting for the resume canvas", () => {
  assert.equal(
    resolveBossRecommendDetailPhase({ detailOpen: false, resumeReady: false }),
    "OPENING"
  );
  assert.equal(
    resolveBossRecommendDetailPhase({ detailOpen: true, resumeReady: false }),
    "CANVAS_WAITING"
  );
  assert.equal(
    resolveBossRecommendDetailPhase({ detailOpen: true, resumeReady: true }),
    "READY"
  );
});

test("distinguishes detail-open timeout from canvas timeout", () => {
  assert.equal(
    getBossRecommendDetailFailureCode({ detailOpen: false, resumeReady: false }),
    "DETAIL_OPEN_TIMEOUT"
  );
  assert.equal(
    getBossRecommendDetailFailureCode({ detailOpen: true, resumeReady: false }),
    "DETAIL_CANVAS_TIMEOUT"
  );
  assert.equal(
    getBossRecommendDetailFailureCode({ detailOpen: true, resumeReady: true }),
    "DETAIL_READY"
  );
});

test("retries only recoverable slow-detail failures", () => {
  assert.equal(
    isBossRecommendDetailOpenRetryableError({
      code: "DETAIL_CANVAS_TIMEOUT"
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailOpenRetryableError({
      message: "clickOnTab failed (ELEMENT_NOT_STABLE): target"
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailOpenRetryableError({
      code: "ELEMENT_OCCLUDED",
      message:
        'clickOnTab failed (ELEMENT_OCCLUDED): hit=div.dialog-wrap text="正在加载中..."'
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailOpenRetryableError({
      code: "BOSS_ENTITLEMENT_REQUIRED"
    }),
    false
  );
  assert.equal(
    isBossRecommendDetailOpenRetryableError({ code: "TASK_STOPPED" }),
    false
  );
  assert.equal(
    isBossRecommendDetailOpenRetryableError({ code: "TAB_NOT_FOUND" }),
    false
  );
});

test("recognizes only detail loading overlays as transient occlusions", () => {
  assert.equal(
    isBossRecommendDetailLoadingOcclusion({
      code: "ELEMENT_OCCLUDED",
      message:
        'element is covered; hit=div.dialog-wrap text="正在加载中..."'
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailLoadingOcclusion({
      code: "ELEMENT_OCCLUDED",
      message: 'element is covered; hit=iframe. text=""'
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailLoadingOcclusion({
      code: "ELEMENT_OCCLUDED",
      message: "element is covered; hit=div.vip-mask"
    }),
    false
  );
  assert.equal(
    isBossRecommendDetailLoadingOcclusion({
      code: "ELEMENT_NOT_STABLE",
      message: "正在加载中"
    }),
    false
  );
  assert.equal(
    isBossRecommendDetailLoadingState({
      found: true,
      visible: true,
      className: "dialog-wrap active",
      text: "正在加载中..."
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailLoadingState({
      found: true,
      visible: true,
      className: "loading-mask",
      text: ""
    }),
    true
  );
  assert.equal(
    isBossRecommendDetailLoadingState({
      found: true,
      visible: false,
      className: "dialog-wrap active",
      text: "正在加载中..."
    }),
    false
  );
});

test("reopens the detail when the resume canvas disappears before capture", () => {
  assert.equal(
    isBossResumeScrollerRetryableError({ code: "RESUME_CANVAS_NOT_FOUND" }),
    true
  );
  assert.equal(
    isBossResumeScrollerRetryableError({ code: "BOSS_ENTITLEMENT_REQUIRED" }),
    false
  );
});

test("separates rendered detail layout from screenshot viewport readiness", () => {
  assert.deepEqual(
    resolveBossResumeDetailReadiness({
      ok: false,
      code: "RESUME_NOT_VISIBLE",
      readiness: {
        layoutReady: true,
        viewportReady: false
      }
    }),
    {
      layoutReady: true,
      viewportReady: false
    }
  );
  assert.deepEqual(
    resolveBossResumeDetailReadiness({
      ok: true,
      readiness: {
        layoutReady: true,
        viewportReady: true
      }
    }),
    {
      layoutReady: true,
      viewportReady: true
    }
  );
});

test("keeps legacy rendered canvas states layout-ready for viewport recovery", () => {
  assert.deepEqual(
    resolveBossResumeDetailReadiness({
      ok: false,
      detailScrollerReady: true,
      diagnostics: {
        selectedCanvasBitmap: {
          width: 758,
          height: 2314
        }
      },
      rootBounds: {
        height: 1426
      }
    }),
    {
      layoutReady: true,
      viewportReady: false
    }
  );
});

test("resolves the BOSS PDF scroller range and bottom state", () => {
  assert.deepEqual(
    resolveBossReplyAttachmentScrollMetrics({
      scrollTop: 295,
      scrollHeight: 2166,
      clientHeight: 834
    }),
    {
      scrollTop: 295,
      scrollHeight: 2166,
      clientHeight: 834,
      maxScrollTop: 1332,
      remainingScrollTop: 1037,
      scrollable: true,
      atTop: false,
      atBottom: false
    }
  );
  assert.equal(
    resolveBossReplyAttachmentScrollMetrics({
      scrollTop: 1332,
      scrollHeight: 2166,
      clientHeight: 834
    }).atBottom,
    true
  );
});

test("uses the real PDF scroll delta for attachment stitching", () => {
  assert.deepEqual(
    resolveBossReplyAttachmentStitchRatio({
      beforeScrollTop: 0,
      afterScrollTop: 295,
      viewportHeight: 834
    }),
    {
      scrollDelta: 295,
      ratio: 295 / 834
    }
  );
  assert.equal(
    resolveBossReplyAttachmentStitchRatio({
      beforeScrollTop: 295,
      afterScrollTop: 295,
      viewportHeight: 834
    }),
    null
  );
});

test("附件末屏仅在滚动到底且实际覆盖差值不超过 1px 时完成", () => {
  const page = { innerScrollHeight: 4260, innerClientHeight: 731, innerScrollTop: 3528.571533203125 };
  assert.equal(isReplyAttachmentBottomCovered(page, 4259.571533203125), true);
  assert.equal(isReplyAttachmentBottomCovered({ ...page, innerScrollTop: 3528 }, 4259), true);
  assert.equal(isReplyAttachmentBottomCovered(page, 4258.99), false);
  assert.equal(isReplyAttachmentBottomCovered({ ...page, innerScrollTop: 3527 }, 4259.9), false);
  assert.equal(isReplyAttachmentBottomCovered(page, 4261), false);
});

test("搜索首片小幅缺口只重截一次，使用补齐顶部的实际图片", async () => {
  const at = (contentTop) => ({ state: { contentTop } });
  const replacement = at(0);
  for (const offset of [1, 8, 10]) {
    assert.equal(await recoverSearchFirstSlice(at(offset), () => replacement), replacement);
  }
  await assert.rejects(recoverSearchFirstSlice(at(8), () => at(1)), /仍缺少/);
  for (const offset of [0, 11]) {
    const original = at(offset);
    assert.equal(await recoverSearchFirstSlice(original, () => assert.fail()), original);
  }
});

test("搜索末屏复现剩余 10px 拖动回退 1px，保留已连续覆盖的正文", () => {
  for (const [totalHeight, height] of [[8412, 848], [7378, 740]]) {
    const covered = totalHeight - 10;
    const top = covered - height;
    const previous = { ok: true, totalHeight, rect: { width: 500, height }, scrollerIndex: 4,
      scrollHeight: totalHeight, clientHeight: height, scrollTop: top, contentTop: top };
    assert.equal(isSearchTailStalled(previous, covered, previous), true);
    assert.equal(isSearchTailStalled({ ...previous, scrollTop: top - 1, contentTop: top - 1 }, covered, previous), true);
    for (const change of [
      { ok: false }, { scrollerIndex: 2 }, { totalHeight: totalHeight + 1 },
      { rect: { width: 499, height } }, { scrollTop: top - 100 },
      { contentTop: top + 1 }, { contentTop: covered + 1 }
    ]) {
      assert.equal(isSearchTailStalled({ ...previous, ...change }, covered, previous), false);
    }
  }
});
