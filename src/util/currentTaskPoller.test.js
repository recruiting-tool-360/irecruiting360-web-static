import assert from "node:assert/strict";
import test from "node:test";
import { CurrentTaskPoller } from "./automation/currentTaskPoller.js";

test("keeps polling until a search task is accepted into the local queue", async (t) => {
  const poller = new CurrentTaskPoller();
  t.after(() => poller.stop());

  let current = { taskId: "reply-1", taskKind: "REPLY" };
  poller.start({
    store: {
      state: { SearchTasks: { queue: [] } },
      dispatch: async (action) => {
        if (action === "SearchTasks/resumeFromCurrent") {
          return current.taskKind === "SEARCH";
        }
      },
    },
    taskApi: { getCurrentSearchTask: async () => ({ data: current }) },
  });

  await poller._tick();
  assert.equal(poller.isRunning(), true);

  current = { taskId: "search-1", taskKind: "SEARCH" };
  await poller._tick();
  assert.equal(poller.isRunning(), false);
});
