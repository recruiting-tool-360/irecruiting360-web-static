import test from "node:test";
import assert from "node:assert/strict";
import { attachmentLayoutChanges, sanitizeEvent } from "../../shared/runtimeLog.mjs";

test("附件布局日志经两端过滤后保留字段及变化前后的精确值", () => {
  const before = { captureRect: { x: 2, y: 3 }, innerScrollHeight: 3190, innerScrollerClass: "pdf" };
  const after = { ...before, captureRect: { x: 2, y: 3.25 }, innerScrollHeight: 3192 };
  const changes = attachmentLayoutChanges(before, after);
  assert.deepEqual(changes, { "captureRect.y": [3, 3.25], innerScrollHeight: [3190, 3192] });
  const event = { group: "reply", step: "attachment.layout", phase: "SCROLL", changes };
  assert.deepEqual(sanitizeEvent(sanitizeEvent(event)), event);
});
