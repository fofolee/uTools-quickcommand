<template>
  <q-card class="picker">
    <header class="row items-center">
      <strong>更换图标</strong><q-space /><q-btn
        flat
        dense
        round
        icon="close"
        aria-label="关闭"
        v-close-popup
      />
    </header>
    <nav>
      <q-btn
        v-for="(item, id) in tabs"
        :key="id"
        flat
        dense
        no-caps
        :icon="item[0]"
        :label="item[1]"
        :class="{ active: tab === id }"
        :disable="busy"
        @click="
          tab = id;
          error = '';
          note = '';
        "
      />
    </nav>
    <main>
      <aside>
        <div class="preview"><img :src="preview" width="80" /></div>
        <div class="samples">
          <span
            v-for="bg in ['#fff', '#242734']"
            :key="bg"
            :style="{ background: bg }"
            ><img :src="preview" width="32"
          /></span>
        </div>
        <small>{{ chosen ? "预览 · PNG" : "当前图标" }}</small>
      </aside>
      <section>
        <template v-if="tab === 'ai'">
          <div class="row items-center">
            <span class="ellipsis col text-caption">{{ model }}</span
            ><q-btn
              flat
              dense
              icon="tune"
              size="sm"
              label="AI 设置"
              @click="config = true"
              :disable="busy"
            />
          </div>
          <q-input
            outlined
            dense
            v-model="title"
            label="命令名称"
            placeholder="例如 文本去重"
            :disable="busy"
          />
          <q-input
            outlined
            dense
            v-model="style"
            label="设计偏好（可选）"
            placeholder="例如 蓝绿配色、突出纸张轮廓"
            :disable="busy"
          />
          <div class="row items-center">
            <q-btn
              unelevated
              class="generate"
              :icon="generated ? 'refresh' : 'auto_awesome'"
              :label="generated ? '重新生成' : '生成图标'"
              :disable="busy || !title.trim()"
              @click="generate"
            />
            <q-space /><q-btn
              flat
              dense
              v-if="alternative"
              :label="alternative.label"
              @click="swap"
              :disable="busy"
            />
          </div>
        </template>
        <template v-else-if="tab === 'local'">
          <button class="local" @click="local" :disabled="busy">
            <q-icon
              name="upload_file"
              size="32px"
              color="primary"
            />选择本地图片或应用<small
              >PNG、JPEG、SVG、WebP、ICO、APP、EXE 等</small
            >
          </button>
        </template>
        <template v-else-if="tab === 'web'">
          <b>网络图片</b>
          <q-input
            outlined
            dense
            clearable
            v-model="url"
            label="图片地址"
            placeholder="https://"
            @keyup.enter="remote(url)"
          />
          <q-btn
            class="generate self-start"
            unelevated
            label="加载预览"
            :disable="busy || !url"
            @click="remote(url)"
          />
        </template>
        <Icons8Search v-else @select="remote" />
        <small v-if="busy"><q-spinner class="q-mr-xs" />{{ progress }}</small>
        <small v-else-if="error" class="text-negative">{{ error }}</small>
        <small v-else>{{
          note ||
          (tab === "ai"
            ? "根据名称生成，调用模型可能计费。"
            : "确认后保存为 PNG，不依赖原路径。")
        }}</small>
      </section>
    </main>
    <q-separator />
    <footer class="row justify-end q-gutter-xs">
      <q-btn flat label="取消" v-close-popup /><q-btn
        unelevated
        color="primary"
        label="使用图标"
        :disable="!chosen || busy"
        @click="$emit('iconChanged', chosen)"
        v-close-popup
      />
    </footer>
    <q-dialog v-model="config"
      ><AIConfig initial-page="image" @save="refresh"
    /></q-dialog>
  </q-card>
</template>
<script setup>
import { ref, computed } from "vue";
import { utoolsFull } from "js/utools";
import { generateIcon, readIconConfig, selectedChat } from "js/commandIcon";
import { normalizeIcon } from "js/commandIcon/normalize";
import AIConfig from "components/ai/models/AIConfig.vue";
import Icons8Search from "./icon/Icons8Search.vue";
const props = defineProps({ name: String, icon: String });
defineEmits(["iconChanged"]);
const tabs = {
  ai: ["auto_awesome", "AI 生成"],
  local: ["folder_open", "本地文件"],
  web: ["link", "网络图片"],
  search: ["search", "Icons8"],
};
const tab = ref("ai"),
  title = ref(props.name || ""),
  style = ref(""),
  url = ref("");
const model = ref(""),
  config = ref(false),
  busy = ref(false),
  progress = ref(""),
  error = ref(""),
  note = ref("");
const chosen = ref(""),
  generated = ref(false),
  alternative = ref(null);
const preview = computed(
  () => chosen.value || props.icon || "logo/quickcommand.png"
);
function refresh() {
  config.value = false;
  const settings = readIconConfig(),
    chat = selectedChat();
  model.value = settings.provider
    ? settings.model
    : chat
    ? "SVG · " + (chat.name || chat.model)
    : "尚未配置模型";
}
refresh();
function swap() {
  const { icon, label } = alternative.value;
  alternative.value = {
    icon: chosen.value,
    label: label === "查看初稿" ? "查看定稿" : "查看初稿",
  };
  chosen.value = icon;
}
async function load(task) {
  if (busy.value) return;
  busy.value = true;
  error.value = note.value = "";
  progress.value = "正在读取图片";
  try {
    const result = await task();
    if (!result) return;
    chosen.value = result.icon;
    generated.value = tab.value === "ai";
    alternative.value = result.draft
      ? { icon: result.draft, label: "查看初稿" }
      : null;
    note.value = result.note;
  } catch (e) {
    error.value = e.message || "加载失败，请重试";
  } finally {
    busy.value = false;
  }
}
function generate() {
  load(() =>
    generateIcon(title.value, {
      style: style.value,
      progress: (p) => (progress.value = p),
    })
  );
}
function remote(value) {
  load(async () => {
    if (!/^https?:\/\//i.test(value))
      throw Error("请填写 HTTP 或 HTTPS 图片地址");
    return { icon: await normalizeIcon(value) };
  });
}
function local() {
  load(async () => {
    const [path] =
      utoolsFull.showOpenDialog({
        title: "选择图片或应用",
        filters: [
          {
            name: "图片和应用",
            extensions: [
              "png",
              "jpg",
              "jpeg",
              "bmp",
              "ico",
              "gif",
              "webp",
              "svg",
              "app",
              "exe",
            ],
          },
        ],
      }) || [];
    if (!path) return;
    const value = /\.(app|exe)$/i.test(path)
      ? await utoolsFull.getFileIcon(path)
      : path;
    return { icon: await normalizeIcon(value) };
  });
}
</script>
<style scoped>
.picker {
  width: 608px;
  max-width: 94vw !important;
  border-radius: 18px;
  background: var(--utools-bg-color);
  --tint: color-mix(in srgb, var(--q-primary) 11%, transparent);
}
header {
  padding: 14px 20px 10px;
  font-size: 17px;
}
nav {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0 20px;
  padding: 4px;
  border-radius: 12px;
  background: color-mix(in srgb, currentColor 5%, transparent);
}
.q-btn {
  border-radius: 9px;
  font-size: 13px;
}
.active,
.generate {
  background: var(--tint);
  color: var(--q-primary);
}
main {
  display: grid;
  grid-template-columns: 30% minmax(0, 1fr);
  gap: 24px;
  padding: 20px;
  min-height: 270px;
}
aside,
section,
.local {
  display: flex;
  flex-direction: column;
  gap: 12px;
  justify-content: center;
}
aside {
  align-items: center;
}
.preview,
.samples span {
  display: grid;
  place-items: center;
  border: 1px solid color-mix(in srgb, currentColor 9%, transparent);
  border-radius: 14px;
}
.preview {
  width: 100%;
  height: 128px;
  background: repeating-conic-gradient(#8881 0 25%, transparent 0 50%) 0/16px
    16px;
}
.samples {
  display: flex;
  gap: 8px;
  width: 100%;
}
.samples span {
  flex: 1;
  height: 50px;
  border-radius: 10px;
}
small {
  font-size: 12px;
  opacity: 0.76;
  overflow-wrap: anywhere;
}
.local {
  align-items: center;
  border: 1px dashed var(--q-primary);
  background: var(--tint);
  color: inherit;
  border-radius: 14px;
  height: 172px;
  cursor: pointer;
}
footer {
  padding: 12px 20px;
}
</style>
