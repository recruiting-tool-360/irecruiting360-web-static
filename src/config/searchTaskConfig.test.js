import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveAiRecruitScoreBatchSize,
  resolveScoreBatchSize
} from "./searchTaskConfig.js";

test("FILTER_ONLY batch size ignores communication quota", () => {
  assert.equal(
    resolveAiRecruitScoreBatchSize({
      filterMode: "FILTER_ONLY",
      expectedResumeCount: 8,
      effectiveRemainingCount: 0
    }),
    5
  );
  assert.equal(
    resolveAiRecruitScoreBatchSize({
      filterMode: "FILTER_ONLY",
      expectedResumeCount: 3,
      effectiveRemainingCount: 0
    }),
    3
  );
});

test("FILTER_AND_GREET batch size follows current remaining quota", () => {
  assert.equal(
    resolveAiRecruitScoreBatchSize({
      filterMode: "FILTER_AND_GREET",
      expectedResumeCount: 10,
      effectiveRemainingCount: 2
    }),
    2
  );
  assert.equal(
    resolveAiRecruitScoreBatchSize({
      filterMode: "FILTER_AND_GREET",
      expectedResumeCount: 10,
      effectiveRemainingCount: 7
    }),
    5
  );
  assert.equal(
    resolveAiRecruitScoreBatchSize({
      filterMode: "FILTER_AND_GREET",
      expectedResumeCount: 10,
      effectiveRemainingCount: 0
    }),
    0
  );
});

test("unknown or missing filter mode fails closed for greeting quota", () => {
  for (const filterMode of ["", null, undefined, "UNKNOWN"]) {
    assert.equal(
      resolveAiRecruitScoreBatchSize({
        filterMode,
        expectedResumeCount: 10,
        effectiveRemainingCount: null
      }),
      0
    );
  }
});

test("legacy recommendation batch size remains unchanged", () => {
  assert.equal(resolveScoreBatchSize(0), 5);
  assert.equal(resolveScoreBatchSize(3), 3);
  assert.equal(resolveScoreBatchSize(10), 5);
});
