import assert from "node:assert/strict";
import test from "node:test";

import { resolveProfileSaveResult } from "./profilePersistence.js";

const submittedPayload = {
  structured: [{ dimension: "AGE", rule_type: "HARD_REQUIREMENT" }],
  tagContent: [{ dimension: "PROFESSIONAL_SKILLS", selected: ["Java"] }]
};

test("returns the authoritative profile source and version returned by recruit", () => {
  const result = resolveProfileSaveResult(
    {
      success: "success",
      data: {
        status: "READY",
        profileVersion: "V8",
        structured: [{ dimension: "AGE", rule_type: "VETO" }],
        tagContent: [{ dimension: "PROFESSIONAL_SKILLS", selected: ["Go"] }]
      }
    },
    submittedPayload
  );

  assert.equal(result.ok, true);
  assert.equal(result.version, "V8");
  assert.equal(result.profileSource.structured[0].rule_type, "VETO");
  assert.deepEqual(result.profileSource.tagContent[0].selected, ["Go"]);
});

test("rejects business failure without applying submitted content", () => {
  const result = resolveProfileSaveResult(
    { success: "fail", errorCode: "USER_001", errorMessage: "保存失败" },
    submittedPayload
  );

  assert.equal(result.ok, false);
  assert.equal(result.errorCode, "USER_001");
  assert.equal(result.profileSource, undefined);
});

test("rejects a non-ready profile returned after saving", () => {
  const result = resolveProfileSaveResult(
    { success: "success", data: { status: "PROFILE_NOT_FOUND" } },
    submittedPayload
  );

  assert.equal(result.ok, false);
  assert.equal(result.errorCode, "PROFILE_NOT_FOUND");
});

test("returns submitted source only after an explicit ready response", () => {
  const result = resolveProfileSaveResult(
    { success: "success", data: { status: "READY" } },
    submittedPayload
  );

  assert.equal(result.ok, true);
  assert.deepEqual(result.profileSource.structured, submittedPayload.structured);
  assert.deepEqual(result.profileSource.tagContent, submittedPayload.tagContent);
});
