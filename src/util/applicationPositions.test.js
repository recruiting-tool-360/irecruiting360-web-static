import test from "node:test";
import assert from "node:assert/strict";

import {
  filterNonDeletedApplicationPositions,
  isAiRecruitChatEnabled,
  isVisibleApplicationChat
} from "./applicationPositions.js";

test("filters application positions explicitly marked as deleted", () => {
  const positions = filterNonDeletedApplicationPositions([
    { headcountId: "1", isDeleted: false },
    { headcountId: "2", isDeleted: true },
    { headcountId: "3" }
  ]);

  assert.deepEqual(
    positions.map((position) => position.headcountId),
    ["1", "3"]
  );
});

test("requires both position profile and AI recruit switches", () => {
  assert.equal(
    isAiRecruitChatEnabled({ jobProfileEnabled: true, aiRecruitEnabled: true }),
    true
  );
  assert.equal(
    isAiRecruitChatEnabled({ jobProfileEnabled: true, aiRecruitEnabled: false }),
    false
  );
  assert.equal(
    isAiRecruitChatEnabled({ jobProfileEnabled: false, aiRecruitEnabled: true }),
    false
  );
});

test("filters active positions by both AI recruit switches", () => {
  const activeIds = new Set(["1", "2", "3"]);

  assert.equal(
    isVisibleApplicationChat(
      { positionId: "1", jobProfileEnabled: true, aiRecruitEnabled: true },
      activeIds
    ),
    true
  );
  assert.equal(
    isVisibleApplicationChat(
      { positionId: "2", jobProfileEnabled: true, aiRecruitEnabled: false },
      activeIds
    ),
    false
  );
  assert.equal(
    isVisibleApplicationChat(
      { positionId: "4", jobProfileEnabled: true, aiRecruitEnabled: true },
      activeIds
    ),
    false
  );
  assert.equal(
    isVisibleApplicationChat(
      { positionId: "4", jobProfileEnabled: true, aiRecruitEnabled: true },
      null
    ),
    true
  );
});
