<template>
  <main class="start-page" :style="themeVars($root.activeTheme)">
    <div class="guide">
      <header>
        <h1>今天想做什么？</h1>
        <q-select
          class="find"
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
          placeholder="搜索命令或拼音首字母"
          aria-label="搜索命令"
          @filter="filter"
          @update:model-value="emit('locate', $event.command)"
        >
          <template #prepend><q-icon name="search" size="19px" /></template>
          <template #option="{ itemProps, opt }">
            <q-item v-bind="itemProps">
              <q-item-section
                avatar
                style="min-width: 36px; padding-right: 10px"
              >
                <img
                  :src="opt.command.features.icon || 'logo/quickcommand.png'"
                  alt=""
                  width="24"
                  height="24"
                  style="object-fit: contain; border-radius: 5px"
                />
              </q-item-section>
              <q-item-section>{{ opt.label }}</q-item-section>
            </q-item>
          </template>
          <template #no-option
            ><q-item dense
              ><q-item-section>没有找到匹配的命令</q-item-section></q-item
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
                v-if="path.recent.length > 1"
                class="next"
                :aria-label="'下一条' + path.title"
                title="下一条"
                @click="advance(path)"
              >
                <q-icon name="navigate_next" />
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
import { computed, ref, shallowRef, watch } from "vue";
import StartArt from "./StartArt.vue";
import { aiConversationStore } from "js/aiConversationStore";
import { examples } from "js/composer/examples";
import { flow } from "js/composer/core/document";
const props = defineProps({
  commands: Object,
  threads: Array,
  recentEditors: Array,
});
const emit = defineEmits(["assistant", "create", "edit", "locate", "settings"]);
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
function filter(value, update, abort) {
  const term = value.trim();
  if (!term) return abort();
  update(() => {
    results.value = Object.values(props.commands)
      .filter((c) => window.pinyinMatch.match(c.features.explain, term))
      .map((command) => ({ label: command.features.explain, command }));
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
  return ids.slice(0, 3).map((id) => ({
    id,
    label: props.commands[id].features.explain,
    icon: composer ? "account_tree" : "code",
    open: () => emit("edit", id),
  }));
}
const positions = ref({});
function caption(path) {
  if (!path.recent.length) return path.suggestion;
  return props.recentEditors.includes(path.recent[0].id)
    ? "最近使用"
    : path.caption;
}
function advance(path) {
  positions.value[path.id] =
    ((positions.value[path.id] || 0) + 1) % path.recent.length;
}
function entry(path) {
  return path.recent[positions.value[path.id]] || path.recent[0] || path.sample;
}
const prompt = "做一个网络测速工具";
const demo = examples
  .flatMap((group) => group.items)
  .find((item) => item.startLabel);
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
    recent: aiConversationStore.recentConversations(props.threads).map((t) => ({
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
      open: () => {
        const main = flow();
        main.nodes = demo.build([main]).nodes;
        emit("create", "quickcomposer", { flows: [main] });
      },
    },
    recent: recentCommands(true),
  },
]);
paths.value.forEach(({ id }, index) => {
  watch(
    () => paths.value[index].recent[0]?.id,
    () => {
      positions.value[id] = 0;
    }
  );
});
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
