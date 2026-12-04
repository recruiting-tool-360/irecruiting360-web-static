import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_RECRUIT_SCORE_BATCH_ACTION,
  decideAiRecruitScoreBatchAction
} from "./aiRecruitScoreBatchFlow.js";

const { CONTINUE_SCAN, OPEN_BATCH, STOP } = AI_RECRUIT_SCORE_BATCH_ACTION;

test("continues scanning while a partial batch can fetch more candidates", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 2,
      batchSize: 5,
      scannedCandidateCount: 5,
      canFetchMoreCandidates: true
    }),
    CONTINUE_SCAN
  );
});

test("continues scanning when the current page was entirely rejected", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 0,
      batchSize: 5,
      scannedCandidateCount: 5,
      canFetchMoreCandidates: true
    }),
    CONTINUE_SCAN
  );
});

test("opens a partial tail batch when the candidate list is exhausted", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 2,
      batchSize: 5,
      scannedCandidateCount: 5,
      canFetchMoreCandidates: false
    }),
    OPEN_BATCH
  );
});

test("opens accumulated candidates after the final scan returns an empty list", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 2,
      batchSize: 5,
      scannedCandidateCount: 0,
      canFetchMoreCandidates: false
    }),
    OPEN_BATCH
  );
});

test("does not loop forever when an empty scan still reports more candidates", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 2,
      batchSize: 5,
      scannedCandidateCount: 0,
      canFetchMoreCandidates: true
    }),
    OPEN_BATCH
  );
});

test("opens a full batch immediately", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 5,
      batchSize: 5,
      scannedCandidateCount: 5,
      canFetchMoreCandidates: true
    }),
    OPEN_BATCH
  );
});

test("opens a partial batch before stopping for entitlement exhaustion", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 2,
      batchSize: 5,
      scannedCandidateCount: 2,
      canFetchMoreCandidates: true,
      mustStopAfterBatch: true
    }),
    OPEN_BATCH
  );
});

test("stops only when there are no pending candidates and no scanned candidates", () => {
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 0,
      batchSize: 5,
      scannedCandidateCount: 0,
      canFetchMoreCandidates: false
    }),
    STOP
  );
  assert.equal(
    decideAiRecruitScoreBatchAction({
      pendingCandidateCount: 0,
      batchSize: 5,
      scannedCandidateCount: 5,
      canFetchMoreCandidates: false
    }),
    STOP
  );
});
