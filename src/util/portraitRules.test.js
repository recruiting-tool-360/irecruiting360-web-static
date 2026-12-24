import test from "node:test";
import assert from "node:assert/strict";
import { profileSelectOptions, formatSalaryDisplay, parseSalaryDisplay, parseAgeDisplay, formatAgeDisplay, isProfileCardMessage, sameProfileItems, extractProfile, normalizeProfile, toSaveArrays, validateWeights, validateScoreTotals } from "./portrait/profile.js";
import { matchesProfileBase, profileBase, shouldSaveProfile } from "./portrait/profilePersistence.js";
import { RULE_TYPES } from "./portrait/dimensions.js";

test("三类标签按六种规则往返，不补缺失维度", () => {
  for (const dimension of ["PROFESSIONAL_SKILLS", "SOFT_SKILLS", "WORK_EXPERIENCE"]) {
    for (const { value: rule } of RULE_TYPES) {
      const weight = rule === "WEIGHT_SCORE" ? 37 : null;
      const score = ["BONUS", "PENALTY"].includes(rule) ? 4 : null;
      const tag = { dimension, rule_type: rule, weight, score, display_value: ["示例"] };
      const { items } = normalizeProfile({ tagContent: JSON.stringify([tag]) });
      assert.equal(items.length, 1);
      const saved = toSaveArrays(items);
      assert.deepEqual(saved.structured, []);
      assert.equal(saved.tagContent.length, 1);
      const result = saved.tagContent[0];
      assert.equal(result.rule_type, rule);
      assert.equal(result.weight, weight);
      assert.equal(result.score, score);
      assert.deepEqual(result.display_value, tag.display_value);
    }
  }
});

test("空数组覆盖旧快照，明确不限仍可编辑并回传", () => {
  const stale = { structuredContent: [{ dimension: "AGE" }], tagContent: [{ dimension: "SOFT_SKILLS" }] };
  assert.deepEqual(normalizeProfile({ structured: [], tagContent: [], profile: stale }).items, []);
  const { items } = normalizeProfile({ structured: [{ dimension: "GENDER", display_value: ["不限"] }] });
  assert.equal(items.length, 1);
  assert.deepEqual(toSaveArrays(items).structured[0].display_value, ["不限"]);
});

test("聊天分组的空占位不展示，保留已配置标签与分值", () => {
  const { items } = normalizeProfile({ tagContent: {
    rule_type: "DISPLAY_ONLY",
    professional_skills: [],
    soft_skills: [{ name: "沟通", rule_type: "BONUS", score: 5 }, { name: "协作", rule_type: "BONUS", score: 5 }],
    work_experience_tags: []
  } });
  assert.equal(items.length, 1);
  assert.equal(validateScoreTotals(items).bonusSum, 5);
  const [tag] = toSaveArrays(items).tagContent;
  assert.equal(tag.rule_type, "BONUS");
  assert.equal(tag.score, 5);
  assert.deepEqual(tag.display_value, ["沟通", "协作"]);
});

test("原权重不满足90分时只校验，局部修改不影响其它维度", () => {
  const { items } = normalizeProfile({
    structured: [{ dimension: "AGE", rule_type: "WEIGHT_SCORE", weight: 27 }],
    tagContent: [{ data_type: 10, ruleType: "WEIGHT_SCORING", weight: 32, display_value: ["开发"] },
      { dimension: "WORK_EXPERIENCE", rule_type: "PENALTY", score: 6 }]
  });
  assert.deepEqual(validateWeights(items), { valid: false, sum: 59 });
  items[2].score = 3;
  const payload = toSaveArrays(items);
  assert.equal(payload.structured[0].weight, 27);
  assert.equal(payload.tagContent[0].weight, 32);
  assert.equal(payload.tagContent[0].rule_type, "WEIGHT_SCORE");
  assert.equal(payload.tagContent[1].score, 3);
});

test("搜索仅提交实际编辑和首次发布的聊天画像", () => {
  const message = { positionProfile: { structured: [{ dimension: "AGE" }] } };
  const save = (dirty, published) => shouldSaveProfile({ message, dirty, published });
  assert.equal(save(false, false), false);
  message.profileChanged = false;
  assert.equal(save(false, false), false);
  message.profileChanged = true;
  assert.equal(save(false, false), true);
  assert.equal(save(false, true), false);
  assert.equal(save(true, true), true);
  assert.equal(shouldSaveProfile({ dirty: false, message: { profileChanged: true } }), false);
});

test("刷新与保存回读保留字符串主体ID、版本和状态", () => {
  const view = { subject_id: "1234567890123456789",
    profile: { subjectId: 1234567890123456700, versionCode: "V1", versionStatus: "PUBLISHED" },
    structured: [{ dimension: "GENDER", display_value: ["不限"] }] };
  const latest = extractProfile({ status: "READY", positionHarnessProfileId: view.subject_id, profileVersion: "V1", profile: view });
  const base = profileBase(latest);
  assert.equal(base.expectedProfileId, view.subject_id);
  assert.equal(matchesProfileBase(base, extractProfile(view)), true);
  assert.equal(matchesProfileBase(base, { ...latest, versionCode: "V2" }), false);
  assert.equal(matchesProfileBase(base, { ...latest, subjectId: "2" }), false);
  assert.equal(matchesProfileBase(base, { ...latest, versionStatus: "CANDIDATE" }), false);
  assert.equal(matchesProfileBase(profileBase({}), {}), false);
});

test("聊天草稿比较生成时的基础版本，不沿用当前正式版本", () => {
  const draft = extractProfile({ positionProfile: JSON.stringify({
    subject_id: "51", profile: { versionCode: "V2", versionStatus: "CANDIDATE" },
    tagContent: { soft_skills: [{ name: "沟通", rule_type: "BONUS", score: 5 }] }
  }) });
  const base = profileBase(draft);
  assert.equal(matchesProfileBase(base, draft), true);
  assert.equal(matchesProfileBase(base, { ...draft, versionStatus: "PUBLISHED" }), false);
  assert.equal(matchesProfileBase(base, { ...draft, versionCode: "V3" }), false);
});

test("权重必须逐项为正整数，空项和零分不能被其他维度的90分掩盖", () => {
  const weighted = (weight) => ({ rule_type: "WEIGHT_SCORE", weight });
  for (const value of [null, 0, "", undefined]) {
    assert.equal(validateWeights([weighted(90), weighted(value)]).valid, false);
  }
  assert.equal(validateWeights([weighted(30.5), weighted(59.5)]).valid, false);
  assert.equal(validateWeights([weighted(30), weighted(60)]).valid, true);
});

test("改回原值和标签换序无需保存，改规则、分数或选项仍需保存", () => {
  const age = { dimension: "AGE", rule_type: "WEIGHT_SCORE", weight: 90, display_value: ["30"] };
  const skills = { dimension: "SOFT_SKILLS", rule_type: "BONUS", score: 5, display_value: ["甲", "乙"] };
  const original = [age, skills];
  assert.ok(sameProfileItems(original, [
    { ...skills, display_value: ["乙", "甲"], weight: null },
    { ...age, weight: "90.0", score: null, dataTypeValue: null }
  ]));
  for (const edit of [{ score: 6 }, { rule_type: "PENALTY" }, { display_value: ["甲"] }]) {
    assert.ok(!sameProfileItems(original, [age, { ...skills, ...edit }]));
  }
  assert.ok(!sameProfileItems(original, [skills, { ...age, weight: 80 }]));
  assert.ok(!sameProfileItems(original, [skills]));
});

test("多选换序不改变画像，知识库 ID 和区间顺序仍有意义", () => {
  const city = { dimension: "EXPECT_CITY", display_value: ["甲", "乙"],
    dataTypeValue: [{ dataTypeId: 1 }, { dataTypeId: 2 }] };
  assert.ok(sameProfileItems([city], [{ ...city, display_value: ["乙", "甲"],
    dataTypeValue: [...city.dataTypeValue].reverse() }]));
  assert.ok(!sameProfileItems([city], [{ ...city, dataTypeValue: [{ dataTypeId: 3 }] }]));
  const age = { dimension: "AGE", display_value: ["20", "30"] };
  assert.ok(!sameProfileItems([age], [{ ...age, display_value: ["30", "20"] }]));
});

test("主动查看画像兼容实时和历史消息，普通附带画像的回复不生成卡片", () => {
  for (const showProfileCard of [true, "true"]) {
    assert.equal(isProfileCardMessage({ type: "bot", showProfileCard, searchReady: false }), true);
  }
  assert.equal(isProfileCardMessage({ type: "bot", showProfileCard: "false", positionProfile: {} }), false);
  assert.equal(isProfileCardMessage({ type: "bot", content: "旧卡片[&AI_SEARCH&]" }), true);
  assert.equal(isProfileCardMessage({ type: "user", content: "[&AI_SEARCH&]" }), false);
});

test("主动查看保留顶层分值和标签组，空组不会从旧快照补回", () => {
  const view = extractProfile({
    structured: [{ dimension: "FIRST_EDUCATION", rule_type: "WEIGHT_SCORE", weight: 75 }],
    tagContent: { professional_skills: ["A", "B"].map(name => ({ name, rule_type: "WEIGHT_SCORE", weight: 15 })) },
    profile: { versionCode: "V1", structuredContent: '[{"weight":90}]', tagContent: '[{"dimension":"SOFT_SKILLS"}]' }
  });
  assert.equal(view.structured[0].weight, 75);
  assert.equal(view.tagContent.length, 1);
  assert.equal(view.tagContent[0].weight, 15);
  assert.equal(view.versionCode, "V1");
});

test("年龄滑块按单边限制和年龄区间回显，保留两端不限档位", () => {
  for (const [text, min, max] of [
    ["30岁以下", null, 30], [" 30 岁 及 以下 ", null, 30],
    ["35岁以上", 35, null], ["16岁及以上", 16, null], ["65岁及以下", null, 65],
    ["22-30岁", 22, 30], ["22岁至30岁", 22, 30], ["22 ～ 30 岁", 22, 30],
    ["不限", null, null]
  ]) {
    const expected = { unlimited: min === null && max === null, min, max };
    assert.deepEqual(parseAgeDisplay([text]), expected, text);
    assert.deepEqual(parseAgeDisplay(formatAgeDisplay(expected)), expected);
  }
});

test("仅兼容同维度同规则的历史空分，新增、清空及切换规则必须填分", () => {
  const old = [{ dimension: "MAJOR", rule_type: "BONUS", score: null }];
  assert.equal(validateScoreTotals(old, old).valid, true);
  assert.equal(validateScoreTotals(old, []).valid, false);
  assert.equal(validateScoreTotals(old, [{ ...old[0], score: 5 }]).valid, false);
  assert.equal(validateScoreTotals([{ ...old[0], rule_type: "PENALTY" }], old).valid, false);
  assert.equal(validateScoreTotals([{ ...old[0], dimension: "SCHOOL" }], old).valid, false);
});

test("加减分按正整数独立限额，禁止抵消和自动截断", () => {
  const items = [
    { dimension: "MAJOR", rule_type: "BONUS", score: 6 },
    { dimension: "SCHOOL", rule_type: "BONUS", score: 4 },
    { dimension: "AGE", rule_type: "PENALTY", score: 10 }
  ];
  assert.equal(validateScoreTotals(items).valid, true);
  for (const score of [0, -2, 1.5, 11]) {
    assert.equal(validateScoreTotals([{ ...items[0], score }]).valid, false);
  }
  items[1].score = 5;
  assert.equal(validateScoreTotals(items).bonusValid, false);
  assert.equal(validateScoreTotals(items).penaltyValid, true);
});

test("评分原始格式不能被数值转换或历史空分值绕过", () => {
  const old = { dimension: "SCHOOL", rule_type: "BONUS", score: null };
  for (const score of ["5.0", "1e1", " 5", "1 2", "abc", "-5", "+5", "五", "0x5", " "]) {
    assert.equal(validateScoreTotals([{ ...old, score }], [old]).valid, false, score);
    assert.equal(validateWeights([{ rule_type: "WEIGHT_SCORE", weight: score },
      { rule_type: "WEIGHT_SCORE", weight: 90 - Number(score) }]).valid, false, score);
  }
});

test("月薪统一元并保留薪数、评分和等价判断", () => {
  for (const [raw, expected] of [
    ["1万-2万", "10000-20000元"], ["1.5–2.5万元", "15000-25000元"],
    ["8千到1万", "8000-10000元"], ["8-10k·13薪", "8000-10000元·13薪"],
    ["1万以上", "10000元以上"], ["2万以下", "20000元以下"],
    ["年薪20万", "年薪20万"], ["不限", "不限"], ["10-20", "10-20"]
  ]) {
    const original = { dimension: "SALARY_RANGE", rule_type: "WEIGHT_SCORE", weight: 18, display_value: [raw] };
    const { items } = normalizeProfile({ structured: [original] });
    assert.deepEqual(items[0].display_value, [expected]);
    assert.equal(sameProfileItems(items, [original]), true);
    assert.equal(toSaveArrays(items).structured[0].weight, 18);
    assert.equal(original.display_value[0], raw);
  }
});

test("薪数区间只随原画像保留，新生成的月薪默认十三薪", () => {
  const original = ["20K–40K × 14–16 薪"];
  const row = { dimension: "SALARY_RANGE", group: "INTENTION", display_value: original, rule_type: "DISPLAY_ONLY" };
  const { items } = normalizeProfile({ structured: [row] });
  assert.deepEqual(items[0].display_value, ["20000-40000元 × 14–16薪"]);
  assert.deepEqual(parseSalaryDisplay(original), { unlimited: false, min: 20000, max: 40000 });
  assert.deepEqual(formatSalaryDisplay({ min: 21000, max: 40000 }, original[0]), ["21000-40000元 × 14–16薪"]);
  assert.deepEqual(formatSalaryDisplay({ min: 21000, max: 40000 }, original), ["21000-40000元 × 14–16薪"]);
  assert.deepEqual(formatSalaryDisplay({ min: 10000, max: 14000 }), ["10000-14000元 × 13薪"]);
  assert.deepEqual(formatSalaryDisplay({ min: null, max: null }), ["不限"]);
  assert.deepEqual(formatSalaryDisplay({ min: 10000, max: 14000 }, ["10-14K"]), ["10000-14000元"]);
  assert.ok(sameProfileItems([row], items));
  assert.deepEqual(toSaveArrays(items).structured[0].dataTypeValue, null);
});

test("分组取招聘标准，保存既有维度保留原组", () => {
  const make = (dimension) => ({ dimension, rule_type: "DISPLAY_ONLY", display_value: ["不限"] });
  const rows = toSaveArrays([make("COMPANY_HISTORY"), make("WORK_STABILITY")]).structured;
  assert.deepEqual(rows.map(row => row.group), ["EMPLOYMENT", "EMPLOYMENT_TIME"]);
  assert.equal(toSaveArrays([{ ...make("COMPANY_HISTORY"), group: "EXPERIENCE" }]).structured[0].group, "EXPERIENCE");
});

test("学历和院校缺少知识库关联时回显原文，加载字典不改画像", () => {
  const { items } = normalizeProfile({ structured: [
    { dimension: "HIGHEST_EDUCATION", display_value: ["统招本科及以上"], dataTypeValue: null },
    { dimension: "SCHOOL", display_value: ["山西大学"], value: ["山西大学"], dataTypeValue: null }
  ] });
  const before = structuredClone(items);
  const [degree, school] = items;
  const degreeOptions = profileSelectOptions(degree, [{ label: "本科", value: 7 }]);
  assert.equal(degreeOptions.selected[0].label, "统招本科及以上");
  assert.equal(degreeOptions.selected[0].textOnly, true);
  assert.equal(profileSelectOptions(school, []).selected[0].label, "山西大学");
  const matched = profileSelectOptions(school, [{ label: "山西大学", value: 101 }]);
  assert.equal(matched.selected[0].value, 101);
  assert.equal(matched.options.length, 1);
  assert.deepEqual(items, before);
  assert.ok(toSaveArrays(items).structured.every((row) => row.dataTypeValue === null));
});

test("下拉框保留已选 ID、未关联文本和明确不限，避免重复展示学历摘要", () => {
  const dataTypeValue = [{ dataTypeId: 7, dataTypeValueName: "本科" }];
  const degree = { dimension: "HIGHEST_EDUCATION", display_value: ["本科及以上"], dataTypeValue };
  assert.deepEqual(profileSelectOptions(degree, []).selected, [{ label: "本科", value: 7 }]);
  const mixed = { dimension: "SCHOOL", display_value: ["甲校", "乙校"], dataTypeValue: [{ dataTypeId: 1, dataTypeValueName: "甲校" }] };
  assert.deepEqual(profileSelectOptions(mixed, []).selected.map((opt) => opt.label), ["甲校", "乙校"]);
  assert.deepEqual(profileSelectOptions({ display_value: ["不限"] }, []).selected, []);
});

test("旧院校仅有文本 value 时恢复名称，显式不限时不还原旧值", () => {
  const school = { dimension: "SCHOOL", value: ["山西大学"] };
  const display = (row) => normalizeProfile({ structured: [row] }).items[0].display_value;
  assert.deepEqual(display(school), ["山西大学"]);
  assert.deepEqual(display({ ...school, display_value: ["不限"] }), ["不限"]);
  assert.deepEqual(display({ ...school, value: [123] }), ["不限"]);
});
