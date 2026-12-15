import test from "node:test";
import assert from "node:assert/strict";

import { resolveTaskResultSearchCondition } from "./taskResultCondition.js";

test("task result condition prefers the task channel value", () => {
  assert.deepEqual(
    resolveTaskResultSearchCondition({
      channelSearchConditionId: "channel-condition",
      requestSearchConditionId: "request-condition",
      allowServerFallback: true
    }),
    {
      searchConditionId: "channel-condition",
      source: "CHANNEL"
    }
  );
});

test("task result condition falls back to the request value", () => {
  assert.deepEqual(
    resolveTaskResultSearchCondition({
      channelSearchConditionId: null,
      requestSearchConditionId: "request-condition"
    }),
    {
      searchConditionId: "request-condition",
      source: "REQUEST"
    }
  );
});

test("AI task may defer an empty condition to conversation history", () => {
  assert.deepEqual(
    resolveTaskResultSearchCondition({
      channelSearchConditionId: null,
      requestSearchConditionId: null,
      allowServerFallback: true
    }),
    {
      searchConditionId: null,
      source: "SERVER_CONVERSATION"
    }
  );
});

test("non-AI task keeps searchConditionId required", () => {
  assert.deepEqual(
    resolveTaskResultSearchCondition({
      channelSearchConditionId: "",
      requestSearchConditionId: "0",
      allowServerFallback: false
    }),
    {
      searchConditionId: null,
      source: "MISSING"
    }
  );
});
