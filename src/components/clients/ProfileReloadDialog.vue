<template>
  <q-dialog ref="dialogRef" persistent aria-labelledby="profile-reload-title"
    aria-describedby="profile-reload-warning" @hide="onDialogHide">
    <q-card flat class="profile-reload">
      <div class="reload-heading">
        <span class="reload-icon">
          <q-icon name="sync" size="21px" />
        </span>
        <h2 id="profile-reload-title">{{ conflict ? "招聘系统已更新职位画像" : "重新加载职位画像？" }}</h2>
      </div>
      <div v-if="currentVersion !== latestVersion" class="versions">
        <div>当前编辑 <strong>{{ currentVersion || "未知" }}</strong></div>
        <q-icon name="arrow_forward" size="18px" color="grey-6" />
        <div>招聘最新 <strong class="latest">{{ latestVersion }}</strong></div>
      </div>
      <p v-else class="same-version">
        当前版本为 {{ latestVersion }}。{{ conflict ? "招聘系统中的画像主体或发布状态已变化。" : "" }}
      </p>
      <p id="profile-reload-warning">加载最新画像会放弃当前未保存的修改。</p>
      <div class="reload-actions">
        <q-btn autofocus flat no-caps label="保留当前编辑" class="keep-edit" @click="onDialogCancel" />
        <q-btn unelevated no-caps label="加载最新画像" class="load-latest" @click="onDialogOK()" />
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { useDialogPluginComponent } from "quasar";

defineProps({
  currentVersion: String,
  latestVersion: { type: String, required: true },
  conflict: Boolean
});
defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent();
</script>

<style scoped lang="scss">
.profile-reload {
  width: 424px;
  max-width: calc(100vw - 32px);
  padding: 24px;
  border-radius: 16px;
  color: #252b32;
  font-size: 14px;

  .reload-heading, .versions, .reload-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .reload-icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: #e7f8f5;
    color: #008b80;
  }
  h2 {
    margin: 0;
    font: inherit;
    font-size: 18px;
    font-weight: 600;
  }
  .versions {
    justify-content: space-evenly;
    margin: 20px 0 14px;
    padding: 15px 8px;
    border-radius: 10px;
    background: #f6f8fa;
    color: #606976;
    font-size: 13px;
    text-align: center;
    strong {
      display: inline-block;
      margin-left: 4px;
      color: #303945;
      font-size: 16px;
      overflow-wrap: anywhere;
    }
    .latest { color: #008578; }
  }
  p {
    margin: 0;
    color: #555e69;
    line-height: 1.65;
  }
  .same-version { margin: 16px 0 4px; }
  .reload-actions {
    justify-content: flex-end;
    margin-top: 24px;
    .q-btn {
      min-height: 38px;
      padding: 0 14px;
      border-radius: 8px;
      font-size: 14px;
    }
  }
  .keep-edit { border: 1px solid #dce1e6; }
  .load-latest { background: #008578; color: white; }
  @media (max-width: 420px) {
    padding: 18px;
    .versions strong { display: block; margin: 3px 0 0; }
    .reload-actions .q-btn { flex: 1; padding: 0 4px; }
  }
}
</style>
