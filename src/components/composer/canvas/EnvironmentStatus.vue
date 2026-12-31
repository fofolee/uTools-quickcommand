<template>
  <template v-if="active">
    <button
      v-if="target === 'all'"
      type="button"
      class="environment-icon"
      :aria-label="title"
      @click.stop="
        open = true;
        refresh();
      "
    >
      <q-spinner v-if="checking || preparing" size="15px" />
      <q-icon v-else :name="icon(level)" :class="level" size="16px" />
      <q-tooltip>{{ title }} · {{ summary }}</q-tooltip>
    </button>
    <q-icon
      v-else-if="badge && warnings.length"
      class="environment-warning warn"
      name="warning_amber"
      size="16px"
      :aria-label="summary"
    >
      <q-tooltip :delay="160" max-width="300px">{{ summary }}</q-tooltip>
    </q-icon>
    <section
      v-else-if="!badge && (visible.length || checking || target === 'record')"
      class="environment-panel"
      :class="{ problem: warnings.length }"
      aria-live="polite"
    >
      <div class="environment-top">
        <q-spinner v-if="checking || preparing" size="14px" />
        <q-icon v-else :name="icon(level)" :class="level" size="16px" />
        <strong>{{
          checking
            ? "正在检测环境"
            : preparing
            ? "正在编译"
            : warnings.length
            ? "环境需要处理"
            : visible.length
            ? "首次使用"
            : "录制环境已就绪"
        }}</strong>
        <button
          type="button"
          class="environment-link"
          :disabled="checking"
          @click="refresh"
        >
          重新检测
        </button>
      </div>
      <div v-for="row of visible" :key="row.title" class="environment-line">
        <span v-if="row.level === 'warn' && !row.action"
          >{{ row.title }} · </span
        >{{ row.message }}
        <button
          v-if="row.action"
          type="button"
          class="environment-link"
          @click="resolve(row.action)"
        >
          {{ actionName(row.action) }}
        </button>
      </div>
    </section>
    <q-dialog v-if="target === 'all'" v-model="open">
      <q-card class="environment-details">
        <header class="row items-center">
          <strong>{{ title }}</strong
          ><q-space />
          <q-btn
            flat
            dense
            round
            icon="close"
            aria-label="关闭环境信息"
            v-close-popup
          />
        </header>
        <div v-for="row of rows" :key="row.title" class="environment-detail">
          <q-icon :class="row.level" :name="icon(row.level)" size="18px" />
          <div>
            <strong>{{ row.title }}</strong>
            <div>{{ row.message }}</div>
          </div>
          <q-btn
            v-if="row.action"
            flat
            dense
            no-caps
            color="primary"
            :label="actionName(row.action)"
            @click="resolve(row.action)"
          />
        </div>
        <footer class="row items-center">
          <span>{{
            mac
              ? "修改权限后如未生效，请重启 uTools。"
              : "操作管理员窗口时，请确认目标程序与 uTools 的权限级别。"
          }}</span>
          <q-btn
            flat
            dense
            no-caps
            color="primary"
            :loading="checking"
            icon="refresh"
            label="重新检测"
            @click="refresh"
          />
        </footer>
      </q-card>
    </q-dialog>
  </template>
</template>
<script setup>
import { computed, ref } from "vue";
import { useQuasar, copyToClipboard } from "quasar";
import { useEnvironment } from "js/composer/canvas/environment";
const props = defineProps({ target: [Object, String], badge: Boolean });
const { active, rows, checking, preparing, refresh } = useEnvironment(
  () => props.target
);
const open = ref(false),
  $q = useQuasar();
const mac = window.processPlatform === "darwin";
const title = (mac ? "Mac" : "Windows") + " 自动化环境";
const visible = computed(() => rows.value.filter((r) => r.level !== "ok"));
const warnings = computed(() =>
  visible.value.filter((r) => r.level === "warn")
);
const level = computed(() =>
  warnings.value.length ? "warn" : visible.value.length ? "info" : "ok"
);
const summary = computed(() =>
  checking.value
    ? "正在检测环境"
    : preparing.value
    ? "正在编译"
    : warnings.value.length
    ? warnings.value.map((r) => r.title + " · " + r.message).join(" ")
    : visible.value.length
    ? "首次使用将自动编译"
    : "已就绪"
);
const icon = (key) =>
  ({ warn: "warning_amber", info: "info_outline", ok: "check_circle_outline" }[
    key
  ]);
const actionName = (key) =>
  key === "copy"
    ? "复制安装命令"
    : key === "framework"
    ? "打开 Windows 功能"
    : "打开系统设置";
async function resolve(action) {
  try {
    if (action === "copy") {
      await copyToClipboard("xcode-select --install");
      $q.notify({
        message: "安装命令已复制，请在终端中运行",
        type: "positive",
      });
    } else await window.quickcomposer.environment.openSettings(action);
  } catch (e) {
    $q.notify({ type: "negative", message: e.message || String(e) });
  }
}
</script>
<style scoped>
.warn {
  color: #d89110;
}
.info {
  color: var(--blue, var(--q-primary));
}
.ok {
  color: #16a184;
}
.environment-warning {
  flex: none;
  cursor: help;
}
.environment-panel {
  margin-bottom: 12px;
  padding: 9px 11px;
  border-radius: 9px;
  font-size: 12px;
  line-height: 1.55;
  background: color-mix(in srgb, var(--blue, var(--q-primary)) 8%, transparent);
  overflow-wrap: anywhere;
}
.environment-panel.problem {
  background: color-mix(in srgb, #e6a021 11%, transparent);
}
.environment-top {
  display: flex;
  align-items: center;
  gap: 5px;
}
.environment-panel .environment-link {
  padding: 1px 3px;
  font: inherit;
  color: var(--blue, var(--q-primary));
  background: transparent;
  cursor: pointer;
  border: 0;
}
.environment-top .environment-link {
  margin-left: auto;
}
.environment-line {
  margin-top: 4px;
}
.environment-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.environment-details {
  width: 445px;
  max-width: 92vw;
  padding: 12px 18px;
  font-size: 13px;
  line-height: 1.55;
}
.environment-details header {
  font-size: 15px;
  margin-bottom: 8px;
}
.environment-detail,
.environment-details footer {
  display: flex;
  align-items: center;
  gap: 10px;
  border-top: 1px solid #8795ae36;
  padding: 9px 0;
}
.environment-detail > div,
.environment-details footer span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.environment-detail > div > div,
.environment-details footer span {
  opacity: 0.76;
  font-size: 12px;
}
.environment-details footer {
  padding-bottom: 0;
}
.environment-details :deep(.q-btn) {
  font-size: 12px;
}
</style>
