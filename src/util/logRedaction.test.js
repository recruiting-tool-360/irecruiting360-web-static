import assert from "node:assert/strict";
import test from "node:test";

import {
  maskLogIdentifier,
  redactSensitiveLogData,
  sanitizeLogText,
  sanitizeLogUrl,
  summarizeErrorForLog,
} from "./logRedaction.js";

test("sanitizeLogUrl removes query, hash and basic auth", () => {
  assert.equal(
    sanitizeLogUrl(
      "https://user:pass@www.zhipin.com/wapi/test?satoken=secret#section"
    ),
    "https://www.zhipin.com/wapi/test?<redacted>"
  );
  assert.equal(
    sanitizeLogUrl("https://www.zhipin.com/web/chat/job/list"),
    "https://www.zhipin.com/web/chat/job/list"
  );
});

test("maskLogIdentifier keeps only bounded edge characters", () => {
  assert.equal(maskLogIdentifier("535435066"), "535***066");
  assert.equal(maskLogIdentifier("abc"), "abc");
});

test("sanitizeLogText removes PII and token-like values", () => {
  const text = sanitizeLogText(
    "open https://example.com/path?accessToken=abc contact 13800138000 a@b.com satoken=xyz"
  );
  assert.equal(text.includes("abc"), false);
  assert.equal(text.includes("13800138000"), false);
  assert.equal(text.includes("a@b.com"), false);
  assert.equal(text.includes("xyz"), false);
  assert.match(text, /<phone>/);
  assert.match(text, /<email>/);
});

test("redactSensitiveLogData hides sensitive object fields recursively", () => {
  const input = {
    satoken: "secret",
    nested: {
      cookie: "session=abc",
      callbackUrl: "https://example.com/callback?token=abc",
    },
    candidate: {
      name: "张三",
      phone: "13800138000",
    },
    account: {
      externalUserId: "535435066",
      displayName: "张三",
      companyName: "示例公司"
    },
    resumeInfo: {
      content: "private resume body",
    },
    fileUrl: "https://files.example.com/private/resume.pdf?token=abc",
  };
  const result = redactSensitiveLogData(input);
  assert.equal(result.satoken, "<redacted>");
  assert.equal(result.nested.cookie, "<redacted>");
  assert.equal(result.nested.callbackUrl.includes("token=abc"), false);
  assert.equal(result.candidate, "<redacted>");
  assert.equal(result.account.externalUserId, "<redacted>");
  assert.equal(result.account.displayName, "<redacted>");
  assert.equal(result.account.companyName, "<redacted>");
  assert.equal(result.resumeInfo, "<redacted>");
  assert.equal(result.fileUrl, "<redacted>");
});

test("sanitizeLogText redacts JSON-style token fields", () => {
  const text = sanitizeLogText(
    '{"satoken":"secret","accessToken":"abc","message":"ok"}'
  );
  assert.equal(text.includes("secret"), false);
  assert.equal(text.includes("abc"), false);
  assert.match(text, /"satoken":"<redacted>"/);
  assert.match(text, /"accessToken":"<redacted>"/);
});

test("summarizeErrorForLog keeps stable diagnostic fields only", () => {
  const error = Object.assign(new Error("request failed at https://a.test/x?token=1"), {
    code: "NETWORK_ERROR",
  });
  const result = summarizeErrorForLog(error);
  assert.equal(result.code, "NETWORK_ERROR");
  assert.equal(result.message.includes("token=1"), false);
});
