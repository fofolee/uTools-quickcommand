<template>
  <div class="ubrowser-run">
    <q-toggle dense v-model="fields.show" label="运行时显示窗口" />
    <details>
      <summary>
        <q-icon name="web_asset" />窗口设置
        <small>{{ fields.width }} × {{ fields.height }}</small
        ><q-icon name="expand_more" />
      </summary>
      <div class="dimensions">
        <NumberInput
          v-for="(label, key) in sizes"
          :key="key"
          v-model="fields[key]"
          :label="label"
          :min="['x', 'y'].includes(key) ? -100000 : 0"
        />
      </div>
      <div class="behaviors">
        <q-checkbox
          v-for="(label, key) in switches"
          :key="key"
          dense
          v-model="fields[key]"
          :label="label"
        />
      </div>
      <div class="opacity">
        透明度
        <q-slider
          v-model="fields.opacity"
          :min="0"
          :max="1"
          :step="0.1"
          dense
          aria-label="透明度"
        />
        {{ Math.round(fields.opacity * 100) }}%
      </div>
    </details>
  </div>
</template>
<script>
import NumberInput from "components/composer/common/NumberInput.vue";

const defaultValues = {
  show: true,
  center: false,
  alwaysOnTop: false,
  fullscreen: false,
  fullscreenable: true,
  width: 800,
  height: 600,
  x: undefined,
  y: undefined,
  minWidth: 0,
  minHeight: 0,
  maxWidth: undefined,
  maxHeight: undefined,
  resizable: true,
  movable: true,
  minimizable: true,
  maximizable: true,
  enableLargerThanScreen: false,
  opacity: 1,
};

export default {
  name: "UBrowserRun",
  components: {
    NumberInput,
  },
  props: {
    modelValue: {
      type: Object,
      required: true,
    },
  },
  emits: ["update:model-value"],
  data() {
    return {
      sizes: {
        width: "窗口宽度",
        height: "窗口高度",
        x: "X 坐标",
        y: "Y 坐标",
        minWidth: "最小宽度",
        minHeight: "最小高度",
        maxWidth: "最大宽度",
        maxHeight: "最大高度",
      },
      switches: {
        center: "居中显示",
        alwaysOnTop: "总在最前",
        fullscreen: "全屏显示",
        fullscreenable: "允许全屏",
        resizable: "可调整大小",
        movable: "可移动",
        minimizable: "可最小化",
        maximizable: "可最大化",
        enableLargerThanScreen: "允许超出屏幕",
      },
    };
  },
  computed: {
    fields() {
      return Object.keys(defaultValues).reduce((acc, field) => {
        Object.defineProperty(acc, field, {
          get: () => this.modelValue[field] ?? defaultValues[field],
          set: (value) => this.updateField(field, value),
        });
        return acc;
      }, {});
    },
  },
  methods: {
    updateField(field, value) {
      this.$emit("update:model-value", {
        ...this.modelValue,
        [field]: value,
      });
    },
  },
};
</script>

<style scoped>
.ubrowser-run {
  border-top: 1px solid var(--edge);
  padding-top: 14px;
  font-size: 13px;
}
details {
  margin-top: 6px;
}
.dimensions,
.behaviors,
.opacity {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 10px 0 18px;
  align-items: center;
}
.opacity {
  grid-template-columns: auto 1fr 42px;
}
</style>
