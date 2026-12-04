import assert from "node:assert/strict";
import test from "node:test";
import {
  BOSS_ENTITLEMENT_REQUIRED,
  classifyBossEntitlementDialog
} from "./bossEntitlementDialog.js";

test("classifies the current entitlement dialog layout", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      currentLayout: true,
      title: "查看权益不足",
      text: "当前账号今日查看权益已用完"
    }),
    "current"
  );
});

test("classifies the legacy VIP2 communication entitlement dialog", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      legacyLayout: true,
      title: "购买VIP账号",
      text: "每日沟通总量 3个 商品需付 ¥428 VIP账号"
    }),
    "legacy"
  );
});

test("does not classify ordinary attachment or publish dialogs as entitlement", () => {
  assert.equal(
    classifyBossEntitlementDialog({
      currentLayout: true,
      title: "附件简历",
      text: "正在加载简历，请稍等"
    }),
    ""
  );
  assert.equal(
    classifyBossEntitlementDialog({
      legacyLayout: true,
      title: "发布职位",
      text: "填写职位信息"
    }),
    ""
  );
  assert.equal(BOSS_ENTITLEMENT_REQUIRED, "BOSS_ENTITLEMENT_REQUIRED");
});
