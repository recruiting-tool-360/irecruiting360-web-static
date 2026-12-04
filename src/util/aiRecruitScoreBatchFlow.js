export const AI_RECRUIT_SCORE_BATCH_ACTION = Object.freeze({
  CONTINUE_SCAN: "CONTINUE_SCAN",
  OPEN_BATCH: "OPEN_BATCH",
  STOP: "STOP"
});

function nonNegativeInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
}

/**
 * Decide whether the recommendation loop should scan another list page,
 * open a scoring batch, or stop. A partial tail batch is opened whenever no
 * further candidates can be fetched, including when the final scan is empty.
 */
export function decideAiRecruitScoreBatchAction({
  pendingCandidateCount = 0,
  batchSize = 1,
  scannedCandidateCount = 0,
  canFetchMoreCandidates = false,
  mustStopAfterBatch = false
} = {}) {
  const pendingCount = nonNegativeInteger(pendingCandidateCount);
  const normalizedBatchSize = Math.max(1, nonNegativeInteger(batchSize));
  const scannedCount = nonNegativeInteger(scannedCandidateCount);
  const canFetchMore = canFetchMoreCandidates === true;
  const shouldStopAfterBatch = mustStopAfterBatch === true;

  if (pendingCount >= normalizedBatchSize) {
    return AI_RECRUIT_SCORE_BATCH_ACTION.OPEN_BATCH;
  }

  if (scannedCount > 0 && canFetchMore && !shouldStopAfterBatch) {
    return AI_RECRUIT_SCORE_BATCH_ACTION.CONTINUE_SCAN;
  }

  if (pendingCount > 0) {
    return AI_RECRUIT_SCORE_BATCH_ACTION.OPEN_BATCH;
  }

  return AI_RECRUIT_SCORE_BATCH_ACTION.STOP;
}
