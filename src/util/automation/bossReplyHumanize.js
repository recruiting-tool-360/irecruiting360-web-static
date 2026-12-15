export const REPLY_OPERATION_DELAY_RANGES = Object.freeze({
  "chat.open": [1000, 2500],
  "chat.job.toggle": [1000, 2500],
  "chat.job.option": [1000, 2000],
  "unread.filter": [1000, 2000],
  "unread.scan": [500, 1100],
  "candidate.reveal": [500, 1100],
  "candidate.open": [1000, 2500],
  "candidate.next": [1000, 3000],
  "attachment.open": [1000, 2000],
  "attachment.close": [1000, 2000],
  "onlineResume.open": [1000, 2000],
  "onlineResume.dwell": [4000, 8000],
  "onlineResume.close": [1000, 2000],
  "reply.input": [1000, 2000],
  "reply.send": [1000, 2000],
  "toolbar.trigger": [1000, 2000],
  "toolbar.confirm": [1000, 2000],
});

const DEFAULT_DELAY_RANGE = Object.freeze([400, 900]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomReplyOperationDelayMs(operation, random = Math.random) {
  const range =
    REPLY_OPERATION_DELAY_RANGES[String(operation || "")] ||
    DEFAULT_DELAY_RANGE;
  const sample = Math.max(0, Math.min(0.999999, Number(random()) || 0));
  return range[0] + Math.floor(sample * (range[1] - range[0] + 1));
}

export async function waitReplyOperationInterval(
  operation,
  { random = Math.random, delay = sleep, onDelay = null } = {}
) {
  const waitMs = randomReplyOperationDelayMs(operation, random);
  if (typeof onDelay === "function") {
    onDelay(waitMs, operation);
  }
  if (waitMs > 0) {
    await delay(waitMs);
  }
  return waitMs;
}

export default {
  randomReplyOperationDelayMs,
  waitReplyOperationInterval,
};
