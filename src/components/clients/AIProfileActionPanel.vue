<!--
  AI 职位画像深度解析 - 动作面板

  跟随每条带 [&AI_SEARCH&] 标记的 bot 消息渲染在气泡下方，提供：
    1. 顶部固定展示当前渠道「推荐牛人」+ 右侧"配置已自动锁定"
    2. 默认展开推荐牛人青色配置卡片：
       - 匹配 BOSS直聘职位（下拉，数据来自 store.getters.getBossJobList）
       - 本次期望最大搜索"简历数"（数字输入 + "份"）

  视觉 1:1 参考 ihraisaas/src/components/AIAssistant/ChatPanel.tsx 第 926-1042 行：
    - 主色 #15B8A6 / 浅青底 #f0fcfc / 浅青边 #CCFBF1
    - 用原生 select / input 而非 Quasar 组件，避免 Quasar 默认重样式破坏视觉

  数据过滤：
    - BossData.jobList 里只展示 jobStatus 为 0 或 2 的开放职位，3=已关闭 直接过滤
-->
<template>
  <div class="ai-panel">
    <!--
      当前招聘渠道固定为「推荐牛人」，不提供切换入口。
      BOSS 渠道禁用时整行隐藏，任务入口不可用。
    -->
    <div v-if="bossEnabled" class="modules-row">
      <div class="modules-left">
        <span class="module-current">推荐牛人</span>
      </div>
      <span class="lock-hint">配置已自动锁定</span>
    </div>

    <!--
      推荐牛人配置区域：
        外层 .recommend-section 提供 dotted 顶部分隔线（跟上面"模块勾选行"分开）
        内层 .config-card 才是真正的青色背景卡片
      用 <Transition> 让展开/收起平滑（透明度 + 高度 + 顶部 padding/border）
    -->
    <Transition name="rec-slide">
      <div v-if="selectedModules.recommend" class="recommend-section">
        <div class="config-card">
          <!-- 行 1：匹配 BOSS直聘职位 -->
          <div class="config-row">
            <div class="config-left">
              <svg
                class="row-icon"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <circle cx="12" cy="12" r="6"></circle>
                <circle cx="12" cy="12" r="2"></circle>
              </svg>
              <span class="row-label">BOSS直聘职位</span>
            </div>
            <div class="select-wrap">
              <select
                v-model="matchedBossJobId"
                class="native-select"
                :class="{ 'native-select--unset': matchedBossJobId === null }"
                :disabled="
                  availableBossJobOptions.length === 0 ||
                  locked ||
                  bindingSaving ||
                  !canPersistManualBinding
                "
                @change="onBossJobManualChange"
              >
                <option v-if="availableBossJobOptions.length === 0" :value="null">
                  {{ bossJobPlaceholder }}
                </option>
                <!-- 占位项：未匹配/未选中时显示，避免原生 select 默认显示成第一项（看起来像已选中） -->
                <option v-else-if="matchedBossJobId === null" :value="null" disabled>
                  {{ bossJobPlaceholder }}
                </option>
                <option v-for="opt in availableBossJobOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
              <svg
                class="select-caret"
                viewBox="0 0 24 24"
                width="12"
                height="12"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </div>
          </div>

          <!-- 无匹配提示：当前招聘职位在 BOSS「我的职位」里没有合适的对应职位，
               不自动选中，提示用户手动选择（或去 BOSS 完善职位）。 -->
          <div v-if="bossMatchState === 'no-match'" class="boss-match-hint">
            <svg
              class="boss-match-hint-icon"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span class="boss-match-hint-text">
              未找到与当前招聘职位匹配的 BOSS直聘职位{{ bossMatchReason ? `（${bossMatchReason}）` : "" }}，请手动选择，或在 BOSS直聘完善对应职位后重试。
            </span>
          </div>

          <div v-if="manualContextWaitingForSession" class="manual-context-state">
            {{ manualContextWaitingMessage }}
          </div>
          <div v-else-if="manualContextLoading" class="manual-context-state">
            正在读取招聘侧配置…
          </div>
          <div v-else-if="manualContextError" class="manual-context-state" :class="{ 'manual-context-state--error': manualContextErrorCode !== 'CONFIG_NOT_SYNCED' }">
            <span>{{ manualContextErrorMessage }}</span>
            <button type="button" @click="loadManualSearchContext(true)">重试</button>
          </div>
          <div
            v-else-if="manualSearchState && !manualSearchState.ready"
            class="manual-context-state manual-context-state--warning"
          >
            {{ manualBlockedMessage }}
          </div>

          <!-- 行 2：本次期望最大搜索"简历数" -->
          <template v-if="legacySearchConfigVisible">
          <div class="config-row">
            <div class="config-left">
              <svg
                class="row-icon"
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span class="row-label">期望找到的合格简历数</span>
            </div>
            <div class="config-right">
              <input
                v-model="resumeCountInput"
                class="native-input"
                type="text"
                inputmode="numeric"
                :disabled="locked"
                @input="onResumeCountInput"
                @blur="onResumeCountBlur"
              />
              <span class="config-unit">份</span>
            </div>
          </div>

          <!-- 候选人筛选条件：任务执行时在 BOSS 推荐页实际选择的条件，只进搜索条件 -->
          <div class="config-row">
            <div class="config-left">
              <span class="row-label">BOSS活跃度</span>
            </div>
            <q-select
              v-model="bossFilters.activeness"
              :options="BOSS_ACTIVE_OPTIONS"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              options-dense
              hide-bottom-space
              :disable="locked"
              class="boss-filter-select"
              @update:model-value="onBossFilterChange"
            />
          </div>

          <div class="config-row">
            <div class="config-left">
              <span class="row-label">近期没有看过</span>
            </div>
            <q-select
              v-model="bossFilters.viewResume"
              :options="BOSS_NOT_VIEWED_OPTIONS"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              options-dense
              hide-bottom-space
              :disable="locked"
              class="boss-filter-select"
              @update:model-value="onBossFilterChange"
            />
          </div>

          <div class="config-row">
            <div class="config-left">
              <span class="row-label">是否与同事交换简历</span>
            </div>
            <q-select
              v-model="bossFilters.exchangeResume"
              :options="BOSS_RESUME_EXCHANGE_OPTIONS"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              options-dense
              hide-bottom-space
              :disable="locked"
              class="boss-filter-select"
              @update:model-value="onBossFilterChange"
            />
          </div>

          <!-- 行 3：输入简历数后展开接口返回的 Schedule Info
               ★ 启动搜索后（disabled=true）只保留「预计本次时长」，隐藏「预计开始/结束时间」：
                 开始/结束时间随排队动态变化，启动后再显示静态预估值会误导用户，仅在设置阶段展示。 -->
          <div v-if="resumeCountNum > 0" class="schedule-info">
            <div class="schedule-row">
              <span class="schedule-label">预计本次时长:</span>
              <span class="schedule-value">{{ estimatedDurationDisplay }}</span>
            </div>
            <template v-if="!disabled">
              <div class="schedule-row">
                <span class="schedule-label">预计开始时间:</span>
                <span class="schedule-value">{{ scheduledStartDisplay }}</span>
              </div>
              <div class="schedule-row">
                <span class="schedule-label">预计结束时间:</span>
                <span class="schedule-value">{{ scheduledEndDisplay }}</span>
              </div>
            </template>
          </div>
          </template>
        </div>
      </div>
    </Transition>

    <!-- 底部 CTA -->
    <div class="bottom-action">
      <p class="bottom-hint">基于深度画像准备搜索策略</p>
      <!--
        retryMode（消息带 previousSearchTaskId + searchConditionId）：
          隐藏「启动聚合搜索」，改显示「清空重新搜索 / 保留增量搜索」两个按钮，
          功能与「查看结果完成卡」的同名按钮一致（RESTART / CONTINUE）。
      -->
      <div v-if="isRetryMode" class="bottom-action-buttons">
        <button
          type="button"
          class="retry-btn restart"
          :disabled="aggregateDisabled"
          @click="lockMatchAndEmit('clear-and-restart')"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
            <path d="M3 3v5h5"></path>
            <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path>
            <path d="M16 16h5v5"></path>
          </svg>
          <span>清空重新搜索</span>
        </button>
        <button
          type="button"
          class="retry-btn increment"
          :disabled="aggregateDisabled"
          @click="lockMatchAndEmit('keep-and-increment')"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"
            ></path>
          </svg>
          <span>保留增量搜索</span>
        </button>
      </div>
      <div v-else class="bottom-action-buttons">
        <button
          type="button"
          class="aggregate-btn"
          :disabled="aggregateDisabled"
          @click="lockMatchAndEmit('aggregate')"
        >
          <svg
            class="aggregate-icon"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"
            />
            <path
              d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"
            />
          </svg>
          <span>简历搜索</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { useStore } from "vuex";
import { estimateSearchTask, matchBestPosition } from "src/api/searchTaskApi";
import { buildEstimatePayload, MAX_TARGET_COUNT } from "src/util/searchTaskPayloadBuilder";
import { DEFAULT_RECOMMEND_RESUME_COUNT } from "src/config/searchTaskConfig";
import {
  BOSS_FILTER_DEFAULTS,
  BOSS_ACTIVE_OPTIONS,
  BOSS_NOT_VIEWED_OPTIONS,
  BOSS_RESUME_EXCHANGE_OPTIONS,
  extractBossFilters,
  isBossJobOpen
} from "src/util/bossSearchFilters";
import { getCurrentConditionByChatId } from "src/api/chat/ChatApi";
import {
  getAiRecruitManualSearchContext,
  updateAiRecruitBossBinding
} from "src/api/aiRecruit/ManualSearchApi";
import {
  assertAiRecruitApiSuccess,
  normalizeAiRecruitApiError
} from "src/util/aiRecruitApiError";
import {
  canDisplayManualSearchBossJobs,
  createAiRecruitManualSearchRequestId,
  deriveManualSearchState,
  filterManualBossJobOptions,
  manualSearchContextRefreshDelay,
  resolveManualBindingEchoJobId,
  resolveManualSearchAccount,
  shouldLoadManualSearchDisplayContext
} from "src/util/aiRecruitManualSearch";
import { isElectronClient } from "src/util/openChannelLoginUrl";
import notify from "src/util/notify";

const props = defineProps({
  message: {
    type: Object,
    required: true
  },
  /**
   * 禁用所有操作按钮（启动聚合 / 清空重新 / 保留增量）。
   * 由 ChatCard 在"这张画像卡后面已经有结果卡片"时传 true —— 该画像卡已发起过搜索，
   * 不允许再次发起。
   */
  disabled: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits([
  "change",
  "aggregate",
  "view-results",
  "clear-and-restart",
  "keep-and-increment"
]);

const store = useStore();
const desktopManualSearchMode = isElectronClient();
const legacySearchConfigVisible = !desktopManualSearchMode;

/**
 * retryMode：消息带 previousSearchTaskId + searchConditionId（streamChat 新增字段）时，
 * 说明该职位已有上一次搜索任务 → 底部按钮从「启动聚合搜索」切成
 * 「清空重新搜索 / 保留增量搜索」（功能对应 RESTART / CONTINUE）。
 */
const isRetryMode = computed(
  () => !!(props.message?.previousSearchTaskId && props.message?.searchConditionId)
);

/**
 * 设置里"BOSS 渠道"是否启用 —— 决定整个推荐牛人 UI 是否可用。
 *
 * 数据来源：store.getters.getUserChannelConfig 返回数组 [{ key:'BOSS', enableConfig:bool }, ...]
 * （注：项目里 getChannelDisable() 函数名反语义，实际 enableConfig=true 表示启用）
 *
 * 联动效果（详见 template 的 v-if）：
 *   - bossEnabled=true：只显示"推荐牛人"
 *   - bossEnabled=false：入口隐藏；selectedModules 强制为 { search:false, recommend:false }
 */
const userChannelConfig = computed(() => store.getters.getUserChannelConfig || []);
const bossEnabled = computed(() => {
  const cfg = userChannelConfig.value.find((c) => c?.key === "BOSS");
  // 兼容：cfg 缺失时默认启用（避免 store 还没 hydrate 完时整块 UI 闪烁消失）
  if (!cfg) return true;
  return cfg.enableConfig !== false;
});

// ★ 本卡片所属会话 id：优先用消息自带 chatId，兜底当前选中会话。
//   用它做「按会话隔离」的勾选记忆 key，避免不同职位会话的勾选互相串台。
const panelChatId = computed(
  () => props.message?.chatId || store.getters.getLatestChatId || ""
);

/**
 * 搜索牛人入口下架后，不再恢复历史模块勾选缓存。
 * BOSS 可用时渠道固定为「仅推荐牛人」。
 */
function resolveInitialModules() {
  return bossEnabled.value
    ? { search: false, recommend: true }
    : { search: false, recommend: false };
}

const selectedModules = ref(resolveInitialModules());

/**
 * BOSS 启停时只在「仅推荐」和「无可用模块」之间切换。
 */
watch(
  bossEnabled,
  (enabled) => {
    selectedModules.value = enabled
      ? { search: false, recommend: true }
      : { search: false, recommend: false };
  },
  { immediate: true }
);

// BOSS 职位下拉：展示开放职位（兼容 jobStatus 0 / 2）
const bossJobList = computed(() => store.getters.getBossJobList || []);
const bossJobOptions = computed(() =>
  bossJobList.value
    .filter(isBossJobOpen)
    .map((job) => {
      const externalJobId = String(job.externalJobId || job.encryptJobId || "").trim();
      if (!externalJobId) return null;
      return {
        value: externalJobId,
        label: `${job.jobName || job.positionName || "未命名职位"}${
          job.salaryDesc ? ` (${job.salaryDesc})` : ""
        }`,
        raw: job
      };
    })
    .filter(Boolean)
);

// 推荐牛人匹配到的 BOSS 职位 encryptJobId。
//   - 自动匹配：勾选推荐时调 /search/matchBestPosition 把当前 i人事职位匹配到最合适的 BOSS 职位；
//     未命中 → null（不自动选中任何职位）。
//   - 手动覆盖：用户在下拉里选过后 _userPickedBoss=true，不再被自动匹配覆盖（换职位会话时重置）。
//   （自动匹配逻辑 autoMatchBossPosition 定义在 latestChatId/latestPositionId 之后）
const matchedBossJobId = ref(null);
const matchedBossJobName = computed(() => {
  const selectedId = String(matchedBossJobId.value ?? "");
  if (!selectedId) return "";
  const selected = bossJobOptions.value.find(
    (option) => String(option.value) === selectedId
  );
  return selected?.raw?.jobName || selected?.raw?.positionName || "";
});
let _userPickedBoss = false;
// 本卡片是否已发起过搜索（用户点过启动/重搜/增量）→ 锁定匹配职位，不再自动匹配
const searchLocked = ref(false);
// ★ 配置是否锁定（只读）。任意一个为真即锁：
//   - props.disabled：ChatCard 判定「该 chat 已有进行中/排队中任务」或「本卡片后面已有结果卡片」
//   - searchLocked：用户刚点过启动/重搜/增量（任务还没落到 store 的过渡态也立即锁住）
//   锁定后：匹配 BOSS 职位下拉与本次期望最大简历数输入框不可再编辑；推荐牛人渠道始终固定。
const locked = computed(() => props.disabled || searchLocked.value);
// BOSS 职位匹配状态：'idle' 未匹配 / 'matching' 匹配中 / 'matched' 已命中 / 'no-match' 无匹配
const bossMatchState = ref("idle");
const bossMatchReason = ref(""); // 无匹配时后端给的原因，用于提示
async function onBossJobManualChange() {
  _userPickedBoss = true;
  pendingBossJobId.value = String(matchedBossJobId.value || "");
  // 用户手动选了 → 视为已选定，清掉"无匹配"提示
  bossMatchState.value = "matched";
  if (desktopManualSearchMode && manualContext.value) {
    await persistManualBossBinding(matchedBossJobId.value);
  }
}

function parseSearchTaskConfig(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (_e) {
    return null;
  }
}

function getRecommendJobIdFromTask(task) {
  const channel = task?.channels?.find(
    (item) => item?.businessChannel === "RECOMMEND" && item?.channelSubType === "BOSS"
  );
  const config = parseSearchTaskConfig(channel?.searchTaskConfig);
  const matchedPosition = config?.matchedPosition;
  if (config?.relatedPositionValue) return String(config.relatedPositionValue);
  if (config?.matchedBossJobId) return String(config.matchedBossJobId);
  if (typeof matchedPosition === "string" || typeof matchedPosition === "number") {
    return String(matchedPosition);
  }
  return (
    matchedPosition?.encryptJobId ||
    matchedPosition?.encryptId ||
    matchedPosition?.jobId ||
    null
  );
}

function normalizeTimestamp(value) {
  const timestamp = Number(value) || 0;
  // chat history 的 created 通常是秒，SearchTasks.createdAt 是毫秒。
  return timestamp > 0 && timestamp < 1e11 ? timestamp * 1000 : timestamp;
}

function findHistoricalTask() {
  const taskGetter = store.getters["SearchTasks/getTaskById"];
  const taskId =
    props.message?.previousSearchTaskId ||
    props.message?.searchTaskId ||
    props.message?.taskId;
  if (taskId && typeof taskGetter === "function") {
    const task = taskGetter(taskId);
    if (task) return task;
  }

  const conditionId = props.message?.searchConditionId;
  const tasks = Object.values(store.state?.SearchTasks?.tasksById || {});
  if (!conditionId || !tasks.length) return null;
  const sameChatTasks = tasks.filter(
    (task) =>
      (!panelChatId.value || String(task?.chatId) === String(panelChatId.value)) &&
      task?.channels?.some(
        (channel) => String(channel?.searchConditionId) === String(conditionId)
      )
  );
  if (sameChatTasks.length === 0) return null;
  const messageTime = normalizeTimestamp(props.message?.created || props.message?.timestamp);
  return sameChatTasks.sort((a, b) => {
    const aTime = normalizeTimestamp(a?.createdAt);
    const bTime = normalizeTimestamp(b?.createdAt);
    return Math.abs(aTime - messageTime) - Math.abs(bTime - messageTime);
  })[0];
}

function restoreHistoricalBossPosition() {
  if (_userPickedBoss || matchedBossJobId.value !== null) return false;
  const task = findHistoricalTask();
  const matchedId = getRecommendJobIdFromTask(task);
  if (!matchedId) return false;
  // 职位列表还未加载完成时，交给下一次 watch 重试。
  if (bossJobOptions.value.length === 0) return false;
  const matchedOption = bossJobOptions.value.find(
    (option) =>
      [option.value, option.raw?.encryptJobId, option.raw?.encryptId, option.raw?.jobId]
        .filter((value) => value != null && value !== "")
        .some((value) => String(value) === String(matchedId))
  );
  if (!matchedOption) {
    // 原职位可能已经关闭，不允许自动匹配成另一个职位。
    bossMatchState.value = "no-match";
    bossMatchReason.value = "历史任务中的职位已不在当前 BOSS 职位列表中";
    return true;
  }
  matchedBossJobId.value = matchedOption.value;
  bossMatchState.value = "matched";
  console.log(
    `[任务流程] [AIProfileActionPanel] 历史画像卡恢复 BOSS 职位：${matchedOption.value}`
  );
  return true;
}

// 初始默认值：本 chatId 上次填写过的简历份数（持久化在 AiSerachConfig.lastResumeCountByChatId）
const resumeCountInput = ref(String(DEFAULT_RECOMMEND_RESUME_COUNT));
{
  const lastCount = Number(store.getters.getLastResumeCountForChat(store.getters.getLatestChatId || ""));
  if (Number.isFinite(lastCount) && lastCount > 0) {
    resumeCountInput.value = String(Math.min(Math.trunc(lastCount), MAX_TARGET_COUNT));
  }
}
function persistResumeCount(value) {
  // 仅非空时写，避免临时清空把记忆抹掉；下次新卡片默认上次值。
  if (value === "") return;
  store.commit("setLastResumeCount", {
    chatId: store.getters.getLatestChatId || "",
    count: value
  });
}
function onResumeCountInput(e) {
  // 输入过程中仅过滤非数字，允许用户先输入超过 80 的值。
  const raw = String(e.target.value || "").replace(/[^\d]/g, "");
  resumeCountInput.value = raw;
  e.target.value = raw;
  persistResumeCount(raw);
}
function onResumeCountBlur(e) {
  const raw = String(e.target.value || "").replace(/[^\d]/g, "");
  if (raw === "") return;
  const v = String(Math.min(Number(raw), MAX_TARGET_COUNT));
  resumeCountInput.value = v;
  e.target.value = v;
  persistResumeCount(v);
}

const bossFilters = ref({ ...BOSS_FILTER_DEFAULTS });
const bossFiltersTouched = ref(false);

/**
 * 三个筛选条件的回显：切回会话时从 getCurrentConditionByChatId 的 criteria 里读。
 * 历史消息会渲染多张卡，用模块级缓存避免每个面板都打一次接口。
 */
const bossFilterCache = new Map();
const bossFilterPromise = new Map();

async function hydrateBossFilters() {
  if (desktopManualSearchMode) return;
  const chatId = panelChatId.value;
  if (!chatId) return;
  if (bossFilterCache.has(chatId)) {
    bossFilters.value = { ...bossFilterCache.get(chatId) };
    return;
  }
  // 同一 chat 的多个历史卡片共用一次请求
  let promise = bossFilterPromise.get(chatId);
  if (!promise) {
    promise = getCurrentConditionByChatId(chatId)
      .then(({ data }) => {
        const next = extractBossFilters(data);
        bossFilterCache.set(chatId, next);
        return next;
      })
      .catch((e) => {
        console.warn("[任务流程] [AIProfileActionPanel] 读取 BOSS 筛选条件失败:", e?.message || e);
        return null;
      })
      .finally(() => {
        bossFilterPromise.delete(chatId);
      });
    bossFilterPromise.set(chatId, promise);
  }
  const next = await promise;
  // 期间切换了会话 → 丢弃
  if (!next || panelChatId.value !== chatId || bossFiltersTouched.value) return;
  bossFilters.value = { ...next };
}

watch(
  panelChatId,
  () => {
    bossFiltersTouched.value = false;
    hydrateBossFilters();
  },
  { immediate: true }
);

function onBossFilterChange() {
  bossFiltersTouched.value = true;
}

watch(
  bossFilters,
  (val) => {
    if (panelChatId.value) bossFilterCache.set(panelChatId.value, { ...val });
  },
  { deep: true }
);

const resumeCountNum = computed(() => {
  const n = Number(resumeCountInput.value);
  return Number.isFinite(n) && n > 0 ? n : 0;
});

/* ===========================================================================
 * 预估时长 / 开始时间 / 结束时间 —— 全部通过 POST /search/task/estimate 接口拉取
 *
 * 旧版本是本地公式硬算（resumeCount × perSec / 3600），跟后端实际排队 / 工作时段
 * 都没关系，用户看到的"预计开始时间"永远是"现在"，体感很奇怪。
 *
 * 新版本：
 *   - watch [resumeCountNum, selectedModules, matchedBossJobId] → debounce 300ms 调 estimate
 *   - 接口返回 estimatedDurationMinutes / estimatedStartTime / estimatedEndTime 直接展示
 *   - 接口失败 / 还在加载 → 回落本地公式兜底（不让 UI 空白）
 *   - resumeCount 为 0 或 channels 为空 → 不调接口，显示 '--'
 *
 * 接口约定见 src/api/searchTaskApi.js estimateSearchTask 注释
 * payload 组装见 src/util/searchTaskPayloadBuilder.js buildEstimatePayload
 * ========================================================================== */

const cfgList = computed(() => store.getters.getUserChannelConfig || []);
const latestChatId = computed(() => store.getters.getLatestChatId || "");
const latestPositionId = computed(() => store.getters.getLatestPositionId || "");

const manualContext = ref(null);
const manualContextLoading = ref(false);
const manualContextError = ref("");
const manualContextErrorCode = ref("");
const bindingSaving = ref(false);
const acceptedBossJobId = ref("");
const pendingBossJobId = ref("");
let manualContextSeq = 0;
let manualContextRefreshTimer = null;

const manualHeadcountId = computed(() =>
  String(
    props.message?.headcountId ||
      props.message?.positionId ||
      latestPositionId.value ||
      ""
  )
);
const aiRecruitClientState = computed(() =>
  String(store.state.AiRecruitClient?.state || "").toUpperCase()
);
const shouldRequestManualContext = computed(() =>
  shouldLoadManualSearchDisplayContext({
    desktopMode: desktopManualSearchMode,
    disabled: props.disabled,
    headcountId: manualHeadcountId.value,
    chatId: panelChatId.value
  })
);
const manualContextWaitingForSession = computed(
  () =>
    desktopManualSearchMode &&
    !props.disabled &&
    Boolean(manualHeadcountId.value && panelChatId.value) &&
    !manualContext.value &&
    !manualContextLoading.value &&
    !shouldRequestManualContext.value
);
const manualContextWaitingMessage = computed(() => {
  const labels = {
    SSO_AUTHENTICATED: "客户端会话已建立，等待 BOSS 账号、职位和权益完整上报…",
    CHANNEL_LOGIN_REQUIRED: "BOSS 登录态需要重新确认，请完成登录后再试…",
    CHANNEL_LOGGED_IN: "BOSS 已登录，等待完整职位和权益快照…",
    SYNCING_CHANNEL_DATA: "BOSS 数据正在同步到招聘侧，等待执行上下文就绪…",
    SYNC_FAILED: "BOSS 渠道数据同步失败，请重新采集或重试…"
  };
  return (
    labels[aiRecruitClientState.value] ||
    "客户端正在建立可执行会话，进入可执行状态后会自动读取招聘侧配置…"
  );
});

const manualSearchState = computed(() =>
  manualContext.value ? deriveManualSearchState(manualContext.value) : null
);
const bossAccount = computed(() => store.getters.getBossAccount || {});
const bossJobSnapshotMeta = computed(() => store.getters.getBossJobListMeta || {});
const currentManualAccount = computed(() =>
  resolveManualSearchAccount(manualContext.value || {}, bossAccount.value)
);
const bossJobSnapshotCurrent = computed(() =>
  canDisplayManualSearchBossJobs({
    snapshotAccount: bossAccount.value,
    currentAccount: manualSearchState.value?.currentAccount,
    jobsComplete: bossJobSnapshotMeta.value.jobsComplete,
    collecting: bossJobSnapshotMeta.value.collecting,
    optionCount: bossJobOptions.value.length
  })
);

const manualContextErrorMessage = computed(() => {
  if (manualContextErrorCode.value === "CONFIG_NOT_SYNCED") {
    return "该职位的招聘配置尚未同步，请稍后重试";
  }
  if (manualContextErrorCode.value === "CLIENT_SESSION_NOT_READY") {
    return "BOSS 渠道账号、职位和配置尚未同步完成，客户端进入可执行状态后会自动重试";
  }
  return manualContextError.value;
});

const canPersistManualBinding = computed(
  () =>
    Boolean(manualContext.value) &&
    Boolean(currentManualAccount.value.channelAccountId) &&
    Boolean(currentManualAccount.value.externalUserId) &&
    Boolean(currentManualAccount.value.externalCompanyId)
);

const availableBossJobOptions = computed(() => {
  if (!bossJobSnapshotCurrent.value) return [];
  return filterManualBossJobOptions(
    bossJobOptions.value,
    manualContext.value || {},
    bossAccount.value
  );
});

const bossJobPlaceholder = computed(() => {
  if (!bossJobSnapshotCurrent.value) return "正在同步当前 BOSS 账号职位…";
  if (availableBossJobOptions.value.length === 0) {
    return bossJobOptions.value.length > 0
      ? "BOSS 职位均已关联其他系统职位"
      : "暂无 BOSS 我的职位";
  }
  if (manualSearchState.value?.bindingSelectionRequired) {
    return "请重新选择当前 BOSS 职位";
  }
  return bossMatchState.value === "matching" ? "正在匹配职位…" : "请选择匹配的 BOSS 职位";
});

const manualBlockedMessage = computed(() => {
  const state = manualSearchState.value;
  const reasons = state?.blockingReasons || [];
  const labels = {
    AUTO_SEARCH_NOT_COMPLETED: "今日自动搜索任务完成后才能发起手动搜索",
    GREETING_OUTSIDE_WORK_PERIOD: "当前职位包含自动打招呼，08:00 前不能手动搜索，请 08:00 后重试",
    AI_DISABLED: "当前职位的 AI 寻聘未开启",
    EXPECTED_RESUME_COUNT_EMPTY: "招聘配置中的期望简历数为空",
    BINDING_INACTIVE: "当前 BOSS 职位关联无效，请重新选择",
    CHANNEL_ACCOUNT_MISMATCH: "BOSS 账号已切换，请重新选择当前账号下的职位",
    EXTERNAL_COMPANY_MISMATCH: "BOSS 公司已切换，请重新选择当前公司下的职位",
    JOB_NOT_FOUND: "当前 BOSS 账号下未找到原关联职位，请重新选择",
    JOB_NOT_OPEN: "原关联 BOSS 职位当前不可执行，请重新选择",
    JOB_STATUS_UNKNOWN: "原关联 BOSS 职位状态待确认，请重新选择",
    CHANNEL_NOT_LOGGED_IN: "BOSS 未登录，请登录后重新选择职位",
    CONFIG_NOT_SYNCED: "招聘配置尚未同步到客户端",
    CLIENT_SESSION_NOT_READY: "BOSS 当前账号仍在同步，会话就绪后才能发起搜索"
  };
  const messages = reasons.map((reason) => labels[reason] || reason);
  if (state?.bindingSelectionRequired && state.previousBindingMessage) {
    messages.unshift(state.previousBindingMessage);
  }
  return [...new Set(messages)].join("；");
});

function clearManualSearchContextRefresh() {
  if (manualContextRefreshTimer) clearTimeout(manualContextRefreshTimer);
  manualContextRefreshTimer = null;
}

function scheduleManualSearchContextRefresh(context) {
  clearManualSearchContextRefresh();
  const delay = manualSearchContextRefreshDelay(context);
  if (delay == null) return;
  manualContextRefreshTimer = setTimeout(() => {
    manualContextRefreshTimer = null;
    void loadManualSearchContext(true);
  }, delay);
}

async function loadManualSearchContext(force = false) {
  clearManualSearchContextRefresh();
  if (!shouldRequestManualContext.value) return;
  const headcountId = manualHeadcountId.value;
  const chatId = panelChatId.value;
  if (!headcountId || !chatId) {
    manualContext.value = null;
    manualContextError.value = "缺少职位或会话信息，无法读取招聘配置";
    return;
  }
  const seq = ++manualContextSeq;
  manualContextLoading.value = true;
  manualContextError.value = "";
  manualContextErrorCode.value = "";
  try {
    const response = await getAiRecruitManualSearchContext({
      headcountId,
      chatId,
      force,
      displayOnly: true
    });
    const data = assertAiRecruitApiSuccess(response, {
      fallbackCode: "MANUAL_SEARCH_CONTEXT_FAILED",
      fallbackMessage: "读取招聘侧搜索配置失败"
    });
    if (seq !== manualContextSeq) return;
    manualContext.value = data;
    const nextState = deriveManualSearchState(data);
    acceptedBossJobId.value = nextState.bindingActive
      ? String(data?.binding?.externalJobId || "")
      : "";
    const echoBossJobId = resolveManualBindingEchoJobId(data, bossAccount.value);
    const pendingJobId = String(pendingBossJobId.value || "");
    if (
      echoBossJobId &&
      (force || !pendingJobId || pendingJobId === acceptedBossJobId.value) &&
      (!_userPickedBoss || force || pendingJobId === acceptedBossJobId.value)
    ) {
      matchedBossJobId.value = echoBossJobId;
      bossMatchState.value = "matched";
      if (pendingJobId === acceptedBossJobId.value) pendingBossJobId.value = "";
    } else if (!echoBossJobId && !pendingJobId) {
      matchedBossJobId.value = null;
    }
    const expectedCount = Number(data?.config?.expectedResumeCount) || 0;
    resumeCountInput.value = expectedCount > 0 ? String(expectedCount) : "0";
    const configuredFilters = data?.config?.channelFilters?.BOSS;
    if (configuredFilters && typeof configuredFilters === "object") {
      bossFilters.value = {
        ...BOSS_FILTER_DEFAULTS,
        ...configuredFilters
      };
      bossFiltersTouched.value = true;
    }
    scheduleManualSearchContextRefresh(data);
  } catch (error) {
    if (seq !== manualContextSeq) return;
    const normalized = normalizeAiRecruitApiError(
      error,
      "MANUAL_SEARCH_CONTEXT_FAILED",
      "读取招聘侧搜索配置失败"
    );
    manualContext.value = null;
    clearManualSearchContextRefresh();
    manualContextError.value = normalized.message;
    manualContextErrorCode.value = normalized.code;
  } finally {
    if (seq === manualContextSeq) manualContextLoading.value = false;
  }
}

async function persistManualBossBinding(nextJobId) {
  if (!desktopManualSearchMode || !manualContext.value) return false;
  const externalJobId = String(nextJobId || "").trim();
  if (!externalJobId) {
    pendingBossJobId.value = "";
    return true;
  }
  if (externalJobId === acceptedBossJobId.value) {
    pendingBossJobId.value = "";
    return true;
  }
  const headcountId = manualHeadcountId.value;
  const previousJobId = acceptedBossJobId.value || null;
  const previousBindingVersion =
    Number(manualSearchState.value?.previousBinding?.bindingVersion) || 0;
  const currentAccount = currentManualAccount.value;
  const channelAccountId = String(
    currentAccount.channelAccountId || bossAccount.value?.channelAccountId || ""
  ).trim();
  const externalUserId = String(
    currentAccount.externalUserId || bossAccount.value?.externalUserId || ""
  ).trim();
  const externalCompanyId = String(
    currentAccount.externalCompanyId || bossAccount.value?.externalCompanyId || ""
  ).trim();
  if (!channelAccountId || !externalUserId || !externalCompanyId) {
    pendingBossJobId.value = "";
    matchedBossJobId.value = previousJobId;
    bossMatchState.value = previousJobId ? "matched" : "idle";
    bossMatchReason.value = "";
    notify.error("BOSS 当前账号信息尚未同步，请等待采集完成后重试", {
      group: "boss-binding-update"
    });
    return false;
  }
  bindingSaving.value = true;
  try {
    const response = await updateAiRecruitBossBinding(headcountId, {
      channelCode: "BOSS",
      channelAccountId,
      externalUserId,
      externalCompanyId,
      externalJobId,
      expectedBindingVersion: previousBindingVersion || null
    });
    assertAiRecruitApiSuccess(response, {
      fallbackCode: "BOSS_BINDING_UPDATE_FAILED",
      fallbackMessage: "保存 BOSS 职位关联失败"
    });
    await loadManualSearchContext(true);
    if (manualSearchState.value?.bindingActive === true) {
      pendingBossJobId.value = "";
      return true;
    }
    pendingBossJobId.value = "";
    matchedBossJobId.value = previousJobId;
    bossMatchState.value = previousJobId ? "matched" : "idle";
    bossMatchReason.value = "";
    notify.error("BOSS 职位关联保存后尚未生效，请刷新后重试", {
      group: "boss-binding-update"
    });
    return false;
  } catch (error) {
    const normalized = normalizeAiRecruitApiError(
      error,
      "BOSS_BINDING_UPDATE_FAILED",
      "保存 BOSS 职位关联失败"
    );
    pendingBossJobId.value = "";
    matchedBossJobId.value = previousJobId || null;
    bossMatchState.value = previousJobId ? "matched" : "no-match";
    bossMatchReason.value = normalized.message;
    notify.error(normalized.message, { group: "boss-binding-update" });
    return false;
  } finally {
    bindingSaving.value = false;
  }
}

watch(
  [panelChatId, manualHeadcountId],
  ([chatId, headcountId], [oldChatId, oldHeadcountId]) => {
    if (!desktopManualSearchMode) return;
    if (chatId === oldChatId && headcountId === oldHeadcountId && manualContext.value) {
      return;
    }
    manualContextSeq += 1;
    clearManualSearchContextRefresh();
    manualContext.value = null;
    manualContextLoading.value = false;
    manualContextError.value = "";
    manualContextErrorCode.value = "";
    _userPickedBoss = false;
    acceptedBossJobId.value = "";
    pendingBossJobId.value = "";
    if (!shouldRequestManualContext.value) return;
    void loadManualSearchContext();
  },
  { immediate: true }
);

watch(
  [aiRecruitClientState, () => Boolean(props.disabled)],
  () => {
    if (!shouldRequestManualContext.value || manualContextLoading.value) return;
    void loadManualSearchContext();
  }
);

watch(
  [manualContext, bossJobSnapshotCurrent, matchedBossJobId],
  async () => {
    const pendingJobId = String(pendingBossJobId.value || "");
    if (
      !manualContext.value ||
      !bossJobSnapshotCurrent.value ||
      bindingSaving.value ||
      !pendingJobId ||
      pendingJobId !== String(matchedBossJobId.value || "") ||
      pendingJobId === acceptedBossJobId.value
    ) {
      return;
    }
    await persistManualBossBinding(pendingJobId);
  }
);

/* ===========================================================================
 * 推荐牛人：自动把「当前 i人事 职位」匹配到 BOSS「我的职位」里最合适的一个
 *   接口：POST /search/matchBestPosition（后端按当前登录用户 + positionId/chatId 取当前职位名，
 *        与候选 BOSS 职位列表做语义匹配）。命中 → 选中；明显无关（matched=false）→ 不自动选中。
 * 触发：勾选推荐 / BOSS 职位列表就绪 / 切换职位会话。用户手动选过后不再自动覆盖。
 * ========================================================================== */
let _matchSeq = 0; // 防 race：晚返回的旧匹配请求丢弃
async function autoMatchBossPosition() {
  if (desktopManualSearchMode) return;
  // ★ 搜索已启动（点过启动/重搜/增量，或卡片 disabled）→ 配置已锁定提交给后端，绝不再调匹配接口/改动选中职位。
  //   否则任务执行期间 latestChatId/latestPositionId/bossJobOptions 变化会重新匹配，
  //   匹配不中时把已选中的 BOSS 职位重置成 null（用户反馈：搜索后匹配职位丢失）。
  if (props.disabled || searchLocked.value) return;
  if (_userPickedBoss) return; // 用户手动选过 → 尊重用户选择
  const opts = bossJobOptions.value;
  if (!opts.length) {
    matchedBossJobId.value = null;
    bossMatchState.value = "idle";
    return;
  }
  // 至少要有 positionId 或 chatId 才能让后端取到"当前职位名"
  if (!latestPositionId.value && !latestChatId.value) return;

  const positions = opts.map((o) => ({
    positionId: o.value,
    positionName: o.raw?.jobName || o.raw?.positionName || "",
    positionDesc: o.raw?.jobDesc || o.raw?.positionDesc || "",
    salary: o.raw?.salaryDesc || o.raw?.salary || "",
    city: o.raw?.cityName || o.raw?.city || ""
  }));

  const seq = ++_matchSeq;
  bossMatchState.value = "matching";
  bossMatchReason.value = "";
  try {
    const res = await matchBestPosition({
      positionId: latestPositionId.value || undefined,
      chatId: latestChatId.value || undefined,
      positions,
      minScore: 60
    });
    if (seq !== _matchSeq || _userPickedBoss) return; // 已被新匹配覆盖 / 用户手动选了
    const data = res?.data;
    if (res?.success === "success" && data?.matched && data.matchedPosition) {
      const id = data.matchedPosition.positionId;
      if (opts.some((o) => o.value === id)) {
        matchedBossJobId.value = id; // 命中且在当前选项里 → 选中
        bossMatchState.value = "matched";
        console.log(
          `[任务流程] [AIProfileActionPanel] matchBestPosition 命中：${id} score=${data.score} reason=${data.reason}`
        );
        return;
      }
    }
    // 未命中 / 命中项不在当前列表 → 不自动选中任何职位（用户需手动选），并提示
    matchedBossJobId.value = null;
    bossMatchState.value = "no-match";
    bossMatchReason.value = data?.reason || "";
    console.log(
      `[任务流程] [AIProfileActionPanel] matchBestPosition 无匹配 → 不自动选中（score=${data?.score} reason=${data?.reason}）`
    );
  } catch (e) {
    if (seq !== _matchSeq) return;
    // 接口异常：保持现状不强行选中，避免误选不相关职位
    bossMatchState.value = "idle";
    console.warn("[任务流程] [AIProfileActionPanel] matchBestPosition 失败:", e?.message || e);
  }
}

// 切换职位会话 → 允许重新自动匹配（清掉手动覆盖标记）。
//   ★ 搜索已启动（disabled）时不重置：此卡片配置已锁定，不该再被自动匹配影响。
watch(latestChatId, () => {
  if (props.disabled || searchLocked.value) return;
  _userPickedBoss = false;
});

// 勾选推荐 / BOSS 职位列表就绪 / 职位上下文变化 → 触发自动匹配
watch(
  [bossJobOptions, () => selectedModules.value.recommend, latestChatId, latestPositionId],
  ([opts, recommend]) => {
    if (desktopManualSearchMode) return;
    if (restoreHistoricalBossPosition()) return;
    // ★ 搜索已启动 → 卡片只读，保持已选匹配职位不动（不清空、不重新匹配）
    if (props.disabled || searchLocked.value) return;
    if (!recommend) {
      bossMatchState.value = "idle"; // 取消推荐 → 清掉匹配提示
      return;
    }
    if (!opts.length) {
      matchedBossJobId.value = null;
      bossMatchState.value = "idle";
      return;
    }
    // 当前选中已不在选项里 → 先清掉，交给 autoMatch 重选
    if (!_userPickedBoss && !opts.some((o) => o.value === matchedBossJobId.value)) {
      matchedBossJobId.value = null;
    }
    autoMatchBossPosition();
  },
  { immediate: true }
);

/** 接口返回的预估结果（命中时优先于本地兜底） */
const estimateRemote = ref(null); // { durationMin, startISO, endISO } | null
const estimateLoading = ref(false);

/** debounce 调 estimate 接口 */
let _estimateTimer = null;
let _estimateSeq = 0; // 防 race：晚返回的旧请求丢弃
function scheduleEstimate() {
  if (_estimateTimer) clearTimeout(_estimateTimer);
  // 超出上限时等待输入框失焦收敛，避免在输入过程中用无效值请求预估。
  if (resumeCountNum.value > MAX_TARGET_COUNT) {
    estimateRemote.value = null;
    estimateLoading.value = false;
    return;
  }
  // 立刻进入"计算中"态：debounce 窗口内也显示占位，避免先闪本地默认值（如 0.1h）
  // 再被接口结果覆盖。只展示接口返回值，不做本地兜底。
  if (resumeCountNum.value > 0) {
    estimateRemote.value = null;
    estimateLoading.value = true;
  }
  _estimateTimer = setTimeout(runEstimate, 300);
}
async function runEstimate() {
  if (desktopManualSearchMode) {
    estimateRemote.value = null;
    estimateLoading.value = false;
    return;
  }
  // 简历数为 0（用户没填）→ 不调接口；UI 自然显示 '--'
  if (resumeCountNum.value <= 0) {
    estimateRemote.value = null;
    estimateLoading.value = false;
    return;
  }
  const payload = buildEstimatePayload({
    chatId: latestChatId.value,
    positionId: latestPositionId.value,
    cfgList: cfgList.value,
    selectedModules: selectedModules.value,
    matchedBossJobId: matchedBossJobId.value,
    matchedBossJobName: matchedBossJobName.value,
    resumeCount: resumeCountNum.value,
    targetCount: resumeCountNum.value,
    bossFilters: bossFilters.value,
    taskType: "INITIAL"
  });
  if (!payload) {
    estimateRemote.value = null; // 没有启用渠道
    estimateLoading.value = false;
    return;
  }
  const seq = ++_estimateSeq;
  estimateLoading.value = true;
  try {
    const res = await estimateSearchTask(payload);
    if (seq !== _estimateSeq) return; // 已被新请求覆盖
    // 接口业务失败（如"最大简历数请填写 0-80 之间的整数"）→ 显示后端 errorMessage + 清空预估
    if (!res || res.success !== "success") {
      const msg = res?.errorMessage || res?.message || "预估失败";
      notify.warning(msg, { group: "estimate-error" });
      estimateRemote.value = null;
      return;
    }
    const data = res?.data || {};
    estimateRemote.value = {
      durationMin: Number(data.estimatedDurationMinutes) || 0,
      startISO: data.estimatedStartTime || null,
      endISO: data.estimatedEndTime || null
    };
  } catch (e) {
    if (seq !== _estimateSeq) return;
    console.warn("[任务流程] [AIProfileActionPanel] estimate 接口失败，清空预估值:", e?.message || e);
    estimateRemote.value = null;
  } finally {
    if (seq === _estimateSeq) estimateLoading.value = false;
  }
}

// 任何会影响 channels / resumeCount 的变化都 trigger 一次（debounce 300ms）
watch(
  [resumeCountNum, selectedModules, matchedBossJobId, cfgList, latestChatId],
  scheduleEstimate,
  { immediate: true, deep: true }
);

/**
 * 预估时长 / 开始 / 结束时间 —— **只展示接口（/search/task/estimate）返回值**。
 *
 * 不再用本地公式兜底：之前本地兜底会在输入瞬间先算出一个值（如 0.1h）显示出来，
 * 等接口返回再被覆盖，体验上"先闪一个本地默认值再跳成接口值"很奇怪（用户反馈）。
 * 现在接口结果没回来之前统一显示占位：
 *   - 正在请求 / debounce 中 → "计算中…"
 *   - 接口失败 / 无数据      → "--"
 */
const SCHEDULE_PENDING = "计算中…";
const SCHEDULE_EMPTY = "--";

function pad2(n) {
  return String(n).padStart(2, "0");
}
function formatMMddHHmm(date) {
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(
    date.getMinutes()
  )}`;
}

/** 接口结果还没就绪时的占位文案：加载中显示"计算中…"，否则"--" */
const schedulePlaceholder = computed(() =>
  estimateLoading.value ? SCHEDULE_PENDING : SCHEDULE_EMPTY
);

const estimatedDurationDisplay = computed(() => {
  if (estimateRemote.value?.durationMin) {
    // 按分钟展示（向上取整，至少 1 分钟）
    const min = Math.max(1, Math.ceil(estimateRemote.value.durationMin));
    return `${min}分钟`;
  }
  return schedulePlaceholder.value;
});

const scheduledStartDisplay = computed(() => {
  if (estimateRemote.value?.startISO) {
    const d = new Date(estimateRemote.value.startISO);
    if (!Number.isNaN(d.getTime())) return formatMMddHHmm(d);
  }
  return schedulePlaceholder.value;
});
const scheduledEndDisplay = computed(() => {
  if (estimateRemote.value?.endISO) {
    const d = new Date(estimateRemote.value.endISO);
    if (!Number.isNaN(d.getTime())) return formatMMddHHmm(d);
  }
  return schedulePlaceholder.value;
});

onBeforeUnmount(() => {
  if (_estimateTimer) clearTimeout(_estimateTimer);
  clearManualSearchContextRefresh();
});

function getState() {
  return {
    selectedModules: selectedModules.value,
    matchedBossJobId: matchedBossJobId.value,
    matchedBossJobName: matchedBossJobName.value,
    resumeCount: resumeCountInput.value === "" ? null : Number(resumeCountInput.value),
    bossFilters: { ...bossFilters.value },
    headcountId: manualHeadcountId.value,
    channelCode: "BOSS",
    externalJobId: String(matchedBossJobId.value || ""),
    manualSearch: manualSearchState.value
  };
}

/**
 * 用户点击「启动聚合搜索 / 清空重新搜索 / 保留增量搜索」→ 锁定本卡片的匹配职位。
 * 之后哪怕 latestChatId/latestPositionId/bossJobOptions 再变（任务执行期间切会话、
 * 重新拉 BOSS 职位列表等）都不再调匹配接口、不动已选中的 BOSS 职位。
 * （用户反馈：匹配过职位、点搜索后又被重新匹配，匹配不中就把已选职位丢了）
 */
function lockMatchAndEmit(eventName) {
  if (
    desktopManualSearchMode &&
    (!manualSearchState.value?.ready ||
      bindingSaving.value ||
      String(matchedBossJobId.value || "") !== acceptedBossJobId.value)
  ) {
    notify.warning(manualBlockedMessage.value || "招聘配置尚未就绪，请稍后再试");
    return;
  }
  searchLocked.value = true;
  // ★ 启动搜索时把「本次实际提交的勾选」固化到本会话记忆里（即便用户没手动 toggle 过、
  //   勾选来自默认值也固化），保证任务进行中/排队中时回到本职位卡片还原的是它自己的勾选。
  store.commit("setLastSelectedModulesForChat", {
    chatId: panelChatId.value,
    modules: selectedModules.value
  });
  emit(eventName, {
    ...getState(),
    requestId: createAiRecruitManualSearchRequestId()
  });
}

/**
 * **immediate: true** —— mount 时也 emit 一次。
 *
 * 必要性：ChatCard 用 actionPanelStateByMsgId[msg.id] 记录每条 AI_SEARCH 消息的勾选状态。
 *        AIProfileActionPanel 挂载时如果 BOSS 禁用，watch(bossEnabled) 会立刻把
 *        selectedModules 改成 { search:true, recommend:false }；但若不 immediate,
 *        ChatCard 那边 state 一直是 undefined，handleSearch 走 fallback
 *        { search:true, recommend:true } —— 会触发推荐牛人进度卡片误显示。
 */
watch(getState, (val) => emit("change", val), { deep: true, immediate: true });

/** 启动按钮禁用条件：推荐渠道不可用 / 推荐牛人未填有效简历数 */
const aggregateDisabled = computed(() => {
  // 该画像卡后面已有结果卡片（已发起过搜索）→ 全部按钮禁用
  if (props.disabled) return true;
  if (
    desktopManualSearchMode &&
    (!manualSearchState.value?.ready ||
      manualContextLoading.value ||
      bindingSaving.value ||
      manualSearchState.value?.bindingActive !== true ||
      String(matchedBossJobId.value || "") !== acceptedBossJobId.value)
  ) {
    return true;
  }
  if (!selectedModules.value.search && !selectedModules.value.recommend) return true;
  if (
    selectedModules.value.recommend &&
    (resumeCountNum.value <= 0 || resumeCountNum.value > MAX_TARGET_COUNT)
  ) return true;
  return false;
});

function unlockSearch() {
  searchLocked.value = false;
}

defineExpose({ getState, unlockSearch });

void props;
</script>

<style scoped lang="scss">
$accent: #15b8a6;
$accent-hover: #0d9488;
$accent-bg: #f0fcfc;
$accent-border: #ccfbf1;

/*
  ActionPanel 整体结构（参考 ihraisaas ChatPanel.tsx 926-1075）：
    1. 顶部 dotted 分隔线 + 模块勾选行
    2. 仅 recommend=true 时插入 .recommend-section（自带 dotted 顶部分隔线）
    3. .bottom-action（自带 dotted 顶部分隔线）+ "启动聚合搜索"
  即三段全部用 dotted 顶部分隔线，统一颜色 #e5e7eb (neutral-200)
*/
.ai-panel {
  padding-top: 16px;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 16px; /* space-y-4 */
}

/* ===== 固定渠道提示行 ===== */
.modules-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.modules-left {
  display: flex;
  align-items: center;
  gap: 24px; /* space-x-6 */
}
.module-current {
  color: #0d9488;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: -0.025em;
  user-select: none;
}
.lock-hint {
  font-size: 10px; /* text-[10px] */
  font-style: italic;
  font-weight: 500;
  color: #a3a3a3; /* text-neutral-400 */
}

/* ===== 推荐牛人 配置区域：外层提供 dotted 顶部分隔线（跟固定渠道行分开） ===== */
.recommend-section {
  padding-top: 16px;
  border-top: 1px dotted #e5e7eb;
  overflow: hidden; /* 收起时 max-height 配合 overflow 才能裁剪内部 config-card */
}

/*
  <Transition name="rec-slide"> 的进入/离开动画
    收起：opacity → 0，max-height → 0，padding-top → 0，border 消失
    展开：反之
  max-height 给 600px 足够容纳 config-card（行 1 + 行 2 + schedule-info）
*/
.rec-slide-enter-active,
.rec-slide-leave-active {
  transition: opacity 0.22s ease, max-height 0.28s cubic-bezier(0.2, 0.8, 0.4, 1),
    padding-top 0.22s ease, border-top-color 0.18s ease, transform 0.22s ease;
  will-change: opacity, max-height, padding-top, transform;
}
.rec-slide-enter-from,
.rec-slide-leave-to {
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  border-top-color: transparent;
  transform: translateY(-4px);
}
.rec-slide-enter-to,
.rec-slide-leave-from {
  opacity: 1;
  max-height: 600px;
  padding-top: 16px;
  border-top-color: #e5e7eb;
  transform: translateY(0);
}

/* ===== 推荐牛人 配置卡片（青色背景，外层 recommend-section 已经提供分隔线） ===== */
.config-card {
  background: $accent-bg;
  border: 1px solid $accent-border;
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.config-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.config-left {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: $accent;
}
.row-icon {
  flex-shrink: 0;
  color: $accent;
}
.row-label {
  font-size: 13px;
  font-weight: 600;
  color: #3f3f46;
}
.config-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* select */
.select-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.native-select {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  background: #fff;
  border: 1px solid #e4e4e7;
  border-radius: 6px;
  padding: 6px 26px 6px 10px;
  font-size: 12px;
  font-weight: 600;
  color: #52525b;
  cursor: pointer;
  outline: none;
  min-width: 200px;
  max-width: 280px;
  transition: border-color 0.15s, box-shadow 0.15s;

  &:hover:not(:disabled) {
    border-color: #2dd4bf; /* teal-400，与 $accent 浅 10% 等价；避免用已弃用的 lighten() */
  }
  &:focus {
    border-color: $accent;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12);
  }
  &:disabled {
    background: #f4f4f5;
    color: #a1a1aa;
    cursor: not-allowed;
  }
}
/* 未选中/未匹配：占位项用灰色文字（区别于已选中的深色），且边框给个浅警示色 */
.native-select--unset {
  color: #a1a1aa;
  border-color: #fcd34d; /* amber-300：提示尚未选定 */
}
.boss-filter-select {
  width: 240px;
  max-width: 280px;
  font-size: 12px;
}
.boss-filter-select :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: 6px;
  background: #fff;
}
.boss-filter-select :deep(.q-field__native) {
  height: 30px;
  min-height: 30px;
  font-size: 12px;
  font-weight: 600;
  color: #52525b;
}
.boss-filter-select :deep(.q-field--outlined .q-field__control:before) {
  border-color: #e4e4e7;
}
.select-caret {
  position: absolute;
  right: 8px;
  pointer-events: none;
  color: #71717a;
}

/* 无匹配提示行（amber 警示色，与 LoginRequiredPanel 警示风格一致） */
.boss-match-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 2px 0 6px;
  padding: 8px 10px;
  background: #fffbeb; /* amber-50 */
  border: 1px solid #fde68a; /* amber-200 */
  border-radius: 6px;
}
.boss-match-hint-icon {
  flex: none;
  margin-top: 1px;
  color: #d97706; /* amber-600 */
}
.boss-match-hint-text {
  font-size: 12px;
  line-height: 1.5;
  color: #b45309; /* amber-700 */
}

.manual-context-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid #e4e4e7;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  line-height: 1.5;
  color: #71717a;
}

.manual-context-state--warning {
  border-color: #fde68a;
  background: #fffbeb;
  color: #b45309;
}

.manual-context-state--error {
  border-color: #fecaca;
  background: #fef2f2;
  color: #b91c1c;
}

.manual-context-state button {
  flex: none;
  padding: 3px 8px;
  border: 1px solid currentColor;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

/* input */
.native-input {
  appearance: none;
  background: #fff;
  border: 1px solid #e4e4e7;
  border-radius: 6px;
  padding: 6px 10px;
  width: 64px;
  text-align: right;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  font-size: 12px;
  color: $accent;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;

  &:focus {
    border-color: $accent;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12);
  }
  &:disabled {
    background: #f4f4f5;
    color: #a1a1aa;
    cursor: not-allowed;
  }
}
.config-unit {
  font-size: 12px;
  font-weight: 700;
  color: #a1a1aa;
}

/* ===== 底部 CTA：启动聚合搜索（自带 dotted 顶部分隔线） ===== */
.bottom-action {
  padding-top: 16px;
  border-top: 1px dotted #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.bottom-action-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 调试 / 测试用按钮：查看结果（切到 results 视图） */
.view-results-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 1px dashed #d4d4d8;
  border-radius: 10px;
  background: #fff;
  color: #737373;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}
.view-results-btn:hover {
  border-color: $accent;
  color: $accent;
  background: #f0fdfa;
}
.bottom-hint {
  margin: 0;
  font-size: 11px;
  font-style: italic;
  color: #a1a1aa;
}
.aggregate-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 24px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(90deg, #15b8a6 0%, #2dd4bf 50%, #14b8a6 100%);
  color: #fff;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: -0.01em;
  cursor: pointer;
  box-shadow: 0 8px 16px -4px rgba(20, 184, 166, 0.35);
  transition: transform 0.15s, box-shadow 0.15s, opacity 0.15s;
}
.aggregate-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 10px 20px -4px rgba(20, 184, 166, 0.5);
}
.aggregate-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.aggregate-btn:disabled {
  background: #d4d4d8;
  box-shadow: none;
  cursor: not-allowed;
}
.aggregate-icon {
  flex-shrink: 0;
}

/* retryMode：清空重新搜索 / 保留增量搜索（视觉对照 task-completion-card.html 90-104） */
.retry-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 20px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
  box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
  transition: background 0.15s, transform 0.1s, opacity 0.15s;
}
.retry-btn svg {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}
.retry-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.retry-btn:disabled {
  opacity: 0.5;
  filter: grayscale(1);
  cursor: not-allowed;
}
.retry-btn.restart {
  background: #fff9f3;
  color: #f59e0b;
  border: 1px solid #fde68a;
}
.retry-btn.restart:hover:not(:disabled) {
  background: #fff4e8;
}
.retry-btn.increment {
  background: #f0fdf4;
  color: #15b8a6;
  border: 1px solid #ccfbf1;
}
.retry-btn.increment:hover:not(:disabled) {
  background: #dcfce7;
}

/* schedule info sub-card（输入简历数后展开） */
.schedule-info {
  background: rgba(255, 255, 255, 0.6);
  border: 1px solid $accent-border;
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.schedule-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
}
.schedule-label {
  color: #71717a;
  font-weight: 500;
}
.schedule-value {
  color: #27272a;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
</style>
