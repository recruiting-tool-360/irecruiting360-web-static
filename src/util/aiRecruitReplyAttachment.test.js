import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReplyAttachmentPayload,
  buildReplyAttachmentRef,
  buildReplyImportResultPayload,
  isReplyAttachmentTerminal,
  readExistingAttachmentRef,
  shouldImportReplyAttachment
} from "./aiRecruitReplyAttachment.js";

const identity = {
  taskId: 91,
  taskChannelId: 101,
  taskType: "REPLY",
  clientSessionId: "session-1",
  sessionEpoch: 3,
  taskLeaseEpoch: 7
};

test("attachment ref is stable and does not expose the source URL", () => {
  const source = {
    conversationId: "conversation-1",
    externalMessageId: "message-1",
    fileName: "resume.pdf",
    mime: "application/pdf",
    size: 1024,
    url: "https://www.zhipin.com/secret/resume.pdf?token=hidden"
  };
  const first = buildReplyAttachmentRef(source);
  const second = buildReplyAttachmentRef(source);
  assert.equal(first, second);
  assert.equal(first.includes("zhipin.com"), false);
  assert.equal(first.includes("token"), false);
});

test("attachment payload carries masked conversation and upload metadata", () => {
  const payload = buildReplyAttachmentPayload(
    identity,
    { conversationId: "conversation-1", candidateRef: "candidate-1" },
    {
      attachmentRef: "boss_attachment_1",
      fileName: "resume.pdf",
      mime: "application/pdf",
      size: 1024
    },
    "file-1"
  );
  assert.equal(payload.taskType, "REPLY");
  assert.equal(payload.fileId, "file-1");
  assert.equal(payload.attachmentRef, "boss_attachment_1");
});

test("attachment payload defaults to the iframe screenshot image", () => {
  const payload = buildReplyAttachmentPayload(
    identity,
    { conversationId: "conversation-1", candidateRef: "candidate-1" },
    { attachmentRef: "boss_attachment_1" },
    "file-1"
  );
  assert.equal(payload.fileName, "boss-reply.png");
  assert.equal(payload.mime, "image/png");
});

test("import result payload carries recruitment trace ids", () => {
  const payload = buildReplyImportResultPayload(identity, 301, {
    status: "SUCCESS",
    resumeInfoId: "resume-info-1",
    recruitCandidateId: "candidate-1",
    applicationId: "application-1"
  });
  assert.equal(payload.replyTaskCandidateId, 301);
  assert.equal(payload.resumeInfoId, "resume-info-1");
  assert.equal(payload.status, "SUCCESS");
});

test("attachment terminal states and import decision are explicit", () => {
  assert.equal(isReplyAttachmentTerminal({ resultStatus: "SCORING" }), false);
  assert.equal(isReplyAttachmentTerminal({ scorePass: true, resultStatus: "SCORING" }), true);
  assert.equal(isReplyAttachmentTerminal({ resultStatus: "FAILED" }), true);
  assert.equal(
    shouldImportReplyAttachment({ scorePass: true, importStatus: "NOT_ATTEMPTED" }),
    true
  );
  assert.equal(
    shouldImportReplyAttachment({ scorePass: true, importStatus: "SUCCESS" }),
    false
  );
});

test("existing attachment ref is read from persisted action state", () => {
  assert.equal(
    readExistingAttachmentRef({ actionState: { attachment: { ref: "attachment-1" } } }),
    "attachment-1"
  );
});
