import test from "node:test";
import assert from "node:assert/strict";

import {
  AiRecruitApiError,
  assertAiRecruitApiSuccess,
  normalizeAiRecruitApiError,
  serializeAiRecruitApiError,
} from "./aiRecruitApiError.js";

test("normalizes business errors with stable codes", () => {
  const error = normalizeAiRecruitApiError({
    success: "fail",
    errorCode: "SSO_COMPANY_MISMATCH",
    errorMessage: "company mismatch",
  });
  assert.equal(error.code, "SSO_COMPANY_MISMATCH");
  assert.equal(error.retryable, false);
  assert.deepEqual(serializeAiRecruitApiError(error), {
    code: "SSO_COMPANY_MISMATCH",
    message: "company mismatch",
    retryable: false,
    status: null,
  });
});

test("marks session context changes as retryable", () => {
  assert.equal(
    normalizeAiRecruitApiError({ errorCode: "SESSION_CONTEXT_CHANGED" }).retryable,
    true
  );
});

test("extracts stable prefilter codes from generic USER_001 envelopes", () => {
  const error = normalizeAiRecruitApiError({
    success: "fail",
    errorCode: "USER_001",
    errorMessage: "PREFILTER_BATCH_CONFLICT: 同一 prefilterBatchNo 对应了不同候选人",
  });
  assert.equal(error.code, "PREFILTER_BATCH_CONFLICT");
  assert.equal(
    error.message,
    "PREFILTER_BATCH_CONFLICT: 同一 prefilterBatchNo 对应了不同候选人"
  );
});

test("throws a typed error for failed API envelopes", () => {
  assert.throws(
    () =>
      assertAiRecruitApiSuccess(
        { success: "fail", errorCode: "COMPANY_MAPPING_NOT_FOUND" },
        { fallbackCode: "CLIENT_SESSION_OPEN_FAILED" }
      ),
    (error) =>
      error instanceof AiRecruitApiError &&
      error.code === "COMPANY_MAPPING_NOT_FOUND" &&
      error.retryable === false
  );
});

test("returns response data for successful envelopes", () => {
  assert.deepEqual(
    assertAiRecruitApiSuccess({ success: "success", data: { clientSessionId: "s1" } }),
    { clientSessionId: "s1" }
  );
});
