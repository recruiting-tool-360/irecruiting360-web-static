import test from "node:test";
import assert from "node:assert/strict";

import {
  BOSS_FILTER_DEFAULTS,
  AI_RECRUIT_BOSS_FILTER_DEFAULTS,
  buildBossFilterLabels,
  normalizeAiRecruitBossFilters,
  normalizeBossFilters
} from "./bossSearchFilters.js";

test("historical BOSS filter defaults remain unchanged", () => {
  assert.deepEqual(normalizeBossFilters(null), BOSS_FILTER_DEFAULTS);
});

test("AI recruit filter defaults do not open the BOSS filter panel", () => {
  assert.deepEqual(
    normalizeAiRecruitBossFilters(null),
    AI_RECRUIT_BOSS_FILTER_DEFAULTS
  );
  assert.deepEqual(
    buildBossFilterLabels(normalizeAiRecruitBossFilters(null)),
    []
  );
});

test("AI recruit normalization preserves explicitly configured filters", () => {
  assert.deepEqual(
    normalizeAiRecruitBossFilters({
      activeness: 2,
      viewResume: 1,
      exchangeResume: 0
    }),
    {
      activeness: 2,
      viewResume: 1,
      exchangeResume: 0
    }
  );
});
