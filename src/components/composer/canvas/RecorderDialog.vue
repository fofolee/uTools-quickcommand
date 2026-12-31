<template>
  <button
    type="button"
    class="canvas-action"
    :class="{ recording: busy }"
    :aria-pressed="busy"
    @click="visible = true"
  >
    <q-icon name="radio_button_checked" />{{ busy ? "录制中" : "录制" }}
  </button>
  <q-dialog
    v-model="visible"
    :persistent="busy || !!playback"
    @hide="passwords = {}"
  >
    <q-card class="recorder" :class="{ live: busy }">
      <header class="row items-center no-wrap">
        <span class="symbol"
          ><q-icon
            :name="
              busy
                ? 'fiber_manual_record'
                : events.length
                ? 'checklist'
                : 'radio_button_checked'
            "
        /></span>
        <div class="col">
          <strong>{{
            preparing
              ? "正在准备录制"
              : busy
              ? "正在录制"
              : events.length
              ? "审阅录制动作"
              : "流程录制"
          }}</strong>
          <div class="caption">
            {{
              busy || events.length
                ? (mode === "web" ? "uBrowser 网页" : "桌面操作") +
                  " · " +
                  events.length +
                  " 个动作"
                : "选择录制方式，完成后可逐步编辑"
            }}
          </div>
        </div>
        <q-spinner v-if="preparing" color="primary" />
        <span v-else-if="busy" class="timer">{{ clock }}</span>
        <q-btn
          v-else
          flat
          round
          dense
          icon="close"
          :disable="!!playback"
          aria-label="关闭录制"
          v-close-popup
        />
      </header>
      <main :inert="!!playback">
        <div v-if="!busy && !events.length" class="modes">
          <button
            v-for="m in modes"
            :key="m.id"
            :aria-pressed="mode === m.id"
            @click="
              mode = m.id;
              error = '';
            "
          >
            <q-icon :name="m.icon" size="23px" />
            <span
              ><b>{{ m.name }}</b
              ><small>{{ m.hint }}</small></span
            >
            <q-icon
              :name="mode === m.id ? 'check_circle' : 'radio_button_unchecked'"
              size="17px"
            />
          </button>
        </div>
        <template v-if="!busy && !events.length">
          <template v-if="mode === 'desktop'">
            <EnvironmentStatus target="record" />
            <div class="guide">
              <q-icon name="open_in_new" size="18px" />
              <div>
                <b>先分离插件窗口，再切换到目标应用</b>
                <p v-if="platform === 'darwin'">
                  录制文字请先点击空输入框。无法读取文字时，按 ⌃⌥T 打开文字面板。
                  <br />
                  <q-checkbox
                    dense
                    v-model="elements"
                    label="优先识别窗口元素，无法识别时保留坐标"
                  />
                </p>
                <p v-else-if="platform === 'win32'">
                  请保持目标程序与 uTools 的权限级别一致。
                </p>
                <p v-else>
                  记录窗口切换、部分按键和按屏幕坐标点击。回放时请保持窗口位置不变。
                  <br />
                  需要 X11、Python 3 和 libX11。Wayland 请使用网页录制。<code
                    >sudo apt install python3 libx11-6</code
                  >
                </p>
              </div>
            </div>
          </template>
          <template v-else>
            <q-input
              dense
              outlined
              v-model="url"
              label="网页地址"
              placeholder="https://"
            >
              <template #prepend><q-icon name="link" size="20px" /></template>
            </q-input>
            <div class="guide">
              <q-icon name="touch_app" size="18px" />
              <div>
                <b>在新窗口中操作网页</b>
                <p>
                  等右下角出现「停止录制」再操作。跟随当前窗口跳转。新窗口不录制。
                </p>
              </div>
            </div>
          </template>
          <div class="guide">
            <q-icon name="schedule" size="18px" />
            请放慢操作节奏，等页面加载或输入框获得焦点后再输入，文字显示完整后再点击或按回车。
          </div>
          <div class="privacy">
            <q-icon
              name="privacy_tip"
              size="16px"
            />录制内容会写入流程，请勿输入敏感信息。
          </div>
        </template>
        <div v-if="busy" class="guide">
          <q-icon name="info_outline" size="18px" />
          {{
            preparing
              ? "正在准备本机自动化工具，请等到出现「正在录制」再操作。"
              : mode === "web"
              ? "在网页右下角或这里停止录制。"
              : platform === "darwin"
              ? "等文字显示完整再继续。无法识别输入框时，按 ⌃⌥T 打开文字面板。"
              : "请放慢操作节奏，等文字显示完整再继续。完成后回到此窗口停止录制。"
          }}
        </div>
        <div v-if="error" class="text-negative q-mb-sm">{{ error }}</div>
        <template v-if="events.length">
          <div v-if="!busy" class="row items-center q-my-sm">
            <b>{{ count }} 个已选动作</b><q-space />
            <q-btn
              v-if="!busy"
              flat
              dense
              icon="auto_awesome"
              color="primary"
              label="AI 清洗"
              :loading="thinking"
              @click="clean"
            >
              <q-tooltip
                >只发送动作类型、间隔和匿名目标编号。建议可逐条取消。</q-tooltip
              >
            </q-btn>
          </div>
          <q-checkbox
            v-if="!busy && lastLink"
            v-model="lastLink.readPage"
            label="读取并返回最后点击的浏览器页面信息"
          />
          <div class="review" ref="review">
            <div
              v-for="(e, i) in events"
              :key="i"
              class="row items-center no-wrap q-py-xs"
            >
              <span class="number">{{ i + 1 }}</span>
              <q-icon class="action-icon" :name="icons[e.kind]" size="17px" />
              <q-checkbox
                v-if="!busy"
                v-model="e.skip"
                :true-value="false"
                :false-value="true"
                :disable="busy || thinking"
                dense
                class="q-mr-sm"
              />
              <div
                class="col ellipsis"
                :class="{
                  'text-strike': e.skip,
                  'text-warning': e.missing && !e.value && !e.skip && !e.replayKeys,
                }"
              >
                {{ describe(e) }}<q-tooltip>{{ describe(e) }}</q-tooltip>
              </div>
              <q-checkbox
                v-if="
                  mode === 'desktop' &&
                  !busy &&
                  !e.target &&
                  i > 0 &&
                  e.time - events[i - 1].time >= 250
                "
                v-model="e.skipWait"
                label="跳过等待"
                :disable="thinking"
              />
              <q-input
                v-if="e.kind === 'manual' && !busy"
                v-model="passwords[e.slot]"
                type="password"
                autocomplete="new-password"
                dense
                outlined
                label="本机密码"
                placeholder="可稍后配置"
                style="width: 190px"
                :disable="thinking || e.skip"
              />
              <template v-if="['value', 'text'].includes(e.kind) && !busy">
                <q-input
                  v-model="e.value"
                  dense
                  outlined
                  :label="e.missing && !e.value ? '待补填' : '填入值'"
                  style="width: 145px"
                  :disable="thinking || (e.missing && !e.value && e.replayKeys)"
                />
                <q-checkbox
                  v-if="e.missing && !e.value && e.keys?.length"
                  v-model="e.replayKeys"
                  label="模拟按键"
                  :disable="thinking"
                >
                  <q-tooltip
                    >直接按已捕获的按键顺序模拟按下并松开（受当前输入法与中英文状态影响）</q-tooltip
                  >
                </q-checkbox>
                <q-checkbox
                  :model-value="!!e.parameter"
                  label="提为变量"
                  @update:model-value="e.parameter = $event ? 'inputText' : ''"
                  :disable="thinking || (e.missing && !e.value && e.replayKeys)"
                />
              </template>
              <q-btn
                v-if="!busy && mode === 'desktop'"
                dense
                flat
                round
                size="sm"
                icon="post_add"
                aria-label="在此后插入文字"
                :disable="thinking"
                @click="insertText(i)"
              >
                <q-tooltip>在此后插入文字</q-tooltip>
              </q-btn>
            </div>
          </div>
          <div class="text-caption q-mt-sm" v-if="!busy">
            <div v-if="unfilled" class="text-warning">
              有
              {{
                unfilled
              }}
              处可能受输入法影响未能读取输入框文字{{
                unfilledKeys
                  ? `（已捕获按键：${unfilledKeys}）`
                  : ""
              }}，请参考按键补填或取消勾选。可留空追加到流程，请勿填写密码。
            </div>
            <div
              v-if="events.some((e) => !e.skip && e.kind === 'manual')"
              class="text-primary"
            >
              追加时自动创建密码变量。密码仅在本机加密保存，不同步、不分享。留空可稍后在流程管理中设置。
            </div>
            取消勾选可去掉误操作。变量初值可在流程管理中修改。
          </div>
        </template>
      </main>
      <footer class="row items-center">
        <span v-if="status" role="status" class="text-primary">{{
          status
        }}</span>
        <q-space />
        <q-btn
          v-if="playback"
          flat
          :label="mode === 'web' ? '停止等待' : '停止回放'"
          icon="stop"
          color="negative"
          @click="stopReplay"
        />
        <q-btn
          v-if="busy"
          unelevated
          color="negative"
          label="停止录制"
          icon="stop"
          :loading="stopping"
          @click="stop"
        />
        <template v-else-if="!playback">
          <q-btn
            v-if="events.length"
            flat
            label="清空重录"
            :disable="thinking"
            @click="
              passwords = {};
              status = '';
              events = [];
              error = '';
            "
          />
          <q-btn
            v-if="events.length"
            outline
            color="primary"
            icon="play_arrow"
            label="回放"
            :disable="!count || thinking"
            @click="replay"
          >
            <q-tooltip>立即执行勾选的动作，不修改画布</q-tooltip>
          </q-btn>
          <q-btn
            v-if="events.length"
            unelevated
            color="primary"
            label="追加到当前流程"
            :disable="!count || thinking"
            @click="apply"
          />
          <q-btn
            v-else
            unelevated
            color="primary"
            icon="radio_button_checked"
            label="开始录制"
            @click="start"
          />
        </template>
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import EnvironmentStatus from "./EnvironmentStatus.vue";
import { computed, ref, shallowRef, onBeforeUnmount, nextTick } from "vue";
import { compile } from "js/composer/core/compile";
import { upgrade } from "js/composer/core/legacy";
import { runDiagnostics } from "js/composer/runDiagnostics";
import { id } from "js/composer/core/document";
import { savePasswords } from "js/composer/core/passwords";
import { appendAction, buildSteps, suggest } from "js/composer/recording/steps";
import { utoolsFull } from "js/utools";
import { startBrowser } from "js/composer/recording/browser";
import { lookup } from "js/composer/catalog";
import { generateUBrowserCode } from "js/composer/generateUBrowserCode";
const platform = window.processPlatform;
const elements = ref(true);
const preparing = ref(false);
const canReadText = ["darwin", "win32"].includes(platform);
const review = ref();
const playback = shallowRef(null),
  status = ref("");
const passwords = ref({});
const modes = [
  {
    id: "desktop",
    name: "桌面操作",
    icon: "desktop_mac",
    hint:
      canReadText
        ? "点击、输入、滚动、拖拽"
        : "切换窗口、点击、快捷键",
  },
  {
    id: "web",
    name: "uBrowser 网页",
    icon: "language",
    hint: "点击、填表、滚动",
  },
];
const icons = {
  element: "my_location",
  focus: "web_asset",
  mouse: "mouse",
  control: "touch_app",
  click: "touch_app",
  scroll: "swap_vert",
  wheel: "swap_vert",
  drag: "open_with",
  manual: "lock_outline",
  text: "text_fields",
  value: "edit",
  check: "check_box",
  key: "keyboard",
};
const clock = computed(() =>
  [Math.floor(seconds.value / 60), seconds.value % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":")
);
function insertText(i) {
  events.value.splice(i + 1, 0, {
    kind: "text",
    value: "",
    parameter: "inputText",
    time: events.value[i].time,
    skip: false,
    skipWait: true,
  });
  nextTick(() =>
    review.value?.children[i + 1]?.querySelector("input")?.focus()
  );
}
const props = defineProps({ flow: Object });
const emit = defineEmits(["append"]);
const visible = ref(false),
  busy = ref(false),
  stopping = ref(false),
  thinking = ref(false);
const mode = ref("desktop"),
  url = ref(""),
  seconds = ref(0),
  error = ref(""),
  events = ref([]);
const lastLink = computed(() => {
  const e = events.value.filter((x) => !x.skip).at(-1);
  return e?.target?.link &&
    ["com.microsoft.edgemac", "com.google.Chrome"].includes(e.target.id)
    ? e
    : null;
});
const count = computed(() => events.value.filter((e) => !e.skip).length);
const unfilled = computed(
  () =>
    events.value.filter(
      (e) => e.missing && !e.skip && !e.value && !e.replayKeys
    ).length
);
const unfilledKeys = computed(() =>
  events.value
    .filter(
      (e) =>
        e.missing && !e.skip && !e.value && !e.replayKeys && e.keys?.length
    )
    .map((e) => e.keys.join(" "))
    .join(" / ")
);
let cancel,
  timer,
  epoch = 0;
function describe(e) {
  if (e.missing && !e.value) {
    if (e.replayKeys && e.keys?.length)
      return `模拟按键：${e.keys.join(" ")} · 受当前输入法影响`;
    const hint = e.keys?.length
      ? `按下按键：${e.keys.join(" ")}`
      : e.typingCount
      ? `输入按键 ${e.typingCount} 次`
      : "输入";
    return hint + (busy.value ? " · 等待读取文字" : " · 未读到文字");
  }
  if (e.kind === "manual")
    return "密码变量" + (e.selector ? " " + e.selector : "");
  if (e.target) {
    const t = e.target;
    const action = {
      fillInput: "填写",
      clickRow: "点击列表行",
      pressButton: "点击按钮",
      clickElement: "点击元素",
    }[t.op];
    return (
      action +
      " · " +
      (t.windowTitle || t.app) +
      " / " +
      (t.op === "clickRow" ? "第 " + t.index + " 条匹配行" : t.name)
    );
  }
  if (e.kind === "text") return "输入文字";
  if (e.kind === "wheel")
    return `滚轮 (${e.x}, ${e.y}) · 水平 ${Math.round(e.dx)}，垂直 ${Math.round(
      e.dy
    )} ${platform === "win32" ? "滚轮单位" : "像素"}`;
  if (e.kind === "drag")
    return `拖拽 (${e.path[0].slice(0, 2).join(", ")}) → (${e.path
      .at(-1)
      .slice(0, 2)
      .join(", ")})`;
  if (e.kind === "scroll")
    return `${e.selector || "页面"}滚动到 (${e.x}, ${e.y})`;
  if (e.kind === "control") return "点击控件 " + e.selector;
  if (e.kind === "focus") return "切换到 " + e.app;
  if (e.kind === "mouse")
    return (
      { Click: "单击", RightClick: "右击", DoubleClick: "双击" }[e.button] +
      " (" +
      e.x +
      ", " +
      e.y +
      ")"
    );
  if (e.kind === "key") return [...e.mods, e.key].join(" + ");
  return (
    { value: "填表", check: "选中状态", click: "点击" }[e.kind] +
    " " +
    e.selector
  );
}
function start() {
  const token = ++epoch;
  busy.value = true;
  preparing.value = mode.value === "desktop" && platform === "darwin";
  let startTime = Date.now();
  function ready() {
    if (epoch !== token || !preparing.value) return;
    preparing.value = false;
    startTime = Date.now();
  }
  seconds.value = 0;
  error.value = "";
  function append(event) {
    if (epoch !== token || !busy.value) return;
    if (event.kind === "notice") {
      error.value = event.message;
      return;
    }
    ready();
    appendAction(events.value, {
      ...event,
      ...(event.target?.link ? { readPage: false } : {}),
      ...(event.kind === "manual" ? { slot: id() } : {}),
      skip: false,
      skipWait: false,
      parameter:
        !event.missing && ["value", "text"].includes(event.kind)
          ? "inputText"
          : "",
    });
    nextTick(() => {
      if (review.value) review.value.scrollTop = review.value.scrollHeight;
    });
  }
  function end(reason) {
    if (epoch !== token) return;
    epoch++;
    clearInterval(timer);
    busy.value = false;
    preparing.value = false;
    stopping.value = false;
    cancel = null;
    if (review.value) review.value.scrollTop = 0;
    error.value =
      reason ||
      (!events.value.length ? "未捕获动作，请检查宿主权限或窗口状态。" : "");
  }
  try {
    if (mode.value === "web")
      cancel = startBrowser(utoolsFull, url.value.trim(), append, end);
    else {
      if (!window.workflowRecorder)
        throw Error("桌面录制需要重新加载快捷命令插件的 preload");
      cancel = window.workflowRecorder.start(append, end, {
        onReady: ready,
        text: canReadText,
        elements: platform === "darwin" && elements.value,
      });
    }
    if (epoch !== token) return;
    timer = setInterval(() => {
      seconds.value = Math.floor((Date.now() - startTime) / 1000);

      if (stopping.value && Date.now() - stopTime > 5000)
        end("停止超时，已保留捕获的操作");
    }, 500);
  } catch (e) {
    end(e.message);
  }
}
let stopTime;
function stop() {
  stopping.value = true;
  stopTime = Date.now();
  cancel?.();
}
function dispose() {
  stopReplay();
  epoch++;
  clearInterval(timer);
  cancel?.();
}
window.addEventListener("pagehide", dispose);
onBeforeUnmount(() => {
  window.removeEventListener("pagehide", dispose);
  dispose();
});
async function clean() {
  thinking.value = true;
  error.value = "";
  try {
    events.value = await suggest(events.value, window.quickcommand.askAI);
  } catch (e) {
    error.value = e.message;
  } finally {
    thinking.value = false;
  }
}
function plan(allowMissing = false) {
  if (
    events.value.some(
      (e) =>
        !e.skip &&
        e.kind === "text" &&
        !e.value &&
        !(e.replayKeys && e.keys?.length) &&
        !(allowMissing && e.missing)
    )
  )
    throw Error("请填写输入文字、勾选模拟按键，或取消勾选空白的输入步骤");
  const result = buildSteps(
    events.value,
    mode.value === "web" ? url.value.trim() : "",
    props.flow,
    lookup,
    generateUBrowserCode
  );
  const fields = events.value.filter((e) => e.kind === "manual" && !e.skip);
  const changes = result.variables
    .filter((p) => p.type === "password")
    .map((p, i) => [p.id, passwords.value[fields[i].slot]])
    .filter(([, value]) => value);
  return { result, changes, missing: fields.length !== changes.length };
}
function stopReplay() {
  playback.value?.abort("已停止回放");
}
async function replay() {
  if (playback.value || !count.value || thinking.value) return;
  const coordinates = events.value.filter(
    (e) => !e.skip && ["mouse", "drag", "wheel"].includes(e.kind)
  );
  if (
    canReadText &&
    coordinates.length &&
    !window.confirm(
      "选中动作包含 " +
        coordinates.length +
        " 次按坐标操作，窗口移动可能导致误操作。已核对并继续回放？"
    )
  )
    return;
  error.value = status.value = "";
  let context;
  try {
    const { result, changes, missing } = plan();
    if (missing) throw Error("请先补充本机密码，或取消勾选该步骤");
    const flows = upgrade(
      [{ commands: result.commands, customVariables: result.variables }],
      lookup
    );
    const trace = runDiagnostics(flows);
    const code = compile(flows, trace);
    const bindings = changes.length
      ? window.qcFlowPasswords?.context(flows, new Map(changes))
      : {};
    if (!bindings) throw Error("请在 uTools 插件内回放密码输入");
    context = window.qcRunManager.startRun({
      name: "录制回放",
      program: "quickcomposer",
      trigger: "manual",
      autoFinishOnIdle: false,
    });
    playback.value = context;
    status.value = "正在回放…";
    trace.bind(context);
    context.trackDisposer(() => {
      playback.value = null;
      status.value = context.isAborted
        ? mode.value === "web"
          ? "已停止等待，已发出的网页操作可能继续执行"
          : "已停止回放"
        : context.status === "error"
        ? ""
        : "回放完成";
    });
    await window.evalCodeInSandbox(
      code,
      { ...bindings, [trace.name]: trace.probe },
      { runContext: context }
    );
    context.finish();
  } catch (e) {
    if (context?.isAborted) return;
    context?.finish({ status: "error", error: e });
    error.value = e.message || String(e);
  }
}
function apply() {
  try {
    const { result, changes } = plan(true);
    savePasswords(changes);
    status.value = "";
    passwords.value = {};
    emit("append", result);
    events.value = [];
    visible.value = false;
  } catch (e) {
    error.value = e.message;
  }
}
</script>
<style scoped>
.recorder {
  --line: color-mix(in srgb, currentColor 12%, transparent);
  --soft: color-mix(in srgb, var(--q-primary) 8%, transparent);
  width: 640px;
  max-width: 94vw;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  font-size: 13px;
}
header,
footer {
  padding: 17px 23px;
  gap: 12px;
}
header {
  border-bottom: 1px solid var(--line);
}
footer {
  border-top: 1px solid var(--line);
}
footer .q-btn {
  border-radius: 10px;
  padding: 6px 16px;
}
main {
  overflow: auto;
  padding: 20px 23px;
}
.symbol {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  background: var(--soft);
  color: var(--q-primary);
  font-size: 24px;
  border-radius: 13px;
}
strong {
  font-size: 17px;
}
.live .symbol,
.timer {
  color: var(--q-negative);
  background: color-mix(in srgb, var(--q-negative) 9%, transparent);
}
.timer {
  font-variant-numeric: tabular-nums;
  border-radius: 9px;
  padding: 6px 10px;
  font-weight: 600;
}
.caption,
p,
small,
.privacy {
  font-size: 12px;
  opacity: 0.72;
  line-height: 1.65;
}
.modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 20px;
}
.modes button,
.guide,
.privacy {
  display: flex;
  align-items: center;
  gap: 10px;
}
.modes button {
  text-align: left;
  padding: 15px 12px;
  border-radius: 13px;
  border: 1px solid var(--line);
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
}
.modes button span {
  flex: 1;
}
.modes small,
code {
  display: block;
  margin-top: 3px;
}
.modes b {
  font-size: 14px;
}
.modes button[aria-pressed="true"],
.modes button:hover {
  background: var(--soft);
  border-color: var(--q-primary);
}
.modes button[aria-pressed="true"] i,
.guide > i,
.action-icon {
  color: var(--q-primary);
}
.guide {
  align-items: flex-start;
  padding: 13px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  border-radius: 11px;
  margin: 14px 0;
}

p {
  margin: 3px 0 0;
}
code {
  user-select: all;
}
.privacy {
  gap: 6px;
  margin: 12px 0 0;
}
.review {
  max-height: 38vh;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.review > div {
  gap: 6px;
  padding: 7px 9px;
  min-height: 42px;
}
.review > div + div {
  border-top: 1px solid var(--line);
}
.number {
  opacity: 0.55;
  min-width: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.action-icon {
  margin-right: 4px;
}
</style>
