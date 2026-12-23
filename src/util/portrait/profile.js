import {
  DIMENSIONS,
  RULE_LABELS,
  STRUCTURE_TYPE,
  UNLIMITED_TEXT,
  WEIGHT_TOTAL
} from "./dimensions.js";

/** 加分项 / 减分项默认分值及单项、合计上限 */
export const BONUS_DEFAULT = 10;
export const BONUS_MIN = 1;
export const BONUS_MAX = 10;
export const BONUS_TOTAL_MAX = 10;

// 主动查看与搜索准备是两种独立意图，旧会话仍按搜索标记展示。
export function isProfileCardMessage(message) {
  return message?.type === "bot" && (
    String(message.showProfileCard) === "true" || !!message.content?.includes?.("[&AI_SEARCH&]")
  );
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

const TAG_GROUP_BY_DIMENSION = {
  PROFESSIONAL_SKILLS: "professional_skills",
  SOFT_SKILLS: "soft_skills",
  WORK_EXPERIENCE: "work_experience_tags"
};

function firstTagContent(...sources) {
  for (const source of sources) {
    const tags = parseProfileJson(source);
    if (Array.isArray(tags)) return tags;
    if (!isPlainObject(tags)) continue;
    const items = [];
    for (const dimension of DIMENSIONS) {
      const entries = tags[TAG_GROUP_BY_DIMENSION[dimension.key]];
      // 聊天快照以空数组表示未配置的标签组。
      if (!Array.isArray(entries) || !entries.length) continue;
      const ruleSource = entries.find(ruleOf) || tags;
      const item = {
        dimension: dimension.key,
        name: dimension.label,
        group: dimension.group,
        data_type: dimension.dataType,
        rule_type: ruleOf(ruleSource) || dimension.defaultRule,
        weight: weightOf(ruleSource),
        score: scoreOf(ruleSource)
      };
      const names = entries.flatMap((entry) => {
        if (typeof entry === "string") return [entry];
        const display = displayOf(entry);
        return display.length ? display : [entry?.name || entry?.normalized_name];
      });
      setDisplay(item, [...new Set(names.filter(Boolean))]);
      setSelected(item, entries.flatMap(selectedOf));
      item.evidence = [...new Set(entries.map((entry) => entry?.evidence).filter(Boolean))].join("；") || null;
      items.push(item);
    }
    return items;
  }
  return null;
}

/** 兼容 string / array 两种形态（后端 structuredContent 有时是 JSON 字符串） */
export function safeParseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }
  return [];
}

function firstProfileArray(...values) {
  for (const value of values) {
    const parsed = parseProfileJson(value);
    if (Array.isArray(parsed)) return parsed;
  }
  return [];
}

/** 兼容后端把 positionProfile 序列化成 JSON 字符串下发 */
function parseProfileJson(value) {
  if (typeof value !== "string" || value.trim() === "") return value;
  try {
    return JSON.parse(value);
  } catch (_e) {
    return null;
  }
}

/**
 * 从 getChatHistory 各种包装里取出真正的 profile 对象。
 * 兼容：
 *   - 消息级 positionProfile（字符串 / 对象）
 *   - data.harnessPositionProfile.profile
 *   - data.profile
 *   - 直接传 profile
 *
 * 注意：positionProfile 外层的 structured / tagContent 是后端按固定维度整理后的最新数据，
 * 内层 profile.structuredContent / tagContent 可能只是旧快照；因此外层存在时优先使用。
 */
export function extractProfile(source) {
  if (!source) return null;
  const root = parseProfileJson(source);
  if (!isPlainObject(root)) return null;

  let wrapper = root;
  const positionProfile = parseProfileJson(root.positionProfile);
  const harnessProfile = parseProfileJson(root.harnessPositionProfile);
  if (isPlainObject(positionProfile)) wrapper = positionProfile;
  else if (isPlainObject(harnessProfile)) wrapper = harnessProfile;

  const nested = parseProfileJson(wrapper.profile ?? wrapper);
  if (!isPlainObject(nested)) return null;

  // 新接口会同时返回两种结构：外层 structured 是已整理好的结构化维度，
  // profile.structuredContent / profile.tagContent 是画像原始快照。结构化数据
  // 优先使用外层，标签数据在外层缺失时必须继续读取 profile 内层。
  const structured = firstProfileArray(
    wrapper.structured,
    wrapper.structuredContent,
    nested.structured,
    nested.structuredContent,
    root.structured,
    root.structuredContent
  );
  const tagContent = firstTagContent(
    wrapper.tagContent,
    wrapper.tagContentContent,
    nested.tagContent,
    nested.tagContentContent,
    root.tagContent,
    root.tagContentContent
  );

  const profile = { ...nested };
  // 后端同时返回字符串主体 ID，优先使用以避免长整数精度丢失。
  profile.subjectId = wrapper.subject_id ?? wrapper.positionHarnessProfileId ?? nested.subject_id ?? nested.subjectId;
  profile.versionStatus = nested.versionStatus || nested.profile?.versionStatus || nested.profile?.status;
  profile.versionCode = wrapper.profileVersion || nested.versionCode;
  profile.structured = structured;
  if (tagContent) profile.tagContent = tagContent;
  return profile;
}

export function ruleOf(item) {
  const value = item?.rule_type ?? item?.ruleType;
  if (value === "WEIGHT_SCORING") return "WEIGHT_SCORE";
  return RULE_LABELS[value] ? value : null;
}

export function setRule(item, rule) {
  if (!item) return;
  item.rule_type = rule;
  delete item.ruleType;
}

export function weightOf(item) {
  const value = item?.weight;
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
}

export function setWeight(item, weight) {
  if (!item) return;
  item.weight = weight;
}

/** 加分项 / 减分项分值字段；null 由界面按 0 分展示 */
export function scoreOf(item) {
  const value = item?.score;
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
}

export function setScore(item, score) {
  if (!item) return;
  item.score = score;
}

export function displayOf(item) {
  const raw = item?.display_value ?? item?.displayValue;
  if (Array.isArray(raw)) return raw.filter((v) => v !== null && v !== undefined && v !== "");
  if (typeof raw === "string" && raw.trim() !== "") return [raw];
  return [];
}

export function setDisplay(item, list) {
  if (!item) return;
  const arr = (list || []).filter((v) => v !== null && v !== undefined && String(v) !== "");
  item.display_value = arr.length ? arr : [UNLIMITED_TEXT];
  delete item.displayValue;
}

/** dataTypeValue 统一成 [{ dataTypeId, dataTypeValueName }]；不同接口可能返回单对象 / 字符串 */
export function selectedOf(item) {
  const raw = item?.dataTypeValue ?? item?.data_type_value;
  const list = Array.isArray(raw) ? raw : isPlainObject(raw) ? [raw] : [];
  return list
    .map((opt) => {
      if (!isPlainObject(opt)) return null;
      const id = opt.dataTypeId ?? opt.id;
      const name = opt.dataTypeValueName ?? opt.name ?? opt.label;
      if (id === null || id === undefined || id === "") return null;
      return { dataTypeId: id, dataTypeValueName: name ?? String(id) };
    })
    .filter(Boolean);
}

export function setSelected(item, list) {
  if (!item) return;
  const arr = (list || []).filter((opt) => opt && opt.dataTypeId !== null && opt.dataTypeId !== undefined);
  item.dataTypeValue = arr.length ? arr : null;
}

export function isUnlimitedItem(item) {
  const display = displayOf(item);
  if (display.length === 1 && display[0] === UNLIMITED_TEXT) return true;
  return display.length === 0 && selectedOf(item).length === 0;
}

/* ===== 年龄 / 薪资区间 ===== */

export const AGE_MIN = 16;
export const AGE_MAX = 65;
export const SALARY_MIN = 1000;
export const SALARY_UNIT = "元";
export const SALARY_MAX = 999999;

const SALARY_AMOUNT_PATTERN = "([0-9][0-9,，]*(?:\\.[0-9]+)?)";
const SALARY_UNIT_PATTERN = "(千|[Kk]|元)?";

function salaryAmountToYuan(amount, unit) {
  const numeric = Number(String(amount ?? "").replace(/[,，\s]/g, ""));
  if (!Number.isFinite(numeric)) return null;
  const multiplier = unit === "K" || unit === "k" || unit === "千" ? 1000 : 1;
  return Math.round(numeric * multiplier);
}

/** "不限" / "18岁及以上" / "23岁及以下" / "18-23岁" → { unlimited, min, max } */
export function parseAgeDisplay(display) {
  const text = Array.isArray(display) ? display[0] : display;
  if (!text || text === UNLIMITED_TEXT) return { unlimited: true, min: null, max: null };
  const str = String(text);
  let m = str.match(/^(\d+)\s*岁及以上$/);
  if (m) return { unlimited: false, min: Number(m[1]), max: null };
  m = str.match(/^(\d+)\s*岁及以下$/);
  if (m) return { unlimited: false, min: null, max: Number(m[1]) };
  m = str.match(/^(\d+)\s*[-~]\s*(\d+)\s*岁$/);
  if (m) return { unlimited: false, min: Number(m[1]), max: Number(m[2]) };
  return { unlimited: true, min: null, max: null };
}

export function formatAgeDisplay({ min, max }) {
  if (min === null && max === null) return [UNLIMITED_TEXT];
  if (max === null) return [`${min}岁及以上`];
  if (min === null) return [`${max}岁及以下`];
  return [`${min}-${max}岁`];
}

/**
 * 兼容 K 和元：统一解析成元。
 * "不限" / "3K以上" / "7000元以下" / "3-7K" / "3-7K·12薪" / "3000-7000元"
 * → { unlimited, min, max }
 */
export function parseSalaryDisplay(display) {
  const text = Array.isArray(display) ? display[0] : display;
  if (!text || text === UNLIMITED_TEXT) return { unlimited: true, min: null, max: null };
  // 后端会把薪数作为展示信息一并返回（如 "10-15K·12薪"），薪资区间本身不包含该后缀。
  const str = String(text)
    .trim()
    .replace(/\s*[·•]\s*\d+\s*薪\s*$/, "")
    .trim();
  const rangeMatch = str.match(
    new RegExp(
      `^[¥￥]?${SALARY_AMOUNT_PATTERN}\\s*${SALARY_UNIT_PATTERN}\\s*[-~—至到]\\s*${SALARY_AMOUNT_PATTERN}\\s*${SALARY_UNIT_PATTERN}(?:\\s*\\/\\s*月)?$`
    )
  );
  if (rangeMatch) {
    const sharedUnit = rangeMatch[2] || rangeMatch[4] || SALARY_UNIT;
    const min = salaryAmountToYuan(rangeMatch[1], rangeMatch[2] || sharedUnit);
    const max = salaryAmountToYuan(rangeMatch[3], rangeMatch[4] || sharedUnit);
    return { unlimited: false, min, max };
  }

  const aboveMatch = str.match(
    new RegExp(
      `^[¥￥]?${SALARY_AMOUNT_PATTERN}\\s*${SALARY_UNIT_PATTERN}\\s*(?:及以上|以上|起)(?:\\s*\\/\\s*月)?$`
    )
  );
  if (aboveMatch) {
    return {
      unlimited: false,
      min: salaryAmountToYuan(aboveMatch[1], aboveMatch[2] || SALARY_UNIT),
      max: null
    };
  }

  const belowMatch = str.match(
    new RegExp(
      `^[¥￥]?${SALARY_AMOUNT_PATTERN}\\s*${SALARY_UNIT_PATTERN}\\s*(?:及以下|以下)(?:\\s*\\/\\s*月)?$`
    )
  );
  if (belowMatch) {
    return {
      unlimited: false,
      min: null,
      max: salaryAmountToYuan(belowMatch[1], belowMatch[2] || SALARY_UNIT)
    };
  }
  return { unlimited: true, min: null, max: null };
}

export function formatSalaryDisplay({ min, max }) {
  let lower = min === null || min === undefined ? null : Math.round(Number(min));
  let upper = max === null || max === undefined ? null : Math.round(Number(max));
  if (!Number.isFinite(lower)) lower = null;
  if (!Number.isFinite(upper)) upper = null;
  if (lower !== null && upper !== null && lower > upper) [lower, upper] = [upper, lower];

  if (lower === null && upper === null) return [UNLIMITED_TEXT];
  if (upper === null) return [`${lower}${SALARY_UNIT}以上`];
  if (lower === null) return [`${upper}${SALARY_UNIT}以下`];
  return [`${lower}-${upper}${SALARY_UNIT}`];
}

/* ===== 归一化 ===== */

function normalizeItem(raw, dimension) {
  const item = { ...raw, dimension: dimension.key };
  // 性别改为单选：历史画像若同时选了男、女，语义等同于「不限」。
  if (dimension.source === "local-gender") {
    const genders = [...new Set(displayOf(item).filter((value) => value !== UNLIMITED_TEXT))];
    setDisplay(item, genders.length > 1 ? [UNLIMITED_TEXT] : genders);
    setSelected(item, []);
  }
  setRule(item, ruleOf(item) || dimension.defaultRule);
  if (!displayOf(item).length) {
    setDisplay(item, selectedOf(item).map((option) => option.dataTypeValueName));
  }
  // 兼容读取时 structuredContent 是字符串的情况：保持原样，其它字段不动
  return item;
}

/**
 * 按卡片顺序保留实际返回的维度，显式「不限」仍是有效配置。
 *
 * @returns {{
 *   items: Array<object>,
 *   missingCount: number,
 *   source: object|null
 * }}
 */
export function normalizeProfile(source) {
  const profile = extractProfile(source);
  const structured = profile?.structured || [];
  const tags = safeParseArray(profile?.tagContent);

  const rawItems = [...structured, ...tags].filter(isPlainObject);
  const dimensionKeys = new Set(DIMENSIONS.map((item) => item.key));
  const keyByDataType = new Map(DIMENSIONS.map((item) => [Number(item.dataType), item.key]));
  const byDimension = new Map();
  for (const item of rawItems) {
    // dimension 优先；缺失时按 data_type 兜底，映射到固定的 13 个维度。
    const dataTypeKey = keyByDataType.get(Number(item.data_type ?? item.dataType));
    const code = item.dimension ?? item.key;
    const key = dimensionKeys.has(code) ? code : dataTypeKey;
    if (key && dimensionKeys.has(key) && !byDimension.has(key)) byDimension.set(key, item);
  }

  const items = DIMENSIONS.filter((dimension) => byDimension.has(dimension.key))
    .map((dimension) => normalizeItem(byDimension.get(dimension.key), dimension));
  const missingCount = DIMENSIONS.length - items.length;
  return { items, missingCount, source: profile };
}

export function cloneItems(items) {
  return JSON.parse(JSON.stringify(items || []));
}

/* ===== 权重 ===== */

export function totalWeight(items) {
  return (items || []).reduce((sum, item) => {
    if (ruleOf(item) !== "WEIGHT_SCORE") return sum;
    return sum + (weightOf(item) || 0);
  }, 0);
}

export function validateWeights(items) {
  const sum = totalWeight(items);
  const complete = (items || []).every((item) => {
    if (ruleOf(item) !== "WEIGHT_SCORE") return true;
    const weight = weightOf(item);
    return Number.isInteger(weight) && weight > 0 && weight <= WEIGHT_TOTAL;
  });
  return { valid: complete && sum === WEIGHT_TOTAL, sum };
}

export function weightHint({ sum }) {
  const delta = Number((WEIGHT_TOTAL - sum).toFixed(8));
  const difference = delta > 0 ? `，还差${delta}分` : delta < 0 ? `，超出${-delta}分` : "";
  return `权重合计 ${Number(sum.toFixed(8))}/90${difference}，请为每项填写正整数`;
}

export function isBonusRule(rule) {
  return rule === "BONUS" || rule === "PENALTY";
}

/** 加分项、减分项分别累计，任一分组超过 10 分即不可保存 */
export function validateScoreTotals(items) {
  const totals = { BONUS: 0, PENALTY: 0 };
  for (const item of items || []) {
    const rule = ruleOf(item);
    if (!isBonusRule(rule)) continue;
    totals[rule] += scoreOf(item) ?? 0;
  }
  const bonusValid = totals.BONUS <= BONUS_TOTAL_MAX;
  const penaltyValid = totals.PENALTY <= BONUS_TOTAL_MAX;
  return {
    valid: bonusValid && penaltyValid,
    bonusSum: totals.BONUS,
    penaltySum: totals.PENALTY,
    bonusValid,
    penaltyValid
  };
}

/* ===== 序列化 ===== */

/**
 * 转成 updateHarnessProfile 的 profile 入参：数组、完整对象、只保留 snake_case 已知字段。
 * 结构化维度进 structured，标签化维度进 tagContent。
 */
export function toSaveArrays(items) {
  const structured = [];
  const tagContent = [];
  for (const dimension of DIMENSIONS) {
    const item = (items || []).find((x) => x?.dimension === dimension.key);
    if (!item) continue;
    const rule = ruleOf(item) || dimension.defaultRule;
    const normalized = { ...item };
    normalized.dimension = dimension.key;
    normalized.name = item.name || dimension.label;
    normalized.group = item.group || dimension.group;
    normalized.data_type = Number(item.data_type ?? dimension.dataType);
    normalized.rule_type = rule;
    normalized.weight = weightOf(item);
    normalized.score = scoreOf(item);
    const unlimited = isUnlimitedItem(item);
    normalized.display_value = unlimited ? [UNLIMITED_TEXT] : displayOf(item);
    normalized.dataTypeValue = selectedOf(item).length ? selectedOf(item) : null;
    if (unlimited) normalized.evidence = UNLIMITED_TEXT;
    delete normalized.displayValue;
    delete normalized.ruleType;
    if (dimension.structureType === STRUCTURE_TYPE.TAG) tagContent.push(normalized);
    else structured.push(normalized);
  }
  return { structured, tagContent };
}

/** 只比较卡片可以编辑的业务值。排序操作均在副本上进行，保留重复项。 */
export function sameProfileItems(left, right) {
  const signature = (items) => items.map((item) => {
    const rule = ruleOf(item);
    const display = displayOf(item);
    if (DIMENSIONS.find((d) => d.key === item.dimension)?.multi) display.sort();
    const options = selectedOf(item).map(({ dataTypeId, dataTypeValueName }) =>
      JSON.stringify([String(dataTypeId), dataTypeValueName])
    ).sort();
    return JSON.stringify([
      item.dimension, rule, display, options,
      rule === "WEIGHT_SCORE" ? weightOf(item) : null,
      isBonusRule(rule) ? scoreOf(item) : null
    ]);
  }).sort();
  return JSON.stringify(signature(left)) === JSON.stringify(signature(right));
}
