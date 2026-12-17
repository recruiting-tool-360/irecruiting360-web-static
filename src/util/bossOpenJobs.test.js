import test from "node:test";
import assert from "node:assert/strict";
import {
  matchesBossOpenJobsPage,
  probeBossOpenJobsTab,
  startBossResponseWaitStep,
} from "./automation/bossSnapshotCollector.js";

test("按文本识别 iframe 内的开放中，兼容已选中、未选中和缺失", () => {
  let active = false;
  const tab = {
    textContent: " 开放中 ",
    getClientRects: () => [{}],
    classList: { contains: key => key === "active" && active },
    setAttribute(key, value) { this[key] = value; },
  };
  const tabs = [{ textContent: "全部" }, tab];
  const frame = {
    getClientRects: () => [{}],
    contentDocument: { querySelectorAll: key => key === "iframe" ? [] : tabs },
  };
  const doc = { querySelectorAll: key => key === "iframe" ? [frame] : [] };
  const probe = new Function("document", "return (" + probeBossOpenJobsTab.toString() + ")()");
  assert.deepEqual(probe(doc), { active: false });
  assert.equal(tab["data-ikz-open-jobs"], "true");
  active = true;
  assert.deepEqual(probe(doc), { active: true });
  tabs.pop();
  assert.equal(probe(doc), null);
});

test("开放中只接收当前页，排除全部、相似参数和上一页", () => {
  const url = "https://www.zhipin.com/wapi/zpjob/job/data/list?";
  assert.ok(matchesBossOpenJobsPage(url + "position=0&type=5&searchStr=&page=1", 1));
  assert.ok(matchesBossOpenJobsPage(url + "page=2&type=5", 2));
  for (const query of ["type=0&page=1", "type=50&page=1", "page=2&type=5", "other_type=5&page=1"]) {
    assert.equal(matchesBossOpenJobsPage(url + query, 1), false);
  }
});

test("开放中监听传递筛选参数，旧布局不附加筛选", async (t) => {
  const original = globalThis.window;
  t.after(() => { globalThis.window = original; });
  globalThis.window = { api: { siteNetwork: { waitForResponse: opts => opts } } };
  const listen = details => startBossResponseWaitStep("jobs.listen_page", "/wapi/zpjob/job/data/list", 1, 1000, details);
  const query = { type: "5", page: "2" };
  assert.deepEqual((await listen({ query })).query, query);
  assert.equal((await listen({})).query, undefined);
});
