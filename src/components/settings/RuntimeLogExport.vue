<template>
  <section v-if="bridge" class="log-export">
    <h4><q-icon name="description" size="16px" />本地运行日志</h4>
    <p v-if="includedBatch" class="export-warning">
      本次导出包含最近采集的 {{ includedBatch.jobCount }} 个开放职位的全部未脱敏字段和完整权益链接，仅向授权人员分享。
    </p>
    <form class="log-range" @submit.prevent="download">
      <div v-for="field in fields" :key="field.key" class="time-field">
        <span>{{ field.label }}</span>
        <q-btn
          no-caps unelevated align="between" type="button" icon-right="event"
          class="time-trigger" :label="range[field.key].replace('T', ' ')"
          :aria-label="field.label + ' ' + range[field.key].replace('T', ' ')"
        >
          <q-menu class="runtime-log-time-menu" anchor="bottom left" self="top left" :offset="[0, 6]"
            @before-show="beginEdit(field.key)">
            <div class="time-picker">
              <q-tabs v-model="tab" dense active-color="teal" indicator-color="teal">
                <q-tab name="date" label="日期" />
                <q-tab name="time" label="时间" />
              </q-tabs>
              <q-date v-if="tab === 'date'" v-model="draftDate" mask="YYYY-MM-DD"
                :locale="zhCN.date" minimal flat color="teal" />
              <q-time v-else v-model="draftTime" mask="HH:mm" format24h
                :locale="zhCN.date" flat color="teal" />
              <div class="picker-footer">
                <q-btn v-close-popup flat dense label="取消" />
                <q-btn v-close-popup unelevated dense color="teal" label="确定"
                  :disable="!draftDate || !draftTime" @click="applyEdit(field.key)" />
              </div>
            </div>
          </q-menu>
        </q-btn>
      </div>
      <button type="submit" :disabled="!valid || busy">{{ busy ? "导出中…" : "导出日志" }}</button>
      <span v-if="!valid" role="status">结束时间须晚于开始时间</span>
    <span v-else-if="feedback" role="status" :class="{ success: !failed }">{{ feedback }}</span>
    </form>
  </section>
</template>
<script setup>
import { ref, computed, reactive, watch } from "vue";
import { getExportBatch, getOpenJobRows, jobDiagnosticInfo } from "src/util/bossJobDiagnostics.js";
import zhCN from "quasar/lang/zh-CN";

const bridge = window.__IKUAIZHAO_NATIVE__?.runtimeLog;
const feedback = ref("");
const failed = ref(false);
const busy = ref(false);
function localMinute(ms) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const now = Date.now();
const range = reactive({ from: localMinute(now - 86400000), to: localMinute(now + 60000) });
let endEdited = false;
watch(jobDiagnosticInfo, batch => {
  if (batch && !endEdited) range.to = localMinute(batch.capturedAt + 60000);
});
const fields = [{ key: "from", label: "开始时间" }, { key: "to", label: "结束时间" }];
const draftDate = ref("");
const draftTime = ref("");
const tab = ref("date");
function beginEdit(key) {
  [draftDate.value, draftTime.value] = range[key].split("T");
  tab.value = "date";
}
function applyEdit(key) {
  if (key === "to") endEdited = true;
  feedback.value = "";
  range[key] = draftDate.value + "T" + draftTime.value;
}
const valid = computed(() => Date.parse(range.to) > Date.parse(range.from));
const exportFilter = computed(() => ({
  start: Date.parse(range.from), end: Date.parse(range.to), taskId: ""
}));
const includedBatch = computed(() => bridge?.supportsJobBatch && valid.value
  ? getExportBatch(exportFilter.value) : null);
async function download() {
  if (!valid.value || busy.value) return;
  busy.value = true;
  feedback.value = "";
  failed.value = false;
  try {
    const filter = { ...exportFilter.value };
    const batch = includedBatch.value;
    if (batch) {
      filter.jobBatch = { ...batch, rows: getOpenJobRows(batch) };
    }
    const count = await bridge.export(filter);
    if (count === null) return;
    feedback.value = batch
      ? `已导出 ${count} 条记录，含 ${batch.jobCount} 个开放职位`
      : count ? `已导出 ${count} 条运行日志` : "该范围内没有运行日志";
  } catch (error) {
    failed.value = true;
    const message = String(error?.message || "");
    const reason = ["无权导出运行日志", "导出条件无效", "职位导出数据无效", "职位导出条件无效", "请选择其他目录", "客户端窗口不可用"]
      .find((item) => message.endsWith(item));
    feedback.value = reason || (/No handler registered/.test(message)
      ? "客户端未加载日志导出功能，请完全退出并重新启动客户端"
      : /EACCES|EPERM/.test(message) ? "没有文件访问权限，请检查日志目录和保存目录的权限"
      : /ENOSPC/.test(message) ? "磁盘空间不足，无法导出日志"
      : "导出运行日志失败，请重试");
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.export-warning { margin: 0 0 10px; color: #945300; font-size: 12px; line-height: 1.6; }
.log-export { container-type: inline-size; margin-bottom: 28px; }
.log-export h4 { display: flex; align-items: center; gap: 8px; margin: 0 0 16px; color: #404040; font-size: 14px; line-height: 20px; font-weight: 600; }
.log-export h4 i { color: #15b8a6; }
.log-range { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)) auto; align-items: end; gap: 12px; padding: 14px 16px; background: #fafafa; border: 1px solid #f0f0f0; border-radius: 12px; }
.time-field { display: grid; gap: 6px; min-width: 0; color: #525252; font-size: 12px; }
.time-trigger, .log-range > button { box-sizing: border-box; height: 34px; border-radius: 7px; font: inherit; }
.time-trigger { width: 100%; min-width: 0; padding: 0 8px; border: 1px solid #dedede; background: white; color: #262626; }
.log-range > button { padding: 0 12px; border: 1px solid #99ded7; background: #effbf9; color: #087c70; font-size: 13px; font-weight: 600; cursor: pointer; }
.log-range > button:hover:enabled { background: #dcf6f1; }
.log-range :focus-visible { outline: 2px solid #15b8a6; outline-offset: 2px; }
.log-range > button:disabled { background: #f5f5f5; color: #a3a3a3; border-color: #e5e5e5; cursor: not-allowed; }
.log-range > span { grid-column: 1 / -1; color: #ad4716; font-size: 12px; }
.log-range > .success { color: #087c70; }
.time-trigger { font-size: 12px; font-weight: 400; }
.time-trigger :deep(.q-icon) { color: #737373; font-size: 16px; }
.time-trigger :deep(.q-btn__content) { flex-wrap: nowrap; }
:global(.q-menu.runtime-log-time-menu) { z-index: 10000; }
.time-picker { width: 290px; }
.picker-footer { display: flex; justify-content: flex-end; gap: 8px; padding: 8px 12px; border-top: 1px solid #eee; }
.picker-footer .q-btn { padding-inline: 12px; }
@container (max-width: 465px) {
  .log-range { grid-template-columns: 1fr; }
  .log-range > button { justify-self: end; }
}
</style>
