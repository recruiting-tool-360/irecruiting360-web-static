<template>
  <!--
    1:1 视觉还原 ihraisaas/src/components/AIAssistant/SettingsModal.tsx
    放弃 Tailwind 类（Quasar 项目里 preflight 关掉 + 跟 q-* 冲突，很多类失效），
    全部用自定义 SCSS。颜色严格按 Tailwind neutral / primary 调色板对齐。
  -->
  <Teleport to="body">
    <Transition name="settings-modal">
      <div v-if="visible" class="sm-overlay" @click.self="handleBackdropClick">
        <div class="sm-card">
          <!-- 头部 -->
          <div class="sm-header">
            <div class="sm-header-left">
              <svg
                class="sm-header-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line x1="4" y1="21" x2="4" y2="14" />
                <line x1="4" y1="10" x2="4" y2="3" />
                <line x1="12" y1="21" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12" y2="3" />
                <line x1="20" y1="21" x2="20" y2="16" />
                <line x1="20" y1="12" x2="20" y2="3" />
                <line x1="1" y1="14" x2="7" y2="14" />
                <line x1="9" y1="8" x2="15" y2="8" />
                <line x1="17" y1="16" x2="23" y2="16" />
              </svg>
              <h3 class="sm-header-title">AI寻聘配置</h3>
            </div>
            <button type="button" class="sm-close-btn" @click="handleClose">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <!-- 主体 -->
          <div class="sm-body">
            <RuntimeLogExport />
            <!-- 加载中 -->
            <div v-if="loading" class="sm-loading">
              <q-spinner color="primary" size="2em" />
              <span class="sm-loading-text">正在加载配置...</span>
            </div>

            <!-- 加载失败 -->
            <div v-else-if="loadError" class="sm-error">
              <svg
                class="sm-error-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <div class="sm-error-content">
                <div class="sm-error-title">加载失败</div>
                <div class="sm-error-msg">{{ loadError }}</div>
                <button type="button" class="sm-error-retry" @click="loadConfig">
                  点击重试
                </button>
              </div>
            </div>

            <!-- 正常内容 -->
            <template v-else>
              <!-- 渠道设置：原右上角齿轮入口合并到左下角「设置功能」 -->
              <div class="sm-section">
                <div class="sm-section-title">
                  <svg
                    class="sm-section-title-icon primary"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <circle cx="12" cy="5" r="3" />
                    <circle cx="5" cy="19" r="3" />
                    <circle cx="19" cy="19" r="3" />
                    <path d="M10.5 7.6 6.5 16" />
                    <path d="m13.5 7.6 4 8.4" />
                    <path d="M8 19h8" />
                  </svg>
                  <span>渠道设置</span>
                </div>

                <div class="sm-panel">
                  <div class="sm-panel-header">
                    <div class="sm-panel-header-left">
                      <svg
                        class="sm-panel-header-icon blue"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      <span class="sm-panel-label">选择需要启用的渠道</span>
                    </div>
                    <span v-if="hasActiveTask" class="sm-running-chip">
                      任务执行中，暂不可修改
                    </span>
                  </div>

                  <div class="sm-channel-grid">
                    <button
                      v-for="channel in visibleChannelConfig"
                      :key="channel.key"
                      type="button"
                      :class="[
                        'sm-channel-card',
                        channel.enableConfig ? 'is-selected' : '',
                        hasActiveTask ? 'is-disabled' : '',
                        isChannelSelectionLocked(channel) ? 'is-locked' : ''
                      ]"
                      :disabled="hasActiveTask || isChannelSelectionLocked(channel)"
                      :title="
                        isChannelSelectionLocked(channel) ? '至少需要启用一个招聘渠道' : ''
                      "
                      @click="toggleChannel(channel)"
                    >
                      <span
                        :class="[
                          'sm-channel-checkbox',
                          channel.enableConfig ? 'is-checked' : ''
                        ]"
                      >
                        <svg
                          v-if="channel.enableConfig"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="3"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                      <span class="sm-channel-meta">
                        <span class="sm-channel-name">{{ channel.name }}</span>
                        <span class="sm-channel-status">
                          {{ channel.enableConfig ? "已启用" : "已禁用" }}
                        </span>
                      </span>
                    </button>
                  </div>

                  <p class="sm-foot-hint">
                    至少需要启用一个招聘渠道。保存后，登录监视及后续任务会按新的状态执行。
                  </p>
                </div>
              </div>

              <!-- BOSS 权益采集 -->
              <div v-if="desktopClient" class="sm-section">
                <div class="sm-section-title">
                  <svg
                    class="sm-section-title-icon primary"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                    <polyline points="21 3 21 9 15 9" />
                  </svg>
                  <span>BOSS 权益采集</span>
                </div>

                <div class="sm-panel">
                  <div class="sm-panel-header">
                    <div class="sm-panel-header-left">
                      <svg
                        class="sm-panel-header-icon blue"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <path d="m9 12 2 2 4-4" />
                      </svg>
                      <span class="sm-panel-label">当前 BOSS 渠道权益</span>
                    </div>
                    <span
                      :class="[
                        'sm-boss-status-chip',
                        bossCollectionStatusClass
                      ]"
                    >
                      {{ bossCollectionStatusText }}
                    </span>
                  </div>

                  <div class="sm-boss-collection-row">
                    <div class="sm-boss-collection-meta">
                      <span class="sm-boss-collection-title">
                        BOSS 账号、职位和权益
                      </span>
                      <span class="sm-boss-collection-time">
                        {{ bossCollectionUpdatedText }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="sm-boss-collection-btn"
                      :disabled="!canTriggerBossCollection"
                      @click="handleTriggerBossSnapshotCollection"
                    >
                      <q-spinner v-if="bossCollectionBusy" size="14px" />
                      <svg
                        v-else
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                        <polyline points="21 3 21 9 15 9" />
                      </svg>
                      <span>
                        {{
                          bossCollectionBusy
                            ? "采集中…"
                            : "手动采集 BOSS 权益"
                        }}
                      </span>
                    </button>
                  </div>

                  <p class="sm-foot-hint">
                    采集会复用后台 BOSS 页签，不切换当前页面；首次完整采集通常需要
                    1-2 分钟。
                  </p>
                </div>
              </div>

              <!-- 回复任务手动触发 -->
              <div class="sm-section">
                <div class="sm-section-title">
                  <svg
                    class="sm-section-title-icon primary"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
                    <path d="M8 9h8" />
                    <path d="M8 13h5" />
                  </svg>
                  <span>回复任务</span>
                </div>

                <div class="sm-panel">
                  <div class="sm-panel-header">
                    <div class="sm-panel-header-left">
                      <svg
                        class="sm-panel-header-icon blue"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M12 8v4l3 2" />
                        <circle cx="12" cy="12" r="9" />
                      </svg>
                      <span class="sm-panel-label">当前账号回复状态</span>
                    </div>
                    <span class="sm-reply-status-chip">{{ replyTaskStatusText }}</span>
                  </div>

                  <div class="sm-reply-task-row">
                    <div class="sm-reply-task-meta">
                      <span class="sm-reply-task-title">回复并求简历</span>
                      <span v-if="replyTaskNextText" class="sm-reply-task-time">
                        {{ replyTaskNextText }}
                      </span>
                    </div>
                    <button
                      v-if="manualReplyTriggerVisible"
                      type="button"
                      class="sm-reply-trigger-btn"
                      :disabled="!canTriggerReplyTask"
                      @click="handleTriggerReplyTask"
                    >
                      <q-spinner v-if="triggeringReplyTask" size="14px" />
                      <svg
                        v-else
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                      <span>{{ triggeringReplyTask ? "触发中…" : "手动触发回复任务" }}</span>
                    </button>
                  </div>
                </div>
              </div>

            </template>
          </div>

          <!-- 底部按钮 -->
          <div class="sm-footer">
            <button
              type="button"
              class="sm-btn sm-btn-cancel"
              :disabled="saving"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="button"
              :class="[
                'sm-btn sm-btn-primary',
                !canSave ? 'is-disabled' : ''
              ]"
              :disabled="!canSave || saving"
              @click="handleSave"
            >
              <q-spinner v-if="saving" size="14px" class="sm-btn-spinner" />
              <span>{{ saving ? '保存中…' : '保存配置' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import RuntimeLogExport from "../settings/RuntimeLogExport.vue";
/**
 * 聚合搜索设置弹框（iHR / 客户端模式底部「设置功能」按钮触发）
 *
 * 视觉 1:1 还原 ihraisaas/src/components/AIAssistant/SettingsModal.tsx
 * - 渠道设置：复用 applyChannelEnableConfig，统一更新渠道配置及登录监视
 * - AI 寻聘执行窗口由任务筛选模式固定，不再读写旧用户运行策略
 */

import { ref, computed, watch } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { triggerAiRecruitReplyTask } from "src/api/aiRecruit/ReplyTaskApi";
import { assertAiRecruitApiSuccess } from "src/util/aiRecruitApiError";
import { ensureBossSnapshot } from "src/util/automation/bossSnapshotCollector";
import { applyChannelEnableConfig } from "src/util/applyChannelEnable";
import {
  isClientChannelVisible,
  normalizeClientChannelConfig
} from "src/util/clientChannelAvailability";
import { AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE } from "src/util/aiRecruitFeatureFlags";
import {
  isReplyPlanManuallyTriggerable,
  isReplyPlanRecoverableStopCode
} from "src/util/aiRecruitReplyTask";
import { isElectronClient } from "src/util/openChannelLoginUrl";

const props = defineProps({
  modelValue: { type: Boolean, default: false }
});
const emit = defineEmits(["update:modelValue", "saved"]);

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit("update:modelValue", v)
});

const $q = useQuasar();
const store = useStore();

const loading = ref(false);
const saving = ref(false);
const triggeringReplyTask = ref(false);
const triggeringBossCollection = ref(false);
const loadError = ref("");
const desktopClient = isElectronClient();
const manualReplyTriggerVisible =
  AI_RECRUIT_MANUAL_REPLY_TRIGGER_VISIBLE;

const channelConfig = ref([]);
const visibleChannelConfig = computed(() =>
  channelConfig.value.filter((channel) => isClientChannelVisible(channel.key))
);

const hasActiveTask = computed(() => {
  const runningId = store.state?.SearchTasks?.runningTaskId;
  if (runningId) return true;
  if (store.getters.getAiAnalyzingActive === true) return true;
  const queueItems = store.state?.SearchTasks?.taskQueue?.items || [];
  return queueItems.some((it) => it?.taskStatus === "RUNNING");
});

const aiRecruitClient = computed(() => store.state?.AiRecruitClient || {});
const aiRecruitDayPlan = computed(() => aiRecruitClient.value.dayPlan || null);
const bossData = computed(() => store.state?.BossData || {});
const bossChannelEnabled = computed(() => {
  const channels = normalizeClientChannelConfig(
    store.getters.getUserChannelConfig
  );
  return channels.find((channel) => channel.key === "BOSS")?.enableConfig === true;
});
const bossLoggedIn = computed(
  () => store.getters.getChannelConf?.BOSS?.login === true
);
const bossCollectionBusy = computed(
  () => triggeringBossCollection.value || bossData.value.collecting === true
);
const canTriggerBossCollection = computed(
  () =>
    desktopClient &&
    !loading.value &&
    !loadError.value &&
    !hasActiveTask.value &&
    bossChannelEnabled.value &&
    bossLoggedIn.value &&
    !bossCollectionBusy.value
);

const bossCollectionStatusText = computed(() => {
  if (bossCollectionBusy.value) return "采集中";
  if (!bossChannelEnabled.value) return "BOSS 未启用";
  if (!bossLoggedIn.value) return "BOSS 未登录";
  if (hasActiveTask.value) return "任务执行中";
  if (bossData.value.snapshotStatus === "SUCCESS") return "最近采集成功";
  if (bossData.value.snapshotStatus === "PARTIAL") return "部分数据可用";
  if (bossData.value.snapshotStatus === "FAILED") return "最近采集失败";
  return "尚未采集";
});

const bossCollectionStatusClass = computed(() => ({
  "is-active": bossCollectionBusy.value,
  "is-success":
    !bossCollectionBusy.value && bossData.value.snapshotStatus === "SUCCESS",
  "is-warning":
    !bossCollectionBusy.value &&
    ["PARTIAL", "FAILED"].includes(bossData.value.snapshotStatus),
  "is-muted":
    !bossCollectionBusy.value &&
    (!bossChannelEnabled.value ||
      !bossLoggedIn.value ||
      hasActiveTask.value)
}));

const bossCollectionUpdatedText = computed(() => {
  const collectedAt = Number(bossData.value.lastCollectedAt || 0);
  if (!collectedAt) return "本地暂无完整采集结果";
  const time = new Date(collectedAt);
  if (Number.isNaN(time.getTime())) return "本地暂无完整采集结果";
  return `最近成功采集 ${time.toLocaleString("zh-CN", { hour12: false })}`;
});

const hasExecutableReplySession = computed(() => {
  const client = aiRecruitClient.value;
  return Boolean(
    client.clientSessionId &&
      Number(client.sessionEpoch) > 0 &&
      ["READY", "BUSY"].includes(client.state) &&
      client.channelLoginState === "LOGGED_IN"
  );
});

const canTriggerReplyTask = computed(() => {
  const plan = aiRecruitDayPlan.value;
  return Boolean(
    !loading.value &&
      !loadError.value &&
      !triggeringReplyTask.value &&
      hasExecutableReplySession.value &&
      plan?.searchCompletedAt &&
      isReplyPlanManuallyTriggerable(plan?.status, plan?.lastErrorCode)
  );
});

const replyTaskStatusText = computed(() => {
  const client = aiRecruitClient.value;
  const plan = aiRecruitDayPlan.value;
  if (!client.clientSessionId) return "客户端会话未就绪";
  if (!hasExecutableReplySession.value) return "BOSS 会话不可执行";
  if (!plan) return "今日日计划未生成";
  if (["SEARCHING", "WAITING_WINDOW", "MANUAL_SEARCHING"].includes(plan.status)) {
    return "等待自动搜索完成";
  }
  if (plan.status === "REPLY_WAITING") return "已排队";
  if (plan.status === "REPLY_RUNNING") return "执行中";
  if (plan.status === "COMPLETED") {
    return manualReplyTriggerVisible ? "可手动执行" : "今日回复已结束";
  }
  if (plan.status === "STOPPED" && isReplyPlanRecoverableStopCode(plan.lastErrorCode)) {
    const errorCode = String(plan.lastErrorCode || "").toUpperCase();
    if (errorCode === "CLIENT_CLOSED") return "客户端已关闭，可手动恢复";
    if (errorCode === "SESSION_SUPERSEDED") return "客户端会话已重连，可手动重试";
    return "任务执行中断，可手动重试";
  }
  if (["STOPPED", "FAILED"].includes(plan.status)) return "任务已停止";
  return "暂不可执行";
});

const replyTaskNextText = computed(() => {
  const plan = aiRecruitDayPlan.value;
  if (!plan?.nextReplyAt) return "";
  const time = new Date(plan.nextReplyAt);
  if (Number.isNaN(time.getTime())) return "";
  return `计划执行 ${time.toLocaleString("zh-CN", { hour12: false })}`;
});

const canSave = computed(
  () =>
    !loading.value &&
    !loadError.value &&
    !hasActiveTask.value &&
    !bossCollectionBusy.value
);

watch(visible, (val) => {
  if (val) loadConfig();
});

async function loadConfig() {
  loading.value = true;
  loadError.value = "";
  try {
    loadChannelConfig();
  } catch (e) {
    console.error("[SettingsModal] loadConfig failed:", e);
    loadError.value = e?.response?.data?.message || e?.message || "加载配置失败";
  } finally {
    loading.value = false;
  }
}

function loadChannelConfig() {
  channelConfig.value = normalizeClientChannelConfig(store.getters.getUserChannelConfig);
}

function toggleChannel(channel) {
  if (hasActiveTask.value || !channel) return;
  if (isChannelSelectionLocked(channel)) return;
  channel.enableConfig = !channel.enableConfig;
}

function isChannelSelectionLocked(channel) {
  if (!channel?.enableConfig) return false;
  return visibleChannelConfig.value.filter((item) => item.enableConfig).length <= 1;
}

async function handleSave() {
  if (!canSave.value) return;
  if (hasActiveTask.value) {
    $q.notify({
      type: "warning",
      message: "当前有正在执行的任务，请等待任务结束后再修改",
      position: "top"
    });
    return;
  }

  saving.value = true;
  try {
    applyChannelEnableConfig(
      store,
      channelConfig.value.map((channel) => ({
        key: channel.key,
        name: channel.name,
        enableConfig: channel.enableConfig !== false
      }))
    );
    $q.notify({
      type: "positive",
      message: "配置已保存",
      position: "top",
      timeout: 1500
    });
    emit("saved", {
      channels: channelConfig.value.map((channel) => ({
        key: channel.key,
        name: channel.name,
        enableConfig: channel.enableConfig !== false
      }))
    });
    visible.value = false;
  } catch (e) {
    console.error("[SettingsModal] save failed:", e);
    const msg =
      e?.response?.data?.message || e?.message || "保存失败，请稍后重试";
    $q.notify({ type: "negative", message: msg, position: "top", timeout: 3000 });
  } finally {
    saving.value = false;
  }
}

async function handleTriggerReplyTask() {
  if (!canTriggerReplyTask.value) return;
  const client = aiRecruitClient.value;
  triggeringReplyTask.value = true;
  try {
    const data = assertAiRecruitApiSuccess(
      await triggerAiRecruitReplyTask({
        clientSessionId: client.clientSessionId,
        sessionEpoch: Number(client.sessionEpoch)
      }),
      {
        fallbackCode: "REPLY_TASK_TRIGGER_FAILED",
        fallbackMessage: "回复任务触发失败，请稍后重试"
      }
    );
    store.commit("applyAiRecruitReplyTaskTrigger", data);
    $q.notify({
      type: "positive",
      message: data.idempotent ? "回复任务已在执行队列中" : "回复任务已触发",
      position: "top",
      timeout: 1800
    });
  } catch (e) {
    const msg =
      e?.response?.data?.message || e?.message || "回复任务触发失败，请稍后重试";
    $q.notify({ type: "negative", message: msg, position: "top", timeout: 3200 });
  } finally {
    triggeringReplyTask.value = false;
  }
}

async function handleTriggerBossSnapshotCollection() {
  if (!canTriggerBossCollection.value) return;
  triggeringBossCollection.value = true;
  try {
    const result = await ensureBossSnapshot(store, {
      force: true,
      reason: "settings_manual_collection"
    });
    if (result?.status === "SUCCESS") {
      $q.notify({
        type: "positive",
        message: "BOSS 账号、职位和权益已更新",
        position: "top",
        timeout: 2200
      });
      return;
    }
    if (result?.status === "PARTIAL") {
      $q.notify({
        type: "warning",
        message: "BOSS 权益已部分更新，请查看控制台 [BOSS采集] 日志",
        position: "top",
        timeout: 4000
      });
      return;
    }
    if (result?.skipped) {
      const skippedMessages = {
        not_in_electron_client: "仅桌面客户端支持采集 BOSS 权益",
        boss_disabled_by_user: "请先启用 BOSS 渠道",
        boss_not_logged_in: "请先登录 BOSS 账号"
      };
      $q.notify({
        type: "warning",
        message:
          skippedMessages[result.skipped] || "当前无法采集 BOSS 权益",
        position: "top",
        timeout: 3000
      });
      return;
    }
    $q.notify({
      type: "negative",
      message: "BOSS 权益采集失败，请查看控制台 [BOSS采集] 日志",
      position: "top",
      timeout: 4000
    });
  } catch (error) {
    console.error("[SettingsModal] BOSS snapshot collection failed:", error);
    $q.notify({
      type: "negative",
      message: "BOSS 权益采集失败，请稍后重试",
      position: "top",
      timeout: 4000
    });
  } finally {
    triggeringBossCollection.value = false;
  }
}

function handleClose() {
  if (saving.value) return;
  visible.value = false;
}

function handleBackdropClick() {
  handleClose();
}
</script>

<style scoped lang="scss">
/*
 * 颜色对照（Tailwind neutral / primary 调色板）
 *   neutral-50  #fafafa     neutral-500 #737373
 *   neutral-100 #f5f5f5     neutral-600 #525252
 *   neutral-200 #e5e5e5     neutral-700 #404040
 *   neutral-300 #d4d4d4     neutral-800 #262626
 *   neutral-400 #a3a3a3
 *   primary-200 #99F6E4     primary-500 #15B8A6     primary-600 #0D9488
 *   amber-50    #fffbeb     amber-500   #f59e0b
 *   blue-500    #3b82f6
 */

// ===== overlay + 卡片 =====
.sm-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.sm-card {
  width: 600px;
  max-width: 95vw;
  max-height: 90vh;
  background: #ffffff;
  border-radius: 12px;
  box-shadow:
    0 25px 50px -12px rgba(0, 0, 0, 0.25),
    0 10px 20px -5px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

// ===== 头部 =====
.sm-header {
  padding: 16px 24px;
  border-bottom: 1px solid #e5e5e5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.sm-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sm-header-icon {
  width: 20px;
  height: 20px;
  color: #15b8a6;
}
.sm-header-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #262626;
  line-height: 1.2;
}
.sm-close-btn {
  background: transparent;
  border: none;
  color: #a3a3a3;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.15s;
  border-radius: 4px;

  svg {
    width: 20px;
    height: 20px;
  }
  &:hover {
    color: #525252;
  }
}

// ===== 主体 =====
.sm-body {
  padding: 24px;
  flex: 1;
  overflow-y: auto;
  max-height: 70vh;
}

.sm-loading {
  padding: 48px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #737373;
}
.sm-loading-text {
  font-size: 12px;
  margin-top: 12px;
}

.sm-error {
  padding: 32px 16px;
  border-radius: 8px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #b91c1c;
  display: flex;
  align-items: flex-start;
  gap: 12px;

  .sm-error-icon {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    margin-top: 2px;
  }
  .sm-error-content {
    flex: 1;
    font-size: 14px;
  }
  .sm-error-title {
    font-weight: 700;
    margin-bottom: 4px;
  }
  .sm-error-msg {
    font-size: 12px;
  }
  .sm-error-retry {
    margin-top: 8px;
    background: none;
    border: none;
    color: #dc2626;
    text-decoration: underline;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    padding: 0;
    &:hover {
      color: #991b1b;
    }
  }
}

// ===== section =====
.sm-section + .sm-section {
  margin-top: 32px;
}
.sm-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
}
.sm-section-title-icon {
  width: 16px;
  height: 16px;
  &.primary {
    color: #15b8a6;
  }
}
.sm-section-title span {
  font-size: 14px;
  font-weight: 700;
  color: #404040;
}

// ===== panel（灰底圆角内容卡）=====
.sm-panel {
  background: #fafafa;
  border-radius: 12px;
  padding: 16px;
  border: 1px solid #f5f5f5;
}

.sm-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.sm-panel-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sm-panel-header-icon {
  width: 14px;
  height: 14px;
  &.blue {
    color: #3b82f6;
  }
}
.sm-panel-label {
  font-size: 11px;
  font-weight: 700;
  color: #525252;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

// ===== 渠道设置 =====
.sm-channel-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.sm-channel-card {
  min-width: 0;
  padding: 12px;
  border-radius: 8px;
  border: 1px solid #e5e5e5;
  background: rgba(255, 255, 255, 0.5);
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;

  &:hover:not(.is-disabled):not(.is-locked) {
    border-color: #99f6e4;
    background: #ffffff;
  }
  &.is-selected {
    border-color: #15b8a6;
    background: #ffffff;
    box-shadow: 0 0 0 1px rgba(21, 184, 166, 0.15);
  }
  &.is-disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  &.is-locked {
    cursor: not-allowed;
  }
}
.sm-channel-checkbox {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1px solid #d4d4d4;
  background: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  svg {
    width: 12px;
    height: 12px;
    color: #ffffff;
  }
  &.is-checked {
    border-color: #15b8a6;
    background: #15b8a6;
  }
}
.sm-channel-meta {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}
.sm-channel-name {
  overflow: hidden;
  color: #404040;
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sm-channel-status {
  color: #a3a3a3;
  font-size: 10px;
}
.sm-running-chip {
  font-size: 9px;
  color: #f59e0b;
  background: #fffbeb;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 700;
}

// ===== BOSS 权益采集 =====
.sm-boss-status-chip {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: #f5f5f5;
  color: #737373;
  font-size: 10px;
  font-weight: 700;

  &.is-active {
    background: #eff6ff;
    color: #2563eb;
  }
  &.is-success {
    background: #ecfdf5;
    color: #0f766e;
  }
  &.is-warning {
    background: #fffbeb;
    color: #b45309;
  }
  &.is-muted {
    background: #f5f5f5;
    color: #a3a3a3;
  }
}
.sm-boss-collection-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px;
  border: 1px solid #e5e5e5;
  border-radius: 8px;
  background: #ffffff;
}
.sm-boss-collection-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sm-boss-collection-title {
  color: #262626;
  font-size: 12px;
  font-weight: 700;
}
.sm-boss-collection-time {
  color: #737373;
  font-size: 10px;
}
.sm-boss-collection-btn {
  min-width: 164px;
  min-height: 34px;
  padding: 7px 12px;
  border: 1px solid #15b8a6;
  border-radius: 8px;
  background: #15b8a6;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;

  svg {
    width: 14px;
    height: 14px;
  }
  &:hover:not(:disabled) {
    background: #0d9488;
    border-color: #0d9488;
  }
  &:disabled {
    background: #f5f5f5;
    border-color: #e5e5e5;
    color: #a3a3a3;
    cursor: not-allowed;
  }
}

// ===== 回复任务 =====
.sm-reply-status-chip {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: #ecfdf5;
  color: #0f766e;
  font-size: 10px;
  font-weight: 700;
}
.sm-reply-task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px;
  border: 1px solid #e5e5e5;
  border-radius: 8px;
  background: #ffffff;
}
.sm-reply-task-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sm-reply-task-title {
  color: #262626;
  font-size: 12px;
  font-weight: 700;
}
.sm-reply-task-time {
  color: #737373;
  font-size: 10px;
}
.sm-reply-trigger-btn {
  min-width: 148px;
  min-height: 34px;
  padding: 7px 12px;
  border: 1px solid #15b8a6;
  border-radius: 8px;
  background: #15b8a6;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;

  svg {
    width: 14px;
    height: 14px;
  }
  &:hover:not(:disabled) {
    background: #0d9488;
    border-color: #0d9488;
  }
  &:disabled {
    background: #f5f5f5;
    border-color: #e5e5e5;
    color: #a3a3a3;
    cursor: not-allowed;
  }
}

@media (max-width: 520px) {
  .sm-boss-collection-row,
  .sm-reply-task-row {
    align-items: stretch;
    flex-direction: column;
  }
  .sm-boss-collection-btn,
  .sm-reply-trigger-btn {
    width: 100%;
  }
}

// ===== 底部 hint =====
.sm-foot-hint {
  margin: 16px 0 0;
  font-size: 9px;
  color: #a3a3a3;
  line-height: 1.2;
}

// ===== 底部按钮 =====
.sm-footer {
  padding: 16px 24px;
  background: #fafafa;
  border-top: 1px solid #e5e5e5;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex-shrink: 0;
}
.sm-btn {
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  border: 1px solid transparent;

  &:disabled {
    cursor: not-allowed;
  }
}
.sm-btn-cancel {
  background: #ffffff;
  border-color: #e5e5e5;
  color: #525252;
  font-weight: 500;
  &:hover:not(:disabled) {
    background: #f5f5f5;
  }
}
.sm-btn-primary {
  background: #15b8a6;
  color: #ffffff;
  font-weight: 700;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);

  &:hover:not(.is-disabled):not(:disabled) {
    background: #0d9488;
  }
  &.is-disabled {
    background: #e5e5e5;
    color: #a3a3a3;
    box-shadow: none;
    cursor: not-allowed;
  }
}
.sm-btn-spinner {
  margin-right: 4px;
}

// ===== 进入 / 离开过渡 =====
.settings-modal-enter-active,
.settings-modal-leave-active {
  transition: opacity 0.2s ease;
}
.settings-modal-enter-active .sm-card,
.settings-modal-leave-active .sm-card {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.settings-modal-enter-from,
.settings-modal-leave-to {
  opacity: 0;
}
.settings-modal-enter-from .sm-card,
.settings-modal-leave-to .sm-card {
  transform: scale(0.95);
}
</style>
