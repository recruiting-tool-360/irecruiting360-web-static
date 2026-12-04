import { stableReplyHash } from "./aiRecruitReplyTask.js";

export const ATTACHMENT_TERMINAL_RESULT_STATUSES = Object.freeze([
  "COMPLETED",
  "SKIPPED",
  "FAILED",
  "PENDING_CONFIRM"
]);

function stableAttachmentUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  try {
    const url = new URL(text, "https://www.zhipin.com");
    return `${url.origin}${url.pathname}`;
  } catch {
    return text.split(/[?#]/, 1)[0];
  }
}

export function buildReplyAttachmentRef({
  conversationId,
  externalMessageId,
  fileName,
  mime,
  size,
  url
}) {
  const source = [
    String(conversationId || ""),
    String(externalMessageId || ""),
    String(fileName || ""),
    String(mime || ""),
    String(size || ""),
    stableAttachmentUrl(url)
  ].join("|");
  return `boss_attachment_${stableReplyHash(source)}`;
}

export function readExistingAttachmentRef(candidate) {
  return String(candidate?.actionState?.attachment?.ref || "").trim();
}

export function buildReplyAttachmentPayload(identity, conversation, attachment, fileId) {
  return {
    ...identity,
    conversationId: conversation.conversationId,
    candidateRef: conversation.candidateRef,
    attachmentRef: attachment.attachmentRef,
    fileId,
    fileName: attachment.fileName || "boss-reply.png",
    mime: attachment.mime || "image/png",
    size: attachment.size ?? null,
    occurredAt: new Date().toISOString()
  };
}

export function buildReplyImportResultPayload(
  identity,
  replyTaskCandidateId,
  importResult
) {
  return {
    ...identity,
    replyTaskCandidateId,
    status: importResult.status,
    resumeInfoId: importResult.resumeInfoId || null,
    recruitCandidateId: importResult.recruitCandidateId || null,
    applicationId: importResult.applicationId || null,
    resultCode: importResult.resultCode || null,
    resultMessage: importResult.resultMessage || null,
    duplicate: importResult.duplicate === true,
    occurredAt: new Date().toISOString()
  };
}

export function isReplyAttachmentTerminal(status) {
  const normalized = String(status?.resultStatus || "").trim().toUpperCase();
  const detail = String(status?.detailStatus || "").trim().toUpperCase();
  const importStatus = String(status?.importStatus || "").trim().toUpperCase();
  return (
    status?.scorePass === true ||
    ATTACHMENT_TERMINAL_RESULT_STATUSES.includes(normalized) ||
    ATTACHMENT_TERMINAL_RESULT_STATUSES.includes(detail) ||
    ATTACHMENT_TERMINAL_RESULT_STATUSES.includes(importStatus)
  );
}

export function shouldImportReplyAttachment(status) {
  return (
    status?.scorePass === true &&
    !["IMPORTING", "SUCCESS", "REPEATED", "PENDING_CONFIRM"].includes(
      String(status?.importStatus || "").toUpperCase()
    )
  );
}

export function base64ToArrayBuffer(base64) {
  const raw = String(base64 || "").trim();
  if (!raw) return new ArrayBuffer(0);
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

export default {
  buildReplyAttachmentRef,
  buildReplyAttachmentPayload,
  buildReplyImportResultPayload,
  isReplyAttachmentTerminal,
  shouldImportReplyAttachment,
  base64ToArrayBuffer
};
