import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_RECRUIT_CHANNEL_CAPABILITY,
  BOSS_AI_RECRUIT_ADAPTER,
  assertAiRecruitAdapterCompatible,
  getAiRecruitAdapterCompatibility,
  supportsAiRecruitCapability,
  validateAiRecruitChannelAdapter,
} from "./aiRecruitChannelAdapter.js";

test("declares the BOSS adapter contract and capabilities", () => {
  assert.equal(validateAiRecruitChannelAdapter(BOSS_AI_RECRUIT_ADAPTER).ok, true);
  assert.equal(BOSS_AI_RECRUIT_ADAPTER.channelCode, "BOSS");
  assert.equal(
    supportsAiRecruitCapability(
      BOSS_AI_RECRUIT_ADAPTER,
      AI_RECRUIT_CHANNEL_CAPABILITY.REPLY_RESUME
    ),
    true
  );
  assert.equal(
    supportsAiRecruitCapability(
      BOSS_AI_RECRUIT_ADAPTER,
      AI_RECRUIT_CHANNEL_CAPABILITY.MULTI_COMPANY_CONTEXT
    ),
    false
  );
});

test("rejects duplicate and unknown capabilities", () => {
  const validation = validateAiRecruitChannelAdapter({
    channelCode: "BOSS",
    adapterVersion: "1.0.0",
    extSchemaVersion: 1,
    contractVersion: 1,
    capabilities: ["AUTO_SEARCH", "AUTO_SEARCH", "UNKNOWN"],
  });
  assert.equal(validation.ok, false);
  assert.match(validation.errors.join("; "), /unknown capability/);
  assert.match(validation.errors.join("; "), /duplicate capability/);
});

test("fails closed for incompatible adapter versions", () => {
  assert.deepEqual(
    getAiRecruitAdapterCompatibility({
      adapterVersion: "2.0.0",
      extSchemaVersion: 1,
    }).reasons,
    ["ADAPTER_VERSION_UNSUPPORTED"]
  );
  assert.throws(
    () =>
      assertAiRecruitAdapterCompatible({
        ...BOSS_AI_RECRUIT_ADAPTER,
        extSchemaVersion: 2,
      }),
    (error) => error.code === "EXT_SCHEMA_VERSION_UNSUPPORTED"
  );
});
