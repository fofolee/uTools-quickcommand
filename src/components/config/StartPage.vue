<template>
  <main class="start-page" :style="themeVars($root.activeTheme)">
    <div class="guide">
      <header>
        <h1>今天想创造什么？</h1>
        <q-select
          class="find"
          ref="search"
          :model-value="null"
          :options="results"
          option-label="label"
          use-input
          dense
          borderless
          hide-dropdown-icon
          hide-selected
          behavior="menu"
          :autofocus="$root.profile.autofocusSearch"
          :input-debounce="80"
          placeholder="搜命令、节点或子操作"
          aria-label="搜索命令"
          @filter="filter"
          popup-content-class="home-results"
          @update:model-value="open"
        >
          <template #prepend><q-icon name="search" size="19px" /></template>
          <template #append
            ><kbd>{{ shortcut }}K</kbd></template
          >
          <template #option="{ itemProps, opt }">
            <q-item v-bind="itemProps">
              <q-item-section avatar>
                <img
                  v-if="opt.command"
                  :src="opt.command.features.icon || 'logo/quickcommand.png'"
                  width="24"
                  height="24"
                />
                <q-icon
                  v-else
                  :name="opt.icon || 'account_tree'"
                  color="primary"
                  size="21px"
                />
              </q-item-section>
              <q-item-section>
                <q-item-label
                  v-for="(line, i) in lines(opt)"
                  :key="i"
                  :caption="!!i"
                  class="ellipsis"
                >
                  <span
                    v-for="(part, j) in line"
                    :key="j"
                    :class="{ hit: part.hit }"
                    >{{ part.text }}</span
                  >
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <div class="row no-wrap">
                  <q-btn
                    v-if="opt.command && canRun(opt.command)"
                    flat
                    round
                    dense
                    size="sm"
                    icon="play_arrow"
                    aria-label="运行"
                    @mousedown.prevent
                    @click.stop="run(opt)"
                    ><q-tooltip>运行</q-tooltip></q-btn
                  >
                  <q-btn
                    flat
                    round
                    dense
                    size="sm"
                    :icon="has(opt) ? 'push_pin' : 'push_pin_outline'"
                    :color="has(opt) ? 'primary' : undefined"
                    :aria-label="pinLabel(opt)"
                    @mousedown.prevent
                    @click.stop="toggleHomePin(opt.key)"
                    ><q-tooltip>{{ pinLabel(opt) }}</q-tooltip></q-btn
                  >
                </div>
              </q-item-section>
            </q-item>
          </template>
          <template #no-option
            ><q-item dense
              ><q-item-section
                >没有匹配项，试试「去空格」或「图片」</q-item-section
              ></q-item
            ></template
          >
        </q-select>
        <q-btn
          flat
          round
          dense
          icon="settings"
          aria-label="设置"
          @click="emit('settings')"
          ><q-tooltip>设置与主题</q-tooltip></q-btn
        >
      </header>
      <div v-if="pinned.length" class="pins" aria-label="已固定">
        <div v-for="opt in pinned" :key="opt.key" class="pin">
          <button
            class="open-pin"
            @click="open(opt)"
            :title="
              opt.label +
              (opt.command
                ? active(opt.command)
                  ? ' · 定位卡片'
                  : ' · 已停用，查看卡片'
                : ' · 新建流程')
            "
          >
            <img
              v-if="opt.command"
              :src="opt.command.features.icon || 'logo/quickcommand.png'"
              width="18"
              height="18"
            />
            <q-icon
              v-else
              :name="opt.icon || 'account_tree'"
              color="primary"
              size="18px"
            />
            <span class="ellipsis">{{ opt.label }}</span>
            <small v-if="opt.command && !active(opt.command)">已停用</small>
          </button>
          <button
            v-if="opt.command && canRun(opt.command)"
            aria-label="运行"
            title="运行"
            @click="run(opt)"
          >
            <q-icon name="play_arrow" />
          </button>
          <button
            aria-label="取消固定"
            title="取消固定"
            @click="toggleHomePin(opt.key)"
          >
            <q-icon name="push_pin" color="primary" />
          </button>
        </div>
      </div>
      <div class="paths">
        <section
          v-for="path in paths"
          :key="path.id"
          :class="['path', path.id]"
        >
          <div class="intro">
            <button class="title" @click="launch(path)">
              <StartArt :type="path.id" />
              <strong>{{ path.title }}</strong>
            </button>
            <p>{{ path.hint }}</p>
            <form v-if="path.id === 'ai'" class="ask" @submit.prevent="ask">
              <input
                v-model="question"
                placeholder="直接问 AI…"
                aria-label="问 AI"
                @keydown.enter="
                  if ($event.isComposing) $event.preventDefault();
                "
              />
              <button
                :aria-label="question.trim() ? '发送问题' : '打开 AI 工作台'"
                :title="question.trim() ? '发送问题' : '打开 AI 工作台'"
              >
                <q-icon
                  :name="question.trim() ? 'arrow_upward' : 'arrow_forward'"
                />
              </button>
            </form>
            <button v-else class="create" @click="launch(path)">
              <q-icon name="add" />{{ path.action }}
            </button>
          </div>
          <div class="links">
            <div class="caption">
              <small>{{ caption(path) }}</small>
              <button
                class="next"
                :aria-label="path.title + ' · ' + caption(path)"
                aria-haspopup="menu"
              >
                <q-icon name="expand_more" />
                <q-menu
                  anchor="bottom right"
                  self="top right"
                  class="home-results"
                >
                  <q-list>
                    <q-item
                      v-for="item in entries(path)"
                      :key="item.id || item.label"
                      clickable
                      v-close-popup
                      @click="item.open()"
                    >
                      <q-item-section avatar
                        ><q-icon :name="item.icon" color="primary" size="18px"
                      /></q-item-section>
                      <q-item-section class="ellipsis">{{
                        item.label
                      }}</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </button>
            </div>
            <button
              class="link"
              :title="entry(path).label"
              @click="entry(path).open()"
            >
              <q-icon :name="entry(path).icon" />
              <span class="ellipsis">{{ entry(path).label }}</span>
              <q-icon class="arrow" name="north_east" />
            </button>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>

<script setup>
import { computed, ref, shallowRef, onMounted, onUnmounted } from "vue";
import { homeItems, homeSearch, homeFlow, resultLines } from "js/homeActions";
import { homePins, toggleHomePin } from "js/homePins";
import { canLaunch } from "js/commandDock";
import { useCommandManager } from "js/commandManager";
import StartArt from "./StartArt.vue";
import { aiConversationStore } from "js/aiConversationStore";
import { examples } from "js/composer/examples";

const { state } = useCommandManager();
const active = (command) =>
  state.activatedQuickCommandFeatureCodes.includes(command.features.code);
const canRun = (command) => canLaunch(command, active(command));
const props = defineProps({
  commands: Object,
  threads: Array,
  recentEditors: Array,
});
const emit = defineEmits([
  "assistant",
  "run",
  "create",
  "edit",
  "locate",
  "settings",
]);
function themeVars(theme) {
  if (!theme) return {};
  return {
    "--left": `color-mix(in srgb, ${theme.left} ${theme.opacity}%, #6591ff)`,
    "--right": `color-mix(in srgb, ${theme.right} ${theme.opacity}%, #af87ff)`,
    "--theme": theme.accent,
  };
}
const question = ref("");
const results = shallowRef([]);
const search = ref();
const shortcut = window.utools.isMacOS() ? "⌘" : "Ctrl+";
function focusSearch(e) {
  const el = search.value?.$el;
  if (
    !(window.utools.isMacOS() ? e.metaKey : e.ctrlKey) ||
    e.key.toLowerCase() !== "k" ||
    e.shiftKey ||
    e.altKey ||
    !el?.offsetWidth ||
    el.closest("[inert]") ||
    document.querySelector(".q-dialog")
  )
    return;
  e.preventDefault();
  search.value.focus();
  el.querySelector("input")?.select();
}
onMounted(() => document.addEventListener("keydown", focusSearch));
onUnmounted(() => document.removeEventListener("keydown", focusSearch));
const items = computed(() => homeItems(props.commands));
const pinned = computed(() =>
  homePins.value
    .map((key) => items.value.find((x) => x.key === key))
    .filter(Boolean)
);
const has = (opt) => homePins.value.includes(opt.key);
const pinLabel = (opt) => (has(opt) ? "取消固定" : "固定到首页");
function open(opt) {
  if (opt.command) emit("locate", opt.command);
  else emit("create", "quickcomposer", homeFlow(opt));
}
const query = ref("");
function lines(opt) {
  return resultLines(opt, query.value, opt.command && active(opt.command));
}
function run(opt) {
  search.value.hidePopup();
  emit("run", opt.command.features.code);
}
function filter(value, update, abort) {
  if (!value.trim()) return abort();
  update(() => {
    query.value = value.trim();
    results.value = homeSearch(items.value, value);
  });
}
function ask() {
  const prompt = question.value.trim();
  emit("assistant", {
    prompt,
    send: !!prompt,
    accepted: () => {
      question.value = "";
    },
  });
}
function launch(path) {
  if (path.id === "ai") emit("assistant");
  else emit("create", path.id);
}
function recentCommands(composer) {
  const matches = (id) =>
    !homePins.value.includes("cmd:" + id) &&
    props.commands[id] &&
    (props.commands[id].program === "quickcomposer") === composer;
  const ids = props.recentEditors.filter(matches);
  if (!ids.length) {
    const order = (id) => props.commands[id].order ?? Number.MAX_SAFE_INTEGER;
    ids.push(
      ...Object.keys(props.commands)
        .filter((id) => !id.startsWith("default_") && matches(id))
        .sort((a, b) => order(a) - order(b))
    );
  }
  return ids.slice(0, 5).map((id) => ({
    id,
    label: props.commands[id].features.explain,
    icon: composer ? "qc_flow" : "qc_command",
    open: () => emit("edit", id),
  }));
}

function caption(path) {
  if (!path.recent.length) return path.suggestion;
  return props.recentEditors.includes(path.recent[0].id)
    ? "最近使用"
    : path.caption;
}
function entries(path) {
  if (path.recent.length) return path.recent;
  return [path.sample, ...path.more];
}
function entry(path) {
  return path.recent[0] || path.sample;
}
const prompt = "做一个美观的网络测速工具";
const demos = examples.flatMap((g) => g.items);
const demo = demos.find((item) => item.startLabel);
const paths = computed(() => [
  {
    id: "ai",
    title: "问问 AI",
    hint: "说说你的想法，让 AI 帮你创建工具或解答问题。",
    caption: "最近使用",
    suggestion: "试着问",
    sample: {
      icon: "speed",
      label: prompt,
      open: () => emit("assistant", { prompt }),
    },
    more: [
      "做一个内存监控小组件",
      "做一个美观的IP归属地查询工具",
      "做一个文件批量重命名工具",
      "快捷命令能干什么",
    ].map((prompt) => ({
      icon: "chat_bubble_outline",
      label: prompt,
      open: () => emit("assistant", { prompt }),
    })),
    recent: aiConversationStore
      .recentConversations(props.threads, 5)
      .map((t) => ({
        id: t.id,
        label: t.title,
        icon: "chat_bubble_outline",
        open: () => emit("assistant", { thread: t.id }),
      })),
  },
  {
    id: "quickcommand",
    title: "写脚本",
    hint: "调用 uTools API，获取文件路径、屏幕信息等。",
    action: "新建脚本",
    caption: "已有脚本",
    suggestion: "试试 uTools API",
    sample: {
      icon: "folder_open",
      label: "获取桌面路径",
      open: () =>
        emit("create", "quickcommand", {
          cmd: 'const desktop = utools.getPath("desktop");\nconsole.log(desktop);',
        }),
    },
    more: [
      ["读取剪贴板文本", "electron.clipboard.readText()"],
      ["获取屏幕信息", "utools.getPrimaryDisplay()"],
      ["获取下载目录", 'utools.getPath("downloads")'],
      ["获取鼠标位置", "utools.getCursorScreenPoint()"],
    ].map(([label, expr]) => ({
      icon: "qc_command",
      label,
      open: () =>
        emit("create", "quickcommand", { cmd: "console.log(" + expr + ");" }),
    })),
    recent: recentCommands(false),
  },
  {
    id: "quickcomposer",
    title: "可视化编排",
    hint: "拖拽连接步骤，不写代码也能自动填表、采集数据。",
    action: "新建流程",
    caption: "已有流程",
    suggestion: "体验自动化",
    sample: {
      icon: demo.icon,
      label: demo.startLabel,
      open: () => open(demo),
    },
    more: demos
      .filter((item) => item !== demo)
      .slice(0, 4)
      .map((item) => ({ ...item, open: () => open(item) })),
    recent: recentCommands(true),
  },
]);
</script>
<style scoped>
.start-page {
  --base: #fff;
  --theme: var(--q-primary);
  --left: #6591ff;
  --right: #af87ff;
  --line: color-mix(in srgb, currentColor 10%, transparent);
  --card: var(--card-glass, color-mix(in srgb, var(--base) 86%, transparent));
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  container-type: inline-size;
  overflow: auto;
  color: var(--utools-font-color);
  border-left: 1px solid var(--line);
}
/* 余量不足时先收起底部留白，卡片保持自然高度。 */
.start-page::after {
  content: "";
  flex: 0 1 clamp(var(--search-bar-offset, 0px), 24vh - 132px, 8vh);
}
.body--dark .start-page {
  --base: #30343a;
}
.guide {
  width: min(1040px, 94%);
  margin: 0 auto;
  padding: clamp(14px, 2.5vh, 26px) 0;
  min-width: 0;
  flex: none;
}
header,
button,
.ask,
.title,
.caption {
  display: flex;
  align-items: center;
}
header {
  gap: 12px;
  margin: 0 0 clamp(14px, 2.2cqw, 24px);
}
h1 {
  margin: 0 auto 0 0;
  font-size: clamp(21px, 3.2cqw, 30px);
  line-height: 1.4;
  font-weight: 680;
  letter-spacing: 0;
}
.find {
  width: clamp(220px, 34%, 312px);
  padding: 0 13px;
  border: 1px solid var(--line);
  background: var(--card);
  border-radius: 14px;
  backdrop-filter: blur(14px);
}
.find :deep(.q-field__native),
.find :deep(input) {
  font-size: 13px;
}
.find :deep(.q-field__control),
.find :deep(.q-field__marginal) {
  height: 36px;
  min-height: 36px;
}
.paths {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(12px, 2cqw, 24px);
}
.path {
  --tone: var(--theme);
  --pad: clamp(14px, 2.3cqw, 26px);
  --ink: color-mix(in srgb, var(--tone) 67%, #151823);
  display: grid;
  grid-template-rows: subgrid;
  grid-template-columns: minmax(0, 1fr);
  grid-row: span 2;
  gap: 0;
  border-radius: 20px;
  background: var(--card);
  backdrop-filter: blur(18px);
  border: 1px solid color-mix(in srgb, var(--base) 58%, var(--line));
  box-shadow: 0 5px 20px #16253708, 0 1px 3px #16253708;
  overflow: hidden;
}
.path:is(:hover, :focus-within) {
  border-color: color-mix(in srgb, var(--tone) 44%, var(--base));
  box-shadow: 0 10px 24px color-mix(in srgb, var(--tone) 15%, transparent),
    0 2px 5px #1625370a;
}
@media (prefers-reduced-motion: no-preference) {
  .path {
    transition: transform 180ms ease, border-color 180ms ease,
      box-shadow 180ms ease;
  }
  .path:hover {
    transform: translateY(-3px);
  }
}
.ai {
  --action: #8661e8;
}
.quickcommand {
  --action: #5286ee;
  --tone: color-mix(in srgb, var(--left) 64%, var(--theme));
}
.quickcomposer {
  --action: #f39747;
  --tone: color-mix(in srgb, var(--right) 72%, var(--theme));
}
.body--dark .path {
  --ink: color-mix(in srgb, var(--tone) 52%, white);
}
.intro {
  min-width: 0;
  padding: var(--pad);
  display: flex;
  flex-direction: column;
  background: radial-gradient(
    ellipse at 92% 0%,
    color-mix(in srgb, var(--tone) 15%, transparent),
    transparent 72%
  );
}
button:not(.q-btn) {
  cursor: pointer;
  font: inherit;
  background: transparent;
  text-align: left;
  color: inherit;
  border: 0;
  padding: 0;
}
.title {
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
}
strong {
  font-size: clamp(17px, 2.45cqw, 22px);
  font-weight: 650;
}
.title:hover strong {
  color: var(--ink);
}
p {
  font-size: clamp(13px, 1.6cqw, 15px);
  line-height: 1.75;
  opacity: 0.77;
  margin: 7px 0 14px;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.create,
.ask {
  height: 40px;
  gap: 6px;
  justify-content: center;
  border-radius: 11px;
  margin: auto 0 0;
}
.path .create {
  background: color-mix(in srgb, var(--action) 15%, var(--base));
  color: color-mix(in srgb, var(--action) 64%, #101621);
  font-size: 14px;
  font-weight: 600;
}
.body--dark .path .create {
  color: color-mix(in srgb, var(--action) 58%, white);
}
.path .create:hover {
  background: color-mix(in srgb, var(--action) 23%, var(--base));
}
.create i {
  font-size: 18px;
}
.ask {
  background: var(--base);
  border: 1px solid color-mix(in srgb, var(--ink) 38%, transparent);
  padding: 4px 5px 4px 11px;
}
.ask input::placeholder {
  color: color-mix(in srgb, currentColor 68%, transparent);
}
.ask input {
  background: none;
  border: 0;
  min-width: 0;
  flex: 1;
  color: inherit;
  font-size: 13px;
  outline: 0;
}
.ask button {
  justify-content: center;
  background: var(--action);
  color: white;
  border-radius: 8px;
  height: 28px;
  width: 28px;
  font-size: 17px;
}
.ask button:hover {
  background: color-mix(in srgb, var(--action) 88%, black);
}
.ask:focus-within,
.find:focus-within {
  border-color: var(--ink, var(--theme));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--theme) 10%, transparent);
}
.links {
  min-width: 0;
  padding: 0 var(--pad) 10px;
}
.caption {
  border-top: 1px solid var(--line);
  padding-top: 9px;
  justify-content: space-between;
  min-height: 32px;
}
.caption .next {
  border-radius: 6px;
  padding: 2px;
}
.caption .next:hover {
  background: var(--transparent-bg-color);
}
small {
  font-size: 12px;
  opacity: 0.68;
}
.links .link {
  width: calc(100% + 12px);
  margin: 0 -6px;
  padding: 10px 6px;
  gap: 8px;
  border-radius: 9px;
  font-size: clamp(13px, 1.5cqw, 14px);
}
.links .link:hover,
.links .link:focus-visible {
  background: color-mix(in srgb, var(--tone) 10%, transparent);
  color: var(--ink);
}
.links i {
  font-size: 16px;
  color: var(--ink);
}
.links .arrow {
  margin-left: auto;
  font-size: 13px;
  opacity: 0.56;
}
kbd {
  font: 12px system-ui;
  border: 1px solid var(--line);
  border-radius: 5px;
  padding: 1px 5px;
  opacity: 0.7;
}
.pins,
.pin,
.pin button {
  display: flex;
  align-items: center;
}
.pins {
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.pin {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 4px 6px;
  max-width: 100%;
  box-shadow: 0 2px 6px #13234e06;
}
.pin button {
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  font-size: 16px;
  border-radius: 7px;
  padding: 6px;
  opacity: 0.58;
}
.pin .open-pin {
  min-width: 0;
  gap: 8px;
  font-size: 13px;
  opacity: 1;
  font-weight: 500;
}
.pin button[aria-label="运行"] {
  color: var(--theme);
  opacity: 1;
  font-size: 18px;
}
.pin button:hover {
  background: var(--line);
  opacity: 1;
}
@media (max-height: 480px) {
  .guide {
    padding: 12px 0;
  }
  header {
    margin-bottom: 12px;
  }
  p {
    margin: 10px 0 12px;
  }
  .path {
    --pad: 13px;
  }
  .caption {
    padding-top: 5px;
  }
  .links .link {
    padding-block: 8px;
  }
}
@container (max-width:605px) {
  .paths {
    grid-template-columns: 1fr;
  }
  .path {
    grid-row: auto;
    grid-template-rows: auto;
  }
  header {
    flex-wrap: wrap;
  }
  .find {
    min-width: 0;
    flex: 1;
  }
}
</style>

<style>
.home-results.q-menu {
  padding: 5px;
  border-radius: 14px;
  box-shadow: 0 8px 32px #10274721, 0 0 0 1px #8293ad33;
  min-width: min(356px, 90vw) !important;
  max-width: min(410px, 94vw) !important;
}
.home-results .q-item {
  padding: 9px 10px;
  min-height: 39px;
  border-radius: 9px;
  font-size: 13px;
}
.home-results .q-item__section--avatar {
  min-width: 34px;
  padding-right: 10px;
}
.home-results .q-item__label--caption {
  font-size: 11px;
}
.home-results .q-btn {
  width: 29px;
  height: 29px;
  font-size: 10px !important;
}
.home-results .q-btn[aria-label="运行"] {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 9%, transparent);
  margin-right: 4px;
}
.home-results .hit {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
  border-radius: 3px;
  font-weight: 650;
}
</style>
