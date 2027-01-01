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
                <b>由于系统限制，无法确保所有操作录制完整</b>
                <p v-if="platform === 'darwin'">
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
                  等右下角出现「停止录制」再操作。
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
              ? "等文字显示完整再继续。"
              : "请放慢操作节奏，等文字显示完整再继续。完成后回到此窗口停止录制。"
          }}
        </div>
        <div v-if="error" class="text-negative q-mb-sm">{{ error }}</div>
        <template v-if="events.length">
          <div v-if="!busy" class="review-toolbar row items-center no-wrap">
            <b class="review-count">{{ count }} 个已选动作</b>
            <span v-if="unfilled" class="review-pill warn">
              <q-icon name="edit_note" size="14px" />待补填 {{ unfilled }}
            </span>
            <span v-if="unreviewed" class="review-pill warn">
              <q-icon name="ads_click" size="14px" />待复核 {{ unreviewed }}
            </span>
            <q-space />
            <span class="caption">取消勾选可去掉误操作</span>
          </div>
          <q-checkbox
            v-if="!busy && lastLink"
            v-model="lastLink.readPage"
            class="q-mb-xs"
            label="读取并返回最后点击的浏览器页面信息"
          />
          <div class="review" ref="review">
            <div
              v-for="(e, i) in events"
              :key="i"
              class="action-row"
              :class="{
                skipped: e.skip,
                attention: needsAttention(e),
              }"
            >
              <div class="action-main row items-center no-wrap">
                <span class="number">{{ i + 1 }}</span>
                <q-checkbox
                  v-if="!busy"
                  v-model="e.skip"
                  :true-value="false"
                  :false-value="true"
                  :disable="busy"
                  dense
                />
                <span class="action-badge"
                  ><q-icon
                    :name="
                      e.imageTarget
                        ? 'image_search'
                        : e.winTarget
                        ? 'my_location'
                        : icons[e.kind]
                    "
                    size="16px"
                /></span>
                <div
                  class="col action-title ellipsis"
                  :class="{
                    'text-strike': e.skip,
                    'text-warning': needsAttention(e),
                  }"
                >
                  {{ describe(e) }}<q-tooltip>{{ describe(e) }}</q-tooltip>
                </div>
                <q-checkbox
                  v-if="
                    mode === 'desktop' &&
                    !busy &&
                    !e.target &&
                    !e.imageTarget &&
                    i > 0 &&
                    e.time - events[i - 1].time >= 250
                  "
                  v-model="e.skipWait"
                  dense
                  class="compact-check"
                  label="跳过等待"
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
                  style="width: 210px"
                  :disable="e.skip"
                />
                <template v-if="['value', 'text'].includes(e.kind) && !busy">
                  <q-input
                    v-model="e.value"
                    dense
                    outlined
                    :label="e.missing && !e.value ? '待补填' : '填入值'"
                    style="width: 175px"
                    :disable="e.missing && !e.value && e.replayKeys"
                  />
                  <q-checkbox
                    v-if="e.missing && !e.value && e.keys?.length"
                    v-model="e.replayKeys"
                    dense
                    class="compact-check"
                    label="模拟按键"
                  >
                    <q-tooltip
                      >直接按已捕获的按键顺序模拟按下并松开（受当前输入法与中英文状态影响）</q-tooltip
                    >
                  </q-checkbox>
                  <q-checkbox
                    :model-value="!!e.parameter"
                    dense
                    class="compact-check"
                    label="提为变量"
                    @update:model-value="e.parameter = $event ? 'inputText' : ''"
                    :disable="e.missing && !e.value && e.replayKeys"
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
                  @click="insertText(i)"
                >
                  <q-tooltip>在此后插入文字</q-tooltip>
                </q-btn>
              </div>
              <div
                v-if="
                  e.kind === 'mouse' &&
                  !e.target &&
                  !e.imageTarget &&
                  !e.winTarget &&
                  (e.preview || (!busy && canReadText))
                "
                class="action-detail row items-center no-wrap"
              >
                <span v-if="e.preview" class="click-preview-wrap">
                  <img
                    :src="e.preview"
                    alt="点击区域预览"
                    class="click-preview"
                  />
                  <q-tooltip max-width="280px">
                    <img
                      :src="e.preview"
                      alt="点击区域放大预览"
                      class="click-preview-large"
                    />
                  </q-tooltip>
                </span>
                <div class="detail-text col">
                  <template v-if="e.reviewed">
                    <span class="detail-label"
                      >已确认保留坐标 ({{ e.x }}, {{ e.y }})</span
                    >
                  </template>
                  <template v-else>
                    <span class="detail-label warn"
                      >未能识别控件，可核对左侧截图后选择处理方式</span
                    >
                  </template>
                </div>
                <div
                  v-if="!busy && canReadText"
                  class="detail-actions row items-center"
                >
                  <q-btn
                    v-if="!e.reviewed"
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="check"
                    label="保留坐标"
                    @click="e.reviewed = true"
                  />
                  <q-btn
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="my_location"
                    label="重选元素"
                    :loading="picking === e"
                    @click="pickClickElement(e)"
                  />
                  <q-btn
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="image_search"
                    label="改用屏幕找图"
                    @click="useFindImage(e)"
                  />
                </div>
              </div>
              <div
                v-else-if="e.kind === 'mouse' && e.imageTarget && !busy"
                class="action-detail row items-center no-wrap"
              >
                <span v-if="e.imageTarget.image" class="click-preview-wrap">
                  <img
                    :src="e.imageTarget.image"
                    alt="找图模板预览"
                    class="click-preview"
                  />
                  <q-tooltip max-width="280px">
                    <img
                      :src="e.imageTarget.image"
                      alt="找图模板放大预览"
                      class="click-preview-large"
                    />
                  </q-tooltip>
                </span>
                <div class="detail-text col">
                  <span
                    class="detail-label"
                    :class="{
                      warn:
                        !e.imageTarget.image ||
                        e.imageTarget.testState === 'miss',
                      ok: e.imageTarget.testState === 'hit',
                      err: e.imageTarget.testState === 'error',
                    }"
                  >
                    {{
                      e.imageTarget.testMessage
                        ? e.imageTarget.testMessage
                        : e.imageTarget.image
                        ? `已使用点击区域作为找图模板（匹配度 ${Math.round(
                            imageThreshold * 100
                          )}%）`
                        : "当前无可用截图，请点击「重框选图」选取模板"
                    }}
                  </span>
                </div>
                <div class="detail-actions row items-center">
                  <q-btn
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="undo"
                    label="改回坐标"
                    @click="clearImageTarget(e)"
                  />
                  <q-btn
                    v-if="e.imageTarget.image"
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="play_circle_outline"
                    :label="testing === e ? '等待开始…' : '测试找图'"
                    :loading="testing === e && !waitingAction"
                    @click="testFindImage(e)"
                  />
                  <q-btn
                    dense
                    flat
                    no-caps
                    size="sm"
                    class="action-chip"
                    color="grey-8"
                    icon="crop"
                    :label="capturing === e ? '等待开始…' : '重框选图'"
                    :loading="capturing === e && !waitingAction"
                    @click="recaptureImage(e)"
                  />
                </div>
              </div>
            </div>
          </div>
          <div
            v-if="!busy && hasImageTarget"
            class="threshold-bar row items-center no-wrap"
          >
            <q-icon name="tune" size="16px" class="opacity-60" />
            <span class="threshold-label">屏幕找图匹配度</span>
            <q-slider
              v-model="imageThreshold"
              :min="0.5"
              :max="1"
              :step="0.01"
              dense
              color="primary"
              class="col q-mx-md"
            />
            <span class="threshold-value"
              >{{ Math.round(imageThreshold * 100) }}%</span
            >
          </div>
          <div class="review-hints text-caption q-mt-sm" v-if="!busy">
            <div v-if="unfilled" class="hint-line text-warning">
              <q-icon name="warning_amber" size="15px" />
              <span>
                有
                {{ unfilled }}
                处可能受输入法影响未能读取输入框文字{{
                  unfilledKeys ? `（已捕获按键：${unfilledKeys}）` : ""
                }}，请参考按键补填、勾选模拟按键或取消勾选。请勿填写密码。
              </span>
            </div>
            <div
              v-if="events.some((e) => !e.skip && e.kind === 'manual')"
              class="hint-line text-primary"
            >
              <q-icon name="lock_outline" size="15px" />
              <span>
                追加时自动创建密码变量。密码仅在本机加密保存，不同步、不分享。留空可稍后在流程管理中设置。
              </span>
            </div>
            <div class="hint-line muted">
              变量初值可在流程管理中修改。
            </div>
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
            :disable="!count"
            @click="replay"
          >
            <q-tooltip>立即执行勾选的动作，不修改画布</q-tooltip>
          </q-btn>
          <q-btn
            v-if="events.length"
            unelevated
            color="primary"
            label="追加到当前流程"
            :disable="!count"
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
import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from "vue";
import { compile } from "js/composer/core/compile";
import { upgrade } from "js/composer/core/legacy";
import { runDiagnostics } from "js/composer/runDiagnostics";
import { id } from "js/composer/core/document";
import { savePasswords } from "js/composer/core/passwords";
import { appendAction, buildSteps } from "js/composer/recording/steps";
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
  picking = shallowRef(null),
  capturing = shallowRef(null),
  testing = shallowRef(null),
  waitingAction = ref(false),
  imageThreshold = ref(0.9);
watch(imageThreshold, () => {
  for (const e of events.value) {
    if (e.imageTarget?.testState) {
      e.imageTarget.testState = "";
      e.imageTarget.testMessage = "";
    }
  }
});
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
const hasImageTarget = computed(() =>
  events.value.some((e) => !e.skip && e.kind === "mouse" && e.imageTarget)
);
const unreviewed = computed(
  () =>
    events.value.filter(
      (e) =>
        e.kind === "mouse" &&
        !e.skip &&
        !e.target &&
        !e.winTarget &&
        !e.imageTarget &&
        !e.reviewed
    ).length
);
function needsAttention(e) {
  if (e.skip) return false;
  if (e.missing && !e.value && !e.replayKeys) return true;
  if (
    e.kind === "mouse" &&
    !e.target &&
    !e.winTarget &&
    !e.imageTarget &&
    !e.reviewed
  )
    return true;
  return false;
}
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
  if (e.imageTarget) {
    const action = { Click: "单击", RightClick: "右击", DoubleClick: "双击" }[
      e.button
    ];
    return `屏幕找图并${action}`;
  }
  if (e.winTarget) {
    const label = e.winTarget.name || e.winTarget.value;
    return `点击元素 · ${e.app ? e.app + " / " : ""}${label}`;
  }
  if (e.kind === "mouse") {
    const action = { Click: "单击", RightClick: "右击", DoubleClick: "双击" }[
      e.button
    ];
    if (e.reviewed) return `${action} (${e.x}, ${e.y}) · 保留坐标`;
    return `仅捕获到点击 · ${action} (${e.x}, ${e.y}) · 请复核`;
  }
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
  window.quickcommand?.closeWaitButton?.();
  waitingAction.value = false;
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
async function pickClickElement(e) {
  if (picking.value || capturing.value) return;
  error.value = "";
  picking.value = e;
  try {
    if (platform === "darwin") {
      const picked = await window.quickcomposer?.macos?.tools?.pickElement?.(
        "clickElement"
      );
      if (!picked || !picked.name) return;
      e.kind = "element";
      e.target = { ...picked, op: "clickElement" };
      e.imageTarget = null;
      e.preview = "";
      e.reviewed = true;
    } else if (platform === "win32") {
      const info = await window.quickcomposer?.windows?.automation?.inspect?.();
      const el = info?.element;
      if (!el) return;
      const by = el.automationId ? "id" : el.xpath ? "xpath" : "name";
      const value = el.automationId || el.xpath || el.name;
      if (!value) return;
      e.winTarget = {
        window: info.handle
          ? String(info.handle)
          : info.title || info.processName || "",
        by,
        value,
        name: el.name || value,
      };
      e.imageTarget = null;
      e.preview = "";
      e.reviewed = true;
    }
  } catch (err) {
    error.value = err.message || String(err);
  } finally {
    picking.value = null;
  }
}
function useFindImage(e) {
  const mouseAction =
    { Click: "click", RightClick: "rightClick", DoubleClick: "doubleClick" }[
      e.button
    ] || "click";
  e.imageTarget = {
    image: e.preview || "",
    threshold: imageThreshold.value,
    mouseAction,
    scale: 1,
    region: null,
  };
  e.reviewed = true;
}
async function waitByButton(text) {
  if (typeof window.quickcommand?.showSystemWaitButton !== "function")
    return true;
  waitingAction.value = true;
  try {
    return (
      (await window.quickcommand.showSystemWaitButton({
        text,
        position: "bottom-right",
        showCancel: true,
      })) === true
    );
  } finally {
    waitingAction.value = false;
  }
}
async function testFindImage(e) {
  if (testing.value || capturing.value || picking.value || !e.imageTarget?.image)
    return;
  error.value = "";
  testing.value = e;
  e.imageTarget.testState = "";
  e.imageTarget.testMessage = "请切换到目标界面后，点击右下角「开始找图」";
  try {
    const confirmed = await waitByButton("开始找图");
    if (!confirmed) {
      e.imageTarget.testMessage = "";
      return;
    }
    e.imageTarget.testMessage = "正在匹配…";
    const result = await window.quickcomposer?.simulate?.findImage?.(
      e.imageTarget.image,
      {
        threshold: imageThreshold.value,
        mouseAction: "none",
        scale: 1,
        region: null,
      }
    );
    if (result) {
      e.imageTarget.testState = "hit";
      e.imageTarget.testMessage = `已找到 · (${result.centerX}, ${result.centerY}) · 匹配度 ${(result.confidence * 100).toFixed(1)}%`;
    } else {
      e.imageTarget.testState = "miss";
      e.imageTarget.testMessage = "未找到，可调低匹配度或重框选图";
    }
    window.quickcommand?.showSystemMessageBox?.(
      e.imageTarget.testMessage,
      "测试找图"
    );
  } catch (err) {
    e.imageTarget.testState = "error";
    e.imageTarget.testMessage = err.message || String(err);
    window.quickcommand?.showSystemMessageBox?.(
      e.imageTarget.testMessage,
      "测试找图"
    );
  } finally {
    waitingAction.value = false;
    testing.value = null;
  }
}
async function recaptureImage(e) {
  if (capturing.value || picking.value || testing.value) return;
  error.value = "";
  capturing.value = e;
  e.imageTarget.testState = "";
  e.imageTarget.testMessage = "请切换到目标界面后，点击右下角「开始框选」";
  try {
    const confirmed = await waitByButton("开始框选");
    if (!confirmed) {
      e.imageTarget.testMessage = "";
      return;
    }
    const capture = window.quickcomposer?.simulate?.captureScreen?.("area");
    if (!capture) return;
    const img = await Promise.race([
      capture,
      new Promise((resolve) => setTimeout(() => resolve(null), 60000)),
    ]);
    if (!img) {
      e.imageTarget.testMessage = "";
      return;
    }
    e.imageTarget = {
      ...e.imageTarget,
      image: img,
      testState: "",
      testMessage: "",
    };
  } catch (err) {
    error.value = err.message || String(err);
    e.imageTarget.testMessage = "";
  } finally {
    waitingAction.value = false;
    capturing.value = null;
  }
}
function clearImageTarget(e) {
  e.imageTarget = null;
  e.reviewed = false;
}
function plan(allowMissing = false) {
  if (
    !allowMissing &&
    events.value.some(
      (e) =>
        !e.skip &&
        e.kind === "mouse" &&
        e.imageTarget &&
        !e.imageTarget.image
    )
  )
    throw Error("请先框选屏幕找图模板，或改回坐标 / 取消勾选");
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
  const normalized = events.value.map((e) =>
    e.kind === "mouse" && e.imageTarget
      ? {
          ...e,
          imageTarget: { ...e.imageTarget, threshold: imageThreshold.value },
        }
      : e
  );
  const result = buildSteps(
    normalized,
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
  if (playback.value || !count.value) return;
  const coordinates = events.value.filter(
    (e) =>
      !e.skip &&
      (["drag", "wheel"].includes(e.kind) ||
        (e.kind === "mouse" && !e.winTarget && !e.imageTarget))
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
  --line: color-mix(in srgb, currentColor 7%, transparent);
  --line-strong: color-mix(in srgb, currentColor 12%, transparent);
  --surface: color-mix(in srgb, currentColor 2.5%, transparent);
  --surface-hover: color-mix(in srgb, currentColor 4.5%, transparent);
  --soft: color-mix(in srgb, var(--q-primary) 10%, transparent);
  --soft-hover: color-mix(in srgb, var(--q-primary) 16%, transparent);
  --warn-fg: #c27803;
  --warn-bg: color-mix(in srgb, #d97706 8%, transparent);
  --warn-dot: #f59e0b;
  width: 860px;
  max-width: 96vw;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border-radius: 20px;
  font-size: 13px;
  box-shadow: 0 24px 64px -12px rgba(0, 0, 0, 0.2),
    0 0 0 1px color-mix(in srgb, currentColor 8%, transparent);
  overflow: hidden;
}
:global(.body--dark) .recorder {
  --warn-fg: #fbbf24;
  --warn-bg: color-mix(in srgb, #f59e0b 11%, transparent);
}
header {
  padding: 20px 28px 16px;
  gap: 14px;
  border-bottom: 1px solid var(--line);
}
footer {
  padding: 14px 28px 18px;
  gap: 10px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}
footer .q-btn {
  border-radius: 10px;
  padding: 6px 18px;
  font-weight: 500;
}
main {
  overflow: auto;
  padding: 20px 28px 24px;
}
.symbol {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  background: var(--soft);
  color: var(--q-primary);
  font-size: 21px;
  border-radius: 12px;
}
strong {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.01em;
}
.live .symbol,
.timer {
  color: var(--q-negative);
  background: color-mix(in srgb, var(--q-negative) 10%, transparent);
}
.timer {
  font-variant-numeric: tabular-nums;
  border-radius: 999px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 600;
}
.caption,
p,
small,
.privacy {
  font-size: 12px;
  opacity: 0.62;
  line-height: 1.6;
}
.modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 18px;
}
.modes button,
.guide,
.privacy {
  display: flex;
  align-items: center;
  gap: 12px;
}
.modes button {
  text-align: left;
  padding: 16px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: inherit;
  cursor: pointer;
  font: inherit;
  transition: all 0.18s ease;
}
.modes button span {
  flex: 1;
}
.modes small,
code {
  display: block;
  margin-top: 2px;
}
.modes b {
  font-size: 14px;
  font-weight: 600;
}
.modes button:hover {
  background: var(--surface-hover);
  border-color: var(--line-strong);
}
.modes button[aria-pressed="true"] {
  background: var(--soft);
  border-color: color-mix(in srgb, var(--q-primary) 42%, transparent);
  box-shadow: 0 1px 0 0 color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.modes button[aria-pressed="true"] i,
.guide > i {
  color: var(--q-primary);
}
.review-toolbar {
  gap: 8px;
  margin-bottom: 12px;
  padding: 0 4px;
}
.review-count {
  font-size: 13px;
  font-weight: 600;
  opacity: 0.85;
}
.review-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 9px;
  border-radius: 999px;
}
.review-pill.warn {
  color: var(--warn-fg);
  background: var(--warn-bg);
}
.guide {
  align-items: flex-start;
  padding: 13px 16px;
  background: var(--surface);
  border-radius: 12px;
  margin: 12px 0;
}
p {
  margin: 2px 0 0;
}
code {
  user-select: all;
}
.privacy {
  gap: 6px;
  margin: 12px 0 0;
}
.review {
  max-height: 52vh;
  overflow: auto;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.action-row {
  padding: 11px 16px;
  transition: background 0.14s ease;
}
.action-row + .action-row {
  border-top: 1px solid var(--line);
}
.action-row:hover {
  background: var(--surface-hover);
}
.action-row.attention {
  background: var(--warn-bg);
}
.action-row.attention .action-title {
  color: var(--warn-fg);
}
.action-row.attention .action-badge {
  background: color-mix(in srgb, #f59e0b 16%, transparent);
  color: var(--warn-fg);
}
.action-row.skipped {
  opacity: 0.45;
}
.action-main {
  gap: 10px;
  min-height: 36px;
}
.action-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: color-mix(in srgb, currentColor 6%, transparent);
  color: color-mix(in srgb, currentColor 72%, transparent);
  flex-shrink: 0;
}
.action-title {
  font-weight: 500;
  font-size: 13px;
  min-width: 0;
}
.compact-check {
  flex-shrink: 0;
  font-size: 12px;
  opacity: 0.85;
}
.action-detail {
  margin: 10px 0 2px 62px;
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, currentColor 3.5%, transparent);
  gap: 12px;
}
.click-preview-wrap {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  border-radius: 7px;
  overflow: hidden;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12),
    0 0 0 1px color-mix(in srgb, currentColor 10%, transparent);
  cursor: zoom-in;
}
.click-preview {
  display: block;
  width: 84px;
  height: 54px;
  object-fit: cover;
}
.click-preview-large {
  display: block;
  width: 240px;
  height: 156px;
  object-fit: contain;
  border-radius: 6px;
}
.detail-text {
  min-width: 0;
}
.detail-label {
  font-size: 12px;
  opacity: 0.72;
}
.detail-label.warn {
  color: var(--warn-fg);
  opacity: 1;
}
.detail-label.ok {
  color: var(--q-positive);
  opacity: 1;
}
.detail-label.err {
  color: var(--q-negative);
  opacity: 1;
}
.detail-actions {
  gap: 6px;
  flex-shrink: 0;
}
.action-chip {
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  min-height: 28px;
  background: color-mix(in srgb, currentColor 5%, transparent);
}
.action-chip.q-btn--outline::before {
  border-color: transparent;
}
.action-chip.q-btn--outline {
  color: var(--q-primary) !important;
  background: var(--soft);
}
.action-chip.q-btn--outline:hover {
  background: var(--soft-hover);
}
.action-chip.q-btn--unelevated {
  box-shadow: none;
}
.threshold-bar {
  margin-top: 10px;
  padding: 8px 14px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--line);
  gap: 8px;
}
.threshold-label {
  font-size: 12px;
  font-weight: 500;
  opacity: 0.78;
  flex-shrink: 0;
}
.threshold-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  min-width: 38px;
  text-align: right;
  color: var(--q-primary);
}
.number {
  opacity: 0.4;
  min-width: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 500;
  flex-shrink: 0;
}
.review-hints {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 4px 0;
}
.hint-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  line-height: 1.5;
  font-size: 12px;
}
.hint-line.text-warning {
  color: var(--warn-fg) !important;
}
.hint-line.muted {
  opacity: 0.55;
}
</style>
