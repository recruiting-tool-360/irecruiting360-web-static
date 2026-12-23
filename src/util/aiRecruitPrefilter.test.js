import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_RECRUIT_PREFILTER_BATCH_EVENT,
  allocateAiRecruitPrefilterBatchNo,
  buildAiRecruitPrefilterBatchOutcome,
  doesAiRecruitPrefilterBatchMatchCandidates,
  isAiRecruitPrefilterBatchNoRetryableError,
  normalizeAiRecruitPrefilterBatchMessage,
  normalizeAiRecruitPrefilterStatus,
  readAiRecruitPrefilterBatchNo,
  runAiRecruitPrefilterBatch,
  shouldEnterAiRecruitScoring,
  waitForAiRecruitPrefilterBatchEvent
} from "./aiRecruitPrefilter.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    }
  };
}

const expected = {
  taskId: 91,
  taskChannelId: 101,
  prefilterBatchNo: 3
};

function batchMessage(overrides = {}) {
  return {
    scenario: AI_RECRUIT_PREFILTER_BATCH_EVENT,
    data: {
      taskId: 91,
      taskChannelId: 101,
      prefilterBatchNo: 3,
      status: "COMPLETED",
      results: [],
      ...overrides
    }
  };
}

test("prefilter keeps PASS and UNKNOWN but rejects failed hard rules", () => {
  assert.equal(shouldEnterAiRecruitScoring("pass"), true);
  assert.equal(shouldEnterAiRecruitScoring("unknown"), true);
  assert.equal(shouldEnterAiRecruitScoring("rejected"), false);
  assert.equal(normalizeAiRecruitPrefilterStatus("unexpected"), "UNKNOWN");
});

test("prefilter batch event must match task, channel and batch", () => {
  assert.ok(normalizeAiRecruitPrefilterBatchMessage(batchMessage(), expected));
  assert.equal(
    normalizeAiRecruitPrefilterBatchMessage(batchMessage({ taskId: 92 }), expected),
    null
  );
  assert.equal(
    normalizeAiRecruitPrefilterBatchMessage(batchMessage({ taskChannelId: 102 }), expected),
    null
  );
  assert.equal(
    normalizeAiRecruitPrefilterBatchMessage(batchMessage({ prefilterBatchNo: 4 }), expected),
    null
  );
  assert.equal(
    normalizeAiRecruitPrefilterBatchMessage(
      batchMessage({
        status: "PENDING",
        results: [{ uniqSign: "rec_626672187", prefilterStatus: "PASS" }]
      }),
      expected
    ),
    null
  );
});

test("prefilter batch event must overlap the submitted candidate identities", () => {
  const candidates = [{ uniqSign: "rec_626672187", candidate: {} }];
  assert.equal(
    doesAiRecruitPrefilterBatchMatchCandidates(
      { results: [{ uniqSign: "rec_626672187" }] },
      candidates
    ),
    true
  );
  assert.equal(
    doesAiRecruitPrefilterBatchMatchCandidates(
      { results: [{ uniqSign: "rec_613730031" }] },
      candidates
    ),
    false
  );
  assert.equal(
    normalizeAiRecruitPrefilterBatchMessage(
      batchMessage({
        results: [{ uniqSign: "rec_613730031", prefilterStatus: "PASS" }]
      }),
      { ...expected, candidates }
    ),
    null
  );
  assert.equal(
    doesAiRecruitPrefilterBatchMatchCandidates({ results: [] }, candidates),
    false
  );
});

test("prefilter batch numbers persist across page restarts and advance monotonically", () => {
  const storage = memoryStorage();
  const first = allocateAiRecruitPrefilterBatchNo({
    storage,
    taskChannelId: 2345,
    persistedBatchNo: 1
  });
  const afterRestart = allocateAiRecruitPrefilterBatchNo({
    storage,
    taskChannelId: 2345,
    persistedBatchNo: 0
  });

  assert.equal(first, 2);
  assert.equal(afterRestart, 3);
  assert.equal(readAiRecruitPrefilterBatchNo(storage, 2345), 3);
});

test("recognizes retryable prefilter batch number conflicts", () => {
  assert.equal(
    isAiRecruitPrefilterBatchNoRetryableError({
      code: "PREFILTER_BATCH_CONFLICT"
    }),
    true
  );
  assert.equal(
    isAiRecruitPrefilterBatchNoRetryableError({
      message: "STALE_PREFILTER_BATCH: prefilterBatchNo 小于已处理的批次号"
    }),
    true
  );
  assert.equal(
    isAiRecruitPrefilterBatchNoRetryableError({
      code: "PREFILTER_BATCH_DUPLICATE_COMPLETED"
    }),
    false
  );
  assert.equal(
    isAiRecruitPrefilterBatchNoRetryableError(new Error("gateway timeout")),
    false
  );
});

test("batch outcome maps results by uniqSign and fails open only missing results", () => {
  const outcome = buildAiRecruitPrefilterBatchOutcome({
    candidates: [
      { uniqSign: "rec_1", localCandidate: "one" },
      { uniqSign: "rec_2", localCandidate: "two" },
      { uniqSign: "rec_3", localCandidate: "three" }
    ],
    received: true,
    prefilterBatchNo: 3,
    event: {
      results: [
        { uniqSign: "rec_1", prefilterStatus: "PASS", hardRulePass: true },
        { uniqSign: "rec_2", prefilterStatus: "REJECTED", hardRulePass: false }
      ]
    }
  });

  assert.deepEqual(
    outcome.results.map((item) => [item.uniqSign, item.status, item.eligible]),
    [
      ["rec_1", "PASS", true],
      ["rec_2", "REJECTED", false],
      ["rec_3", "UNKNOWN", true]
    ]
  );
  assert.equal(outcome.accepted.length, 2);
  assert.equal(outcome.rejected.length, 1);
  assert.equal(outcome.unknown.length, 1);
});

test("batch waiter registers before submit and resolves the matching event", async () => {
  const calls = [];
  let listener = null;
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    request: { channelCode: "BOSS" },
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: (callback) => {
          calls.push("subscribe");
          listener = callback;
        },
        unsubscribe: () => calls.push("unsubscribe")
      }),
    submit: async (payload) => {
      calls.push("submit");
      assert.equal(payload.prefilterBatchNo, 3);
      listener(
        batchMessage({
          results: [{ uniqSign: "rec_1", prefilterStatus: "PASS" }]
        })
      );
    }
  });

  assert.deepEqual(calls.slice(0, 2), ["subscribe", "submit"]);
  assert.equal(outcome.received, true);
  assert.equal(outcome.accepted.length, 1);
});

test("batch waiter ignores a same-number event for different candidates", async () => {
  let listener = null;
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_2", candidate: {} }],
    timeoutMs: 50,
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: (callback) => {
          listener = callback;
        },
        unsubscribe: () => {}
      }),
    submit: async () => {
      listener(
        batchMessage({
          results: [{ uniqSign: "rec_1", prefilterStatus: "PASS" }]
        })
      );
      listener(
        batchMessage({
          results: [{ uniqSign: "rec_2", prefilterStatus: "PASS" }]
        })
      );
    }
  });

  assert.equal(outcome.received, true);
  assert.deepEqual(
    outcome.results.map((item) => [item.uniqSign, item.status]),
    [["rec_2", "PASS"]]
  );
});

test("batch waiter times out without allowing the crawl loop to continue", async () => {
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    timeoutMs: 5,
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: () => {},
        unsubscribe: () => {}
      }),
    submit: async () => {}
  });

  assert.equal(outcome.received, false);
  assert.equal(outcome.timedOut, true);
});

test("matching SSE wins even when the submit HTTP response fails late", async () => {
  let listener = null;
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: (callback) => {
          listener = callback;
        },
        unsubscribe: () => {}
      }),
    submit: async () => {
      listener(
        batchMessage({
          results: [{ uniqSign: "rec_1", prefilterStatus: "PASS" }]
        })
      );
      throw new Error("gateway timeout");
    }
  });

  assert.equal(outcome.received, true);
  assert.equal(outcome.accepted.length, 1);
});

test("submit failure keeps waiting briefly for an asynchronously delivered matching SSE", async () => {
  let listener = null;
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    submitFailureGraceMs: 50,
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: (callback) => {
          listener = callback;
        },
        unsubscribe: () => {}
      }),
    submit: async () => {
      setTimeout(() => {
        listener(
          batchMessage({
            results: [{ uniqSign: "rec_1", prefilterStatus: "PASS" }]
          })
        );
      }, 5);
      throw new Error("gateway timeout");
    }
  });

  assert.equal(outcome.received, true);
  assert.equal(outcome.error, null);
  assert.equal(outcome.accepted.length, 1);
});

test("submit failure returns the request error after the SSE grace period", async () => {
  const submitError = new Error("gateway timeout");
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    submitFailureGraceMs: 5,
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: () => {},
        unsubscribe: () => {}
      }),
    submit: async () => {
      throw submitError;
    }
  });

  assert.equal(outcome.received, false);
  assert.equal(outcome.timedOut, false);
  assert.equal(outcome.error, submitError);
});

test("retryable batch-number failures return immediately without SSE grace wait", async () => {
  const submitError = new Error(
    "PREFILTER_BATCH_CONFLICT: 同一 prefilterBatchNo 对应了不同候选人"
  );
  submitError.code = "PREFILTER_BATCH_CONFLICT";
  const startedAt = Date.now();
  const outcome = await runAiRecruitPrefilterBatch({
    ...expected,
    candidates: [{ uniqSign: "rec_1", candidate: {} }],
    submitFailureGraceMs: 5_000,
    shouldWaitAfterSubmitFailure: (error) =>
      !isAiRecruitPrefilterBatchNoRetryableError(error),
    waitForCompletion: (options) =>
      waitForAiRecruitPrefilterBatchEvent({
        ...options,
        subscribe: () => {},
        unsubscribe: () => {}
      }),
    submit: async () => {
      throw submitError;
    }
  });

  assert.equal(outcome.received, false);
  assert.equal(outcome.error, submitError);
  assert.ok(Date.now() - startedAt < 1_000);
});

test("停止任务立即取消预筛等待并移除 SSE 监听", async () => {
  const controller = new AbortController();
  const listeners = new Set();
  const pending = runAiRecruitPrefilterBatch({
    ...expected,
    signal: controller.signal,
    submit: async () => {},
    waitForCompletion: options => waitForAiRecruitPrefilterBatchEvent({
      ...options,
      subscribe: listener => listeners.add(listener),
      unsubscribe: listener => listeners.delete(listener)
    })
  });
  assert.equal(listeners.size, 1);
  controller.abort();
  const outcome = await pending;
  assert.equal(outcome.received, false);
  assert.equal(listeners.size, 0);
});
