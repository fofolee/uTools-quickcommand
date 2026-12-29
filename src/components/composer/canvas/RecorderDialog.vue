<template>
  <button type="button" class="canvas-action" :class="{ recording: busy }"
    :aria-pressed="busy" @click="visible = true">
    <q-icon name="radio_button_checked" />{{ busy ? "录制中" : "录制" }}
  </button>
  <q-dialog v-model="visible" :persistent="busy">
    <q-card style="width: 680px; max-width: 94vw">
      <q-card-section class="row items-center">
        <q-icon
          name="fiber_manual_record"
          :color="busy ? 'negative' : 'grey'"
          size="18px"
          class="q-mr-sm"
        />
        <b>{{ busy ? "正在录制 · " + seconds + " 秒" : "流程录制" }}</b>
        <q-space />
        <q-btn v-if="!busy" flat dense icon="close" v-close-popup />
        <q-btn
          v-else
          color="negative"
          dense
          label="停止录制"
          icon="stop"
          :loading="stopping"
          @click="stop"
        />
      </q-card-section>
      <q-card-section class="q-pt-none">
        <q-btn-toggle
          v-if="!busy && !events.length"
          v-model="mode"
          @update:model-value="error = ''"
          no-caps
          flat
          toggle-color="primary"
          :options="[
            { label: '桌面操作', value: 'desktop' },
            { label: 'uBrowser 网页', value: 'web' },
          ]"
        />
        <div v-if="mode === 'desktop'" class="text-caption q-my-sm">
          请先分离插件窗口。可记录应用切换、点击、方向键、回车、Tab、Esc
          和常用快捷键。不记录普通字符或剪贴板内容。请勿操作敏感信息。
          <div class="platform-note">
            <template v-if="platform === 'linux'">
              <b>Linux · X11 桌面</b>
              <p>
                需要 Python 3 和 libX11。Wayland 下请改用 uBrowser
                网页录制，或注销后选择 X11 会话。
              </p>
              <span>Debian / Ubuntu 安装命令</span>
              <code>sudo apt install python3 libx11-6</code>
            </template>
            <template v-else-if="platform === 'darwin'"
              >macOS 使用系统脚本。请为 uTools
              开启「输入监控」，定位控件还需「辅助功能」权限。</template
            >
            <template v-else-if="platform === 'win32'"
              >Windows 首次使用会通过本机 .NET Framework
              编译并缓存录制器，之后可直接启动。</template
            >
          </div>
        </div>
        <template v-else>
          <q-input
            dense
            outlined
            v-model="url"
            label="网页地址"
            placeholder="https://"
            :readonly="busy || !!events.length"
          />
          <div class="text-caption q-my-sm">
            在新窗口中点击、填表或滚动页面，仅录制同源操作。表单值会写入流程，请勿输入敏感信息。密码框不录制。
          </div>
        </template>
        <div v-if="error" class="text-negative q-mb-sm">{{ error }}</div>
        <div v-if="busy" class="text-primary">
          已捕获 {{ events.length }} 个动作。{{
            mode === "web"
              ? "可点击网页右下角的停止录制。"
              : "请回到此窗口停止。"
          }}最长 5 分钟。
        </div>
        <template v-if="events.length">
          <div class="row items-center q-my-sm">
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
          <div class="review">
            <div
              v-for="(e, i) in events"
              :key="i"
              class="row items-center no-wrap q-py-xs"
            >
              <q-checkbox
                v-model="e.skip"
                :true-value="false"
                :false-value="true"
                :disable="busy || thinking"
                dense
                class="q-mr-sm"
              />
              <div class="col ellipsis" :class="{ 'text-strike': e.skip }">
                {{ i + 1 }} · {{ describe(e)
                }}<q-tooltip>{{ describe(e) }}</q-tooltip>
              </div>
              <q-checkbox
                v-if="
                  mode === 'desktop' &&
                  !busy &&
                  i > 0 &&
                  e.time - events[i - 1].time >= 250
                "
                v-model="e.skipWait"
                label="跳过等待"
                :disable="thinking"
              />
              <template v-if="e.kind === 'value' && !busy">
                <q-input
                  v-model="e.value"
                  dense
                  outlined
                  label="填入值"
                  style="width: 144px"
                  :disable="thinking"
                />
                <q-checkbox
                  :model-value="!!e.parameter"
                  label="提为变量"
                  @update:model-value="e.parameter = $event ? 'inputText' : ''"
                  :disable="thinking"
                />
              </template>
            </div>
          </div>
          <div class="text-caption q-mt-sm" v-if="!busy">
            取消勾选可去掉误操作。变量初值可在流程管理中修改，生成后点击「代码」获取脚本。
          </div>
        </template>
      </q-card-section>
      <q-card-actions align="right" v-if="!busy">
        <q-btn
          v-if="events.length"
          flat
          label="清空重录"
          :disable="thinking"
          @click="
            events = [];
            error = '';
          "
        />
        <q-btn
          v-if="events.length"
          color="primary"
          label="追加到当前流程"
          :disable="!count || thinking"
          @click="apply"
        />
        <q-btn
          v-else
          color="primary"
          icon="fiber_manual_record"
          label="开始录制"
          @click="start"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, ref, onBeforeUnmount } from "vue";
import { appendAction, buildSteps, suggest } from "js/composer/recording/steps";
import { utoolsFull } from "js/utools";
import { startBrowser } from "js/composer/recording/browser";
import { lookup } from "js/composer/catalog";
import { generateUBrowserCode } from "js/composer/generateUBrowserCode";
const platform = window.processPlatform;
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
const count = computed(() => events.value.filter((e) => !e.skip).length);
let cancel,
  timer,
  epoch = 0;
function describe(e) {
  if (e.kind === "scroll") return `页面滚动到 (${e.x}, ${e.y})`;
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
  seconds.value = 0;
  error.value = "";
  function append(event) {
    if (epoch !== token || !busy.value || events.value.length >= 500) return;
    appendAction(events.value, {
      ...event,
      skip: false,
      skipWait: false,
      parameter: event.kind === "value" ? "inputText" : "",
    });
    if (events.value.length >= 500) stop();
  }
  function end(reason) {
    if (epoch !== token) return;
    epoch++;
    clearInterval(timer);
    busy.value = false;
    stopping.value = false;
    cancel = null;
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
      cancel = window.workflowRecorder.start(append, end);
    }
    const startTime = Date.now();
    timer = setInterval(() => {
      seconds.value = Math.floor((Date.now() - startTime) / 1000);
      if (seconds.value >= 300 && !stopping.value) stop();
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
function apply() {
  try {
    const result = buildSteps(
      events.value,
      mode.value === "web" ? url.value.trim() : "",
      props.flow,
      lookup,
      generateUBrowserCode
    );
    emit("append", result);
    events.value = [];
    visible.value = false;
  } catch (e) {
    error.value = e.message;
  }
}
</script>
<style scoped>
.platform-note {
  margin-top: 12px;
  padding: 12px 16px;
  background: color-mix(in srgb, var(--q-primary) 7%, transparent);
  border-radius: 12px;
  line-height: 1.75;
}
.platform-note b {
  font-size: 14px;
  color: var(--q-primary);
}
.platform-note p {
  margin: 4px 0 10px;
}
.platform-note code {
  display: block;
  padding: 7px 10px;
  margin-top: 4px;
  border-radius: 7px;
  background: var(--utools-bg-color, #ffffff80);
  user-select: all;
}
.review {
  max-height: 36vh;
  overflow: auto;
}
.review > div {
  border-bottom: 1px solid #8898b133;
  min-height: 38px;
}
</style>
