import test from "node:test";
import assert from "node:assert/strict";
import {
  createCollectionStats, recordCollectionResult, collectionOutcome
} from "./recommendCollection.js";
import { buildAiRecruitRecommendFinishPayload } from "./aiRecruitRecommendOutcome.js";

const open = "RESUME_OPEN_FAILED";
const capture = "RESUME_CAPTURE_FAILED";
const upload = "RESUME_UPLOAD_FAILED";
const collect = (...codes) => codes.reduce(recordCollectionResult, createCollectionStats());

test("零尝试和全部成功不产生异常提示", () => {
  assert.equal(collectionOutcome(collect()), null);
  assert.equal(collectionOutcome(collect(null, null)), null);
});

test("跨批连续失败三份仍按部分成功完成，保留分阶段统计", () => {
  const batch = collect(null, open, capture);
  const stats = recordCollectionResult(batch, upload);
  assert.equal(stats.success, 1);
  assert.equal(stats.failed, 3);
  const outcome = collectionOutcome(stats);
  assert.equal(outcome.code, "RESUME_COLLECTION_PARTIAL");
  assert.equal(buildAiRecruitRecommendFinishPayload({ outcome }).status, "COMPLETED");
  assert.match(outcome.message, /打开详情1份、截图1份、上传1份/);
});

test("任务结束时全部采集失败仍提示异常", () => {
  const outcome = collectionOutcome(collect(capture, capture));
  assert.equal(outcome.code, "RESUME_COLLECTION_FAILED");
  assert.equal(buildAiRecruitRecommendFinishPayload({ outcome }).status, "FAILED");
});

test("连续失败后仍可采集成功，部分失败不覆盖其他异常", () => {
  const stats = collect(open, open, capture, upload, null);
  const outcome = collectionOutcome(stats);
  assert.equal(outcome.failed, false);
  assert.equal(buildAiRecruitRecommendFinishPayload({ outcome }).status, "COMPLETED");
  assert.equal(buildAiRecruitRecommendFinishPayload({ outcome, runFailed: true }).status, "FAILED");
});
