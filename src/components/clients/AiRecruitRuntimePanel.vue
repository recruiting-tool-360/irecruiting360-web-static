<template>
  <Teleport to="body">
    <div v-if="visible" class="arr-trigger" :class="`arr-tone--${runtimeTone}`">
      <span class="arr-trigger__dot" aria-hidden="true"></span>
      <span class="arr-trigger__copy">
        <span class="arr-trigger__title">AI 寻聘</span>
        <span class="arr-trigger__status">{{ runtime.primaryLabel }}</span>
      </span>
      <button
        v-if="replyTaskStoppable"
        type="button"
        class="arr-stop-button"
        :disabled="stoppingReplyTask"
        :aria-label="stoppingReplyTask ? '正在停止…' : '停止本次回复'"
        :title="stoppingReplyTask ? '正在停止…' : '停止本次回复'"
        @click="confirmStopReplyTask"
      ></button>
      <button
        v-if="showDetails"
        type="button"
        class="arr-details-button"
        aria-label="打开运行详情"
        :aria-expanded="panelOpen"
        aria-controls="ai-recruit-runtime-panel"
        @click="panelOpen = true"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
      </button>
    </div>

    <div
      v-if="visible && showDetails && panelOpen"
      class="arr-layer"
      @click.self="panelOpen = false"
    >
      <aside
        id="ai-recruit-runtime-panel"
        class="arr-panel"
        role="dialog"
        aria-modal="true"
        aria-label="AI 寻聘运行状态"
      >
        <header class="arr-header">
          <div class="arr-header__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"
              />
              <path
                d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"
              />
              <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
            </svg>
          </div>
          <div class="arr-header__copy">
            <h2>AI 寻聘运行状态</h2>
            <p>{{ runtime.primaryLabel }}</p>
          </div>
          <button
            type="button"
            class="arr-icon-button"
            aria-label="关闭运行状态"
            @click="panelOpen = false"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </header>

        <q-tabs
          v-model="activeTab"
          dense
          no-caps
          align="left"
          class="arr-tabs"
          active-color="teal-7"
          indicator-color="teal-6"
        >
          <q-tab name="runtime" label="运行状态" />
          <q-tab name="replies">
            <span>回复候选人</span>
            <span v-if="runtime.replies.total" class="arr-tab-count">
              {{ runtime.replies.total }}
            </span>
          </q-tab>
        </q-tabs>

        <div class="arr-body">
          <template v-if="activeTab === 'runtime'">
            <section class="arr-state" :class="`arr-tone--${runtimeTone}`">
              <span class="arr-state__dot" aria-hidden="true"></span>
              <div>
                <strong>{{ runtime.primaryLabel }}</strong>
                <span>{{ runtime.planLabel }}</span>
              </div>
              <span v-if="runtime.currentTaskId" class="arr-task-id">
                #{{ runtime.currentTaskId }}
              </span>
            </section>

            <dl class="arr-meta">
              <div>
                <dt>客户端</dt>
                <dd>{{ runtime.clientLabel }}</dd>
              </div>
              <div>
                <dt>BOSS</dt>
                <dd>{{ runtime.bossLabel }}</dd>
              </div>
              <div>
                <dt>业务日</dt>
                <dd>{{ runtime.businessDate || "未生成" }}</dd>
              </div>
              <div>
                <dt>下次回复</dt>
                <dd>{{ formatDateTime(runtime.nextReplyAt) || "未安排" }}</dd>
              </div>
            </dl>

            <section
              v-if="runtime.stoppedReason"
              class="arr-alert"
              role="status"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
              <div>
                <strong>任务已停止</strong>
                <p>{{ stoppedReasonText }}</p>
                <span>{{
                  runtime.stoppedReason.retryable
                    ? "可自动恢复"
                    : "需处理后再执行"
                }}</span>
              </div>
            </section>

            <section class="arr-section">
              <div class="arr-section__title">
                <h3>任务活动</h3>
                <span>{{ runtime.taskCommandLabel }}</span>
              </div>
              <div class="arr-activity">
                <div>
                  <span>当前职位</span>
                  <strong>{{
                    runtime.currentJobName || "未进入职位执行"
                  }}</strong>
                </div>
                <div>
                  <span>当前阶段</span>
                  <strong>{{
                    runtime.taskStepName || "等待服务端下发"
                  }}</strong>
                </div>
                <div v-if="replyRun.state !== 'IDLE'">
                  <span>回复扫描</span>
                  <strong>
                    已扫描 {{ replyRun.scannedCount || 0 }}，已处理
                    {{ replyRun.processedCount || 0 }}
                  </strong>
                </div>
                <div
                  v-if="replyRun.state !== 'IDLE' && replyRun.classifiedCount"
                >
                  <span>候选人分类</span>
                  <strong>
                    待回访 {{ replyRun.followUpCount || 0 }}，新未读
                    {{ replyRun.newUnreadCount || 0 }}，已评分跳过
                    {{ replyRun.closedCount || 0 }}
                  </strong>
                </div>
                <div
                  v-if="
                    replyRun.state !== 'IDLE' &&
                    replyRun.currentCandidateIndex > 0
                  "
                >
                  <span>候选人进度</span>
                  <strong>
                    第 {{ replyRun.currentCandidateIndex }} 人
                    <template v-if="replyRun.currentCandidateTotal">
                      / {{ replyRun.currentCandidateTotal }} 人
                    </template>
                    <template v-else-if="replyRun.candidateLimit">
                      （单次最多 {{ replyRun.candidateLimit }} 人）
                    </template>
                  </strong>
                </div>
              </div>
            </section>

            <section v-if="runtime.positionQueue.length" class="arr-section">
              <div class="arr-section__title">
                <h3>职位队列</h3>
                <span>{{ runtime.positions.summaryLabel }}</span>
              </div>
              <div class="arr-position-list">
                <div
                  v-for="position in runtime.positionQueue"
                  :key="position.key"
                  class="arr-position-row"
                >
                  <span
                    class="arr-position-row__dot"
                    :class="`arr-position-row__dot--${positionTone(
                      position.status
                    )}`"
                    aria-hidden="true"
                  ></span>
                  <div class="arr-position-row__copy">
                    <strong>{{ position.label }}</strong>
                    <small v-if="position.waitingReason">
                      {{ position.waitingReason }}
                    </small>
                    <small
                      v-if="position.errorMessage"
                      class="arr-position-row__error"
                    >
                      {{ position.errorMessage }}
                    </small>
                  </div>
                  <span>{{ position.statusLabel }}</span>
                </div>
              </div>
            </section>

            <section v-if="taskChannels.length" class="arr-section">
              <div class="arr-section__title">
                <h3>渠道执行</h3>
              </div>
              <div class="arr-channel-list">
                <div
                  v-for="channel in taskChannels"
                  :key="channel.taskChannelId || channel.channelSubType"
                  class="arr-channel-row"
                >
                  <span>{{
                    channel.channelSubType || channel.businessChannel || "渠道"
                  }}</span>
                  <strong>{{ channelStatusLabel(channel) }}</strong>
                </div>
              </div>
            </section>
          </template>

          <template v-else>
            <div class="arr-reply-summary">
              <div>
                <span>候选人</span>
                <strong>{{ runtime.replies.total }}</strong>
              </div>
              <div>
                <span>已处理</span>
                <strong>{{ runtime.replies.processed }}</strong>
              </div>
              <div>
                <span>失败</span>
                <strong>{{ runtime.replies.failed }}</strong>
              </div>
              <div>
                <span>待确认</span>
                <strong>{{ runtime.replies.pendingConfirm }}</strong>
              </div>
            </div>

            <div v-if="!runtime.candidates.length" class="arr-empty">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <strong>暂无回复候选人</strong>
              <span>收到回复扫描结果后会显示在这里</span>
            </div>

            <div v-else class="arr-candidate-list">
              <article
                v-for="candidate in runtime.candidates"
                :key="candidate.key"
                class="arr-candidate"
              >
                <header>
                  <div>
                    <strong>{{ candidate.label }}</strong>
                    <span>{{ candidate.jobName || "BOSS 职位" }}</span>
                  </div>
                  <span
                    class="arr-status-tag"
                    :class="{
                      'arr-status-tag--failed': candidate.retryPolicy.label,
                    }"
                  >
                    {{ candidate.statusLabel }}
                  </span>
                </header>

                <div class="arr-action-grid">
                  <div
                    v-for="action in replyActionDefinitions(candidate)"
                    :key="action.type"
                    class="arr-action"
                    :class="`arr-action--${actionTone(
                      candidate.actions?.[action.type]?.status
                    )}`"
                  >
                    <span>{{ action.label }}</span>
                    <strong>{{
                      actionStatusLabel(
                        candidate.actions?.[action.type]?.status
                      )
                    }}</strong>
                  </div>
                </div>

                <div class="arr-attachment">
                  <div>
                    <span>附件</span>
                    <strong>{{
                      attachmentStatusLabel(candidate.attachment?.status)
                    }}</strong>
                  </div>
                  <div v-if="candidate.attachment?.incomplete">简历采集不完整</div>
                  <div v-if="candidate.attachment?.score != null">
                    <span>分数</span>
                    <strong>{{ formatScore(candidate.attachment) }}</strong>
                  </div>
                  <div>
                    <span>导入</span>
                    <strong>{{
                      importStatusLabel(candidate.attachment?.importStatus)
                    }}</strong>
                  </div>
                </div>

                <p
                  v-if="candidateError(candidate)"
                  class="arr-candidate__error"
                >
                  {{ candidateError(candidate) }}
                </p>
                <div v-if="candidate.retryPolicy.label" class="arr-retry-note">
                  <span>{{ candidate.retryPolicy.label }}</span>
                  <small>不会重复执行已确认成功的动作</small>
                </div>
              </article>
            </div>
          </template>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useStore } from "vuex";
import { useQuasar } from "quasar";
import { AI_RECRUIT_RUNTIME_DETAILS_VISIBLE as showDetails } from "src/util/aiRecruitFeatureFlags";
import { isElectronClient } from "src/util/openChannelLoginUrl";
import { stopAiRecruitReplyTask } from "src/api/aiRecruit/ReplyTaskApi";
import { stopActiveReplyTask } from "src/util/automation/aiRecruitReplyTaskRunner";
import { cancelAllScripts } from "src/util/automation/runScript";
import { isReplyPlanStoppable } from "src/util/aiRecruitReplyTask";
import {
  actionStatusLabel,
  attachmentStatusLabel,
  deriveAiRecruitRuntime,
  importStatusLabel,
  replyActionDefinitions,
} from "src/util/aiRecruitRuntimeState";

const store = useStore();
const $q = useQuasar();
const panelOpen = ref(false);
const activeTab = ref("runtime");
const stoppingReplyTask = ref(false);
const visible = computed(() => isElectronClient());
const client = computed(() => store.state.AiRecruitClient || {});
const replyRun = computed(() => client.value.replyRun || {});
const bossChannel = computed(() => store.getters.getChannelConf?.BOSS || {});
const bossLoginState = computed(() =>
  bossChannel.value.login === true ? "LOGGED_IN" : "NOT_LOGGED_IN"
);
const bossLoginStateKnown = computed(
  () => store.getters.getBossLoginStateKnown === true
);
const bossLoginWatcherActive = computed(
  () => store.getters.getBossLoginWatcherActive === true
);
const runtime = computed(() =>
  deriveAiRecruitRuntime({
    client: client.value,
    dayPlan: client.value.dayPlan,
    lastTaskEvent: client.value.lastTaskEvent,
    replyCandidates: client.value.replyCandidates,
    replyRun: client.value.replyRun,
    bossLoginState: bossLoginState.value,
    bossLoginStateKnown: bossLoginStateKnown.value,
    bossLoginWatcherActive: bossLoginWatcherActive.value,
  })
);
const runtimeTone = computed(() => {
  if (
    runtime.value.stoppedReason ||
    ["FAILED", "STOPPED", "SYNC_FAILED"].includes(runtime.value.primaryStatus)
  ) {
    return "error";
  }
  if (
    ["RUNNING", "SEARCHING", "REPLY_RUNNING", "MANUAL_SEARCHING"].includes(
      runtime.value.primaryStatus
    )
  ) {
    return "active";
  }
  if (
    ["COMPLETED", "SEARCH_COMPLETED", "REPLY_WAITING"].includes(
      runtime.value.primaryStatus
    )
  ) {
    return "ready";
  }
  return "idle";
});
const replyTaskStoppable = computed(() =>
  isReplyPlanStoppable(client.value.dayPlan?.status)
);
const activeReplyTaskId = computed(() =>
  String(
    client.value.currentTaskId ||
      client.value.dayPlan?.currentReplyTaskId ||
      client.value.lastTaskEvent?.context?.taskId ||
      ""
  )
);
const activeReplyTaskLeaseEpoch = computed(
  () =>
    Number(
      client.value.currentTaskLeaseEpoch ||
        client.value.lastTaskEvent?.context?.taskLeaseEpoch
    ) || 0
);
const stoppedReasonText = computed(() => {
  const reason = runtime.value.stoppedReason;
  if (!reason) return "";
  if (reason.message)
    return `${reason.code ? `${reason.code}：` : ""}${reason.message}`;
  if (String(reason.code || "").toUpperCase() === "CLIENT_CLOSED") {
    return "客户端已关闭";
  }
  return reason.code || "任务执行已停止";
});
const taskChannels = computed(() => {
  const channels = client.value.lastTaskEvent?.channels;
  return Array.isArray(channels) ? channels : [];
});

function closeOnEscape(event) {
  if (event.key === "Escape" && panelOpen.value) panelOpen.value = false;
}

onMounted(() => window.addEventListener("keydown", closeOnEscape));
onUnmounted(() => window.removeEventListener("keydown", closeOnEscape));

function formatDateTime(value) {
  const raw = String(value || "");
  if (!raw) return "";
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatScore(attachment) {
  const score = Number(attachment?.score);
  if (!Number.isFinite(score)) return "-";
  const line = Number(attachment?.scoreLine);
  return Number.isFinite(line) ? `${score} / ${line}` : String(score);
}

function actionTone(status) {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "SUCCESS" || normalized === "SKIPPED") return "success";
  if (normalized === "FAILED") return "failed";
  if (normalized === "RUNNING") return "running";
  return "pending";
}

function channelStatusLabel(channel = {}) {
  const status = String(
    channel.taskChannelStatus || channel.status || ""
  ).toUpperCase();
  if (status === "COMPLETED") return "已完成";
  if (status === "RUNNING") return "执行中";
  if (status === "WAITING") return "排队中";
  if (status === "RESTING") return "休息中";
  if (status === "FAILED") return "失败";
  if (status === "STOPPED") return "已停止";
  if (status === "SKIPPED") return "已跳过";
  return status || "等待";
}

function positionTone(status) {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "COMPLETED") return "success";
  if (normalized === "FAILED" || normalized === "STOPPED") return "failed";
  if (normalized === "SKIPPED") return "success";
  if (
    ["RUNNING", "SCANNING", "DETAILING", "SCORING", "RESTING"].includes(
      normalized
    )
  ) {
    return "running";
  }
  return "queued";
}

function candidateError(candidate = {}) {
  return (
    candidate.error?.message ||
    candidate.attachment?.errorMessage ||
    Object.values(candidate.actions || {})
      .map((action) => action.errorMessage)
      .find(Boolean) ||
    ""
  );
}

function responseData(response) {
  if (
    response?.success !== undefined &&
    response.success !== "success" &&
    response.success !== true
  ) {
    const error = new Error(response.errorMessage || "停止回复任务失败");
    error.code = response.errorCode || "REPLY_TASK_STOP_FAILED";
    throw error;
  }
  return response?.data || {};
}

function confirmStopReplyTask() {
  if (!replyTaskStoppable.value || stoppingReplyTask.value) return;
  $q.dialog({
    cardClass: "reply-stop-confirm",
    focus: "cancel",
    title: "停止本轮回复？",
    message:
      "停止后，本轮回复将立即结束。若今天还有下一轮，系统将在 30–120 分钟后自动开始。",
    persistent: true,
    cancel: {
      label: "继续回复",
      flat: true,
      color: "grey-8",
    },
    ok: {
      label: "停止本轮",
      color: "negative",
      unelevated: true,
    },
  }).onOk(stopReplyTask);
}

async function stopReplyTask() {
  if (!replyTaskStoppable.value || stoppingReplyTask.value) return;
  const clientSnapshot = client.value;
  const taskId = activeReplyTaskId.value;
  const taskLeaseEpoch = activeReplyTaskLeaseEpoch.value;
  stoppingReplyTask.value = true;
  try {
    const response = await stopAiRecruitReplyTask({
      clientSessionId: clientSnapshot.clientSessionId,
      sessionEpoch: Number(clientSnapshot.sessionEpoch),
    });
    const data = responseData(response);
    stopActiveReplyTask(data.replyTaskId || taskId, taskLeaseEpoch);
    store.commit("applyAiRecruitReplyTaskTrigger", data);
    store.commit("clearAiRecruitTaskLease", data.replyTaskId || taskId);
    try {
      await cancelAllScripts();
    } catch (cancelError) {
      console.warn(
        "[AI寻聘运行状态] 停止回复任务后取消脚本失败:",
        cancelError?.message || cancelError
      );
    }
    $q.notify({
      type: "positive",
      message:
        data.status === "REPLY_WAITING"
          ? "本次回复已停止，下一轮将在 30-120 分钟后开始"
          : "本次回复已停止，今日不再安排下一轮",
      position: "top",
      timeout: 2600,
    });
  } catch (error) {
    $q.notify({
      type: "negative",
      message: error?.message || "停止回复任务失败，请稍后重试",
      position: "top",
      timeout: 3200,
    });
  } finally {
    stoppingReplyTask.value = false;
  }
}
</script>

<style scoped lang="scss">
$teal-600: #0d9488;
$teal-700: #0f766e;
$teal-50: #f0fdfa;
$teal-100: #ccfbf1;
$neutral-50: #fafafa;
$neutral-100: #f5f5f5;
$neutral-200: #e5e5e5;
$neutral-400: #a3a3a3;
$neutral-500: #737373;
$neutral-700: #404040;
$neutral-800: #262626;
$red-50: #fef2f2;
$red-200: #fecaca;
$red-600: #dc2626;
$amber-50: #fffbeb;
$amber-200: #fde68a;
$amber-700: #b45309;

.arr-trigger {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2600;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 188px;
  height: 48px;
  padding: 0 12px;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
  color: $neutral-800;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
  text-align: left;
}

.arr-details-button {
  display: grid;
  place-items: center;
  min-width: 28px;
  height: 32px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
}

.arr-details-button:hover { background: $teal-100; }

.arr-details-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: $neutral-400;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.arr-trigger__dot,
.arr-state__dot {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: $neutral-400;
}

.arr-trigger__copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.arr-trigger__title {
  font-size: 11px;
  font-weight: 700;
  color: $neutral-500;
}

.arr-trigger__status {
  max-width: 145px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 700;
  color: $neutral-800;
}

.arr-tone--active .arr-trigger__dot,
.arr-tone--active .arr-state__dot {
  background: $teal-600;
  box-shadow: 0 0 0 4px rgba(13, 148, 136, 0.12);
  animation: arr-pulse 1.8s ease-in-out infinite;
}

.arr-tone--ready .arr-trigger__dot,
.arr-tone--ready .arr-state__dot {
  background: #16a34a;
}

.arr-tone--error .arr-trigger__dot,
.arr-tone--error .arr-state__dot {
  background: $red-600;
}

@keyframes arr-pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.2);
  }
}

.arr-layer {
  position: fixed;
  inset: 0;
  z-index: 2700;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 23, 42, 0.18);
}

.arr-panel {
  display: flex;
  flex-direction: column;
  width: 440px;
  max-width: calc(100vw - 16px);
  height: calc(100vh - 16px);
  margin: 8px;
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
  box-shadow: -12px 0 32px rgba(15, 23, 42, 0.16);
}

.arr-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  border-bottom: 1px solid $neutral-100;
}

.arr-header__icon {
  display: grid;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid $teal-100;
  border-radius: 8px;
  background: $teal-50;
  color: $teal-700;
}

.arr-header__icon svg,
.arr-icon-button svg,
.arr-alert svg,
.arr-empty svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.arr-header__copy {
  min-width: 0;
  flex: 1;
}

.arr-header__copy h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  color: $neutral-800;
}

.arr-header__copy p {
  margin: 3px 0 0;
  font-size: 12px;
  color: $neutral-500;
}

.arr-icon-button {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: $neutral-500;
  cursor: pointer;
}

.arr-icon-button:hover {
  background: $neutral-100;
  color: $neutral-800;
}

.arr-tabs {
  min-height: 44px;
  border-bottom: 1px solid $neutral-100;
  color: $neutral-500;
}

.arr-tab-count {
  display: inline-grid;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  place-items: center;
  border-radius: 9px;
  background: $neutral-100;
  color: $neutral-700;
  font-size: 10px;
}

.arr-body {
  flex: 1;
  overflow-y: auto;
  background: $neutral-50;
}

.arr-state {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px;
  padding: 14px;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
}

.arr-state > div {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}

.arr-state strong,
.arr-state span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.arr-state strong {
  font-size: 14px;
  color: $neutral-800;
}

.arr-state > div span {
  margin-top: 2px;
  font-size: 11px;
  color: $neutral-500;
}

.arr-task-id {
  color: $neutral-400;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}


.arr-stop-button {
  display: inline-grid;
  place-items: center;
  flex: 0 0 32px;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: radial-gradient(circle, #dc2626 11.5px, transparent 12px);
  cursor: pointer;
}

.arr-stop-button::before {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: white;
}

.arr-stop-button:hover:not(:disabled) {
  background: radial-gradient(circle, #b91c1c 11.5px, transparent 12px);
}

.arr-stop-button:disabled {
  cursor: wait;
  opacity: 0.62;
}

.arr-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin: 0 16px;
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: $neutral-200;
}

.arr-meta > div {
  min-width: 0;
  padding: 11px 12px;
  background: #fff;
}

.arr-meta dt,
.arr-activity span,
.arr-attachment span,
.arr-reply-summary span {
  font-size: 10px;
  font-weight: 600;
  color: $neutral-500;
}

.arr-meta dd {
  margin: 3px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 700;
  color: $neutral-800;
}

.arr-alert {
  display: flex;
  gap: 10px;
  margin: 16px;
  padding: 12px;
  border: 1px solid $red-200;
  border-radius: 8px;
  background: $red-50;
  color: $red-600;
}

.arr-alert > div {
  min-width: 0;
}

.arr-alert strong {
  font-size: 12px;
}

.arr-alert p {
  margin: 3px 0;
  overflow-wrap: anywhere;
  font-size: 12px;
  color: #991b1b;
}

.arr-alert span {
  font-size: 10px;
  color: #b91c1c;
}

.arr-section {
  margin: 16px;
  padding-top: 2px;
}

.arr-section + .arr-section {
  margin-top: 8px;
}

.arr-section__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.arr-section__title h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 800;
  color: $neutral-800;
}

.arr-section__title > span {
  font-size: 11px;
  color: $neutral-500;
}

.arr-activity {
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
}

.arr-activity > div {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 12px;
}

.arr-activity > div + div {
  border-top: 1px solid $neutral-100;
}

.arr-activity strong {
  max-width: 65%;
  overflow-wrap: anywhere;
  font-size: 12px;
  color: $neutral-800;
  text-align: right;
}

.arr-channel-list {
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
}

.arr-position-list {
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
}

.arr-position-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 12px;
  font-size: 11px;
  color: $neutral-500;
}

.arr-position-row + .arr-position-row {
  border-top: 1px solid $neutral-100;
}

.arr-position-row__dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: $neutral-400;
}

.arr-position-row__dot--success {
  background: #16a34a;
}

.arr-position-row__dot--running {
  background: $teal-600;
  box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.12);
}

.arr-position-row__dot--failed {
  background: $red-600;
}

.arr-position-row__copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.arr-position-row__copy strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: $neutral-800;
}

.arr-position-row__copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: $neutral-500;
}

.arr-position-row__copy .arr-position-row__error {
  color: $red-600;
}

.arr-channel-row {
  display: flex;
  justify-content: space-between;
  padding: 9px 12px;
  font-size: 11px;
  color: $neutral-500;
}

.arr-channel-row + .arr-channel-row {
  border-top: 1px solid $neutral-100;
}

.arr-channel-row strong {
  color: $neutral-800;
}

.arr-reply-summary {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  margin: 16px;
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: $neutral-200;
}

.arr-reply-summary > div {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
  padding: 10px 8px;
  background: #fff;
}

.arr-reply-summary strong {
  font-size: 16px;
  color: $neutral-800;
}

.arr-empty {
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 72px 24px;
  color: $neutral-400;
}

.arr-empty svg {
  width: 34px;
  height: 34px;
  margin-bottom: 14px;
}

.arr-empty strong {
  font-size: 13px;
  color: $neutral-700;
}

.arr-empty span {
  margin-top: 5px;
  font-size: 11px;
  color: $neutral-500;
}

.arr-candidate-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 16px 16px;
}

.arr-candidate {
  overflow: hidden;
  border: 1px solid $neutral-200;
  border-radius: 8px;
  background: #fff;
}

.arr-candidate > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border-bottom: 1px solid $neutral-100;
}

.arr-candidate > header > div {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.arr-candidate > header strong {
  font-size: 13px;
  color: $neutral-800;
}

.arr-candidate > header span:not(.arr-status-tag) {
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: $neutral-500;
}

.arr-status-tag {
  flex: 0 0 auto;
  padding: 3px 7px;
  border-radius: 4px;
  background: $teal-50;
  color: $teal-700;
  font-size: 10px;
  font-weight: 700;
}

.arr-status-tag--failed {
  background: $amber-50;
  color: $amber-700;
}

.arr-action-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 10px 12px;
}

.arr-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 6px;
  background: $neutral-50;
  font-size: 10px;
  color: $neutral-500;
}

.arr-action strong {
  color: $neutral-700;
}

.arr-action--success strong {
  color: #15803d;
}

.arr-action--running {
  background: $teal-50;
}

.arr-action--running strong {
  color: $teal-700;
}

.arr-action--failed {
  background: $red-50;
}

.arr-action--failed strong {
  color: $red-600;
}

.arr-attachment {
  display: grid;
  grid-template-columns: 1.2fr 1fr 1fr;
  gap: 1px;
  margin: 0 12px 10px;
  overflow: hidden;
  border: 1px solid $neutral-100;
  border-radius: 6px;
  background: $neutral-100;
}

.arr-attachment > div {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
  padding: 8px;
  background: #fff;
}

.arr-attachment strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: $neutral-800;
}

.arr-candidate__error {
  margin: 0 12px 10px;
  overflow-wrap: anywhere;
  font-size: 10px;
  color: $red-600;
}

.arr-retry-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border-top: 1px solid $neutral-100;
  background: $amber-50;
}

.arr-retry-note span {
  font-size: 10px;
  font-weight: 700;
  color: $amber-700;
}

.arr-retry-note small {
  font-size: 9px;
  color: #92400e;
}

@media (max-width: 600px) {
  .arr-trigger {
    right: 10px;
    bottom: 10px;
    min-width: 170px;
  }

  .arr-panel {
    width: calc(100vw - 16px);
  }



}
</style>
