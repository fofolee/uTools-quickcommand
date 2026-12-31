<template>
  <div class="stack image-search-editor">
    <div class="line">
      <b>目标图片</b><q-space />
      <button class="jump" @click="getImgByCaptureScreen">
        <q-icon name="crop" /> 框选截图
      </button>
    </div>
    <div
      class="image-preview"
      tabindex="0"
      role="button"
      aria-label="选择目标图片"
      @click="triggerImageUpload"
      @paste="handlePaste"
      @keydown.enter.self.prevent="triggerImageUpload"
      @keydown.space.self.prevent="triggerImageUpload"
    >
      <template v-if="testing || trace?.isRunning.value"
        ><small>查找中，已隐藏模板预览…</small></template
      >
      <template v-else-if="argvs.imagePreview">
        <img :src="argvs.imagePreview" alt="目标图片预览" />
        <button class="remove" aria-label="移除图片" @click.stop="clearImage">
          <q-icon name="close" />
        </button>
      </template>
      <template v-else>
        <q-icon name="add_photo_alternate" size="32px" />
        <b>点击上传或粘贴图片</b>
        <small>建议截取清晰、独特且不变的区域</small>
      </template>
    </div>
    <div class="settings">
      <div class="line">
        <b>最低匹配度</b><q-space />
        <button class="jump" @click="updateArgvs('threshold', 1)">
          精确匹配
        </button>
        <strong>{{ percent }}%</strong>
      </div>
      <q-slider
        dense
        aria-label="最低匹配度"
        :model-value="percent"
        :min="60"
        :max="100"
        :step="1"
        @update:model-value="updateArgvs('threshold', $event / 100)"
      />
      <small>{{
        percent === 100
          ? "要求像素完全一致。颜色略有差异时可降低匹配度。"
          : "每个颜色通道最多允许相差 " +
            Math.floor((100 - percent) * 2.55 + 1e-8) +
            " 级，优先返回最相似的位置。"
      }}</small>
      <div class="line">
        <b>模板缩放</b><q-space />
        <input
          type="number"
          min="50"
          max="200"
          aria-label="模板缩放百分比"
          :value="Math.round((argvs.scale ?? 1) * 100)"
          @input="editScale"
          @change="setScale"
        />%
      </div>
      <div class="line">
        <b>查找范围</b><q-space />
        <div class="switcher">
          <button
            :class="{ on: !argvs.region }"
            @click="updateArgvs('region', null)"
          >
            主屏幕
          </button>
          <button
            :class="{ on: !!argvs.region }"
            @click="
              updateArgvs(
                'region',
                argvs.region || { x: 0, y: 0, width: 600, height: 400 }
              )
            "
          >
            指定区域
          </button>
        </div>
      </div>
      <div v-if="argvs.region" class="coords">
        <label
          v-for="(name, key) in {
            x: '起点 X',
            y: '起点 Y',
            width: '宽度',
            height: '高度',
          }"
          :key="key"
          >{{ name }}
          <input
            type="number"
            :aria-label="name"
            :min="key === 'width' || key === 'height' ? 1 : 0"
            :value="argvs.region[key]"
            @input="
              updateArgvs('region', {
                ...argvs.region,
                [key]: $event.target.valueAsNumber,
              })
            "
          />
        </label>
      </div>
    </div>
    <button
      class="jump"
      :disabled="testing || !argvs.imagePreview"
      @click="tryMatch"
    >
      <q-icon name="image_search" />试找（不操作鼠标）
    </button>
    <small v-if="feedback" role="status">{{ feedback }}</small>
    <TargetAction
      :model-value="argvs.mouseAction"
      @update:model-value="updateArgvs('mouseAction', $event)"
    />
    <small
      >找到时返回中心坐标、左上角坐标、宽高和匹配度，未找到时返回 null。</small
    >
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      hidden
      @change="handleFileUpload"
    />
  </div>
</template>
<script>
import { defineComponent } from "vue";
import TargetAction from "./TargetAction.vue";
export default defineComponent({
  name: "ImageSearchEditor",
  components: { TargetAction },
  inject: { trace: { default: null } },
  props: {
    modelValue: {
      type: Object,
      default: () => ({}),
    },
  },

  emits: ["update:modelValue"],

  data() {
    return {
      testing: false,
      feedback: "",
      defaultArgvs: {
        scale: 1,
        region: null,
        imagePreview: "",
        threshold: 1,
        mouseAction: "none",
      },
    };
  },

  computed: {
    percent() {
      return Math.round((this.argvs.threshold ?? 1) * 100);
    },
    argvs() {
      return (
        this.modelValue.argvs || window.lodashM.cloneDeep(this.defaultArgvs)
      );
    },
  },

  methods: {
    editScale(event) {
      const value = event.target.valueAsNumber;
      if (Number.isInteger(value) && value >= 50 && value <= 200)
        this.updateArgvs("scale", value / 100);
    },
    setScale(event) {
      const value = Math.min(
        200,
        Math.max(50, Math.round(event.target.valueAsNumber || 100))
      );
      event.target.value = value;
      this.updateArgvs("scale", value / 100);
    },
    options(args) {
      return {
        threshold: args.threshold ?? 1,
        mouseAction: args.mouseAction || "none",
        scale: args.scale ?? 1,
        region: args.region ?? null,
      };
    },
    async tryMatch() {
      this.testing = true;
      this.feedback = "";
      const args = this.argvs;
      try {
        // 等待预览从屏幕消失，避免匹配到编辑器里的模板本身。
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        );
        if (!window.quickcomposer?.simulate?.findImage)
          throw Error("请在 uTools 或已连接的 WebProxy 中试找");
        const result = await window.quickcomposer.simulate.findImage(
          args.imagePreview,
          { ...this.options(args), mouseAction: "none" }
        );
        this.feedback = result
          ? `已找到 · 中心坐标 (${result.centerX}, ${result.centerY}) · 尺寸 ${
              result.width
            } × ${result.height} · 匹配度 ${(result.confidence * 100).toFixed(
              1
            )}%`
          : "未找到。请检查目标是否可见、模板缩放和匹配度。";
      } catch (e) {
        this.feedback = e.message || String(e);
      } finally {
        this.testing = false;
      }
    },
    // 触发文件上传
    triggerImageUpload() {
      this.$refs.fileInput.click();
    },

    updateArgvs(key, value) {
      this.feedback = "";
      const argvs = { ...this.argvs, [key]: value };
      this.updateModelValue(argvs);
    },

    // 处理文件上传
    async handleFileUpload(event) {
      const file = event.target.files[0];
      event.target.value = "";
      if (file) {
        try {
          const reader = new FileReader();
          reader.onload = (e) => {
            this.updateArgvs("imagePreview", e.target.result);
          };
          reader.readAsDataURL(file);
        } catch (error) {
          quickcommand.showMessageBox("读取图片失败", "error");
        }
      }
    },

    // 处理粘贴事件
    async handlePaste(event) {
      const items = (event.clipboardData || event.originalEvent.clipboardData)
        .items;
      for (const item of items) {
        if (item.type.indexOf("image") === 0) {
          const blob = item.getAsFile();
          const reader = new FileReader();
          reader.onload = (e) => {
            this.updateArgvs("imagePreview", e.target.result);
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    },

    // 框选模板无需改写用户的剪贴板。
    async getImgByCaptureScreen() {
      const img = await quickcomposer.simulate.captureScreen("area");
      if (!img) return;
      this.updateArgvs("imagePreview", img);
    },

    // 清除图片
    clearImage() {
      this.updateArgvs("imagePreview", "");
    },

    // 更新值
    generateCode(argvs = this.argvs) {
      return (
        this.modelValue.value +
        "(" +
        JSON.stringify(argvs.imagePreview || "") +
        ", " +
        JSON.stringify(this.options(argvs)) +
        ")"
      );
    },

    updateModelValue(argvs) {
      this.$emit("update:modelValue", {
        ...this.modelValue,
        argvs,
        code: this.generateCode(argvs),
      });
    },
  },
  mounted() {
    this.updateModelValue(this.argvs);
  },
});
</script>

<style scoped>
.settings {
  display: grid;
  gap: 9px;
}
.settings strong {
  color: var(--blue);
  min-width: 38px;
  text-align: right;
}
.settings .line input {
  width: 80px;
  text-align: right;
  padding: 6px;
}
.coords {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}
.coords label:not(.q-field) {
  display: flex;
  align-items: center;
  white-space: nowrap;
  color: var(--sub);
}
.coords input {
  min-width: 0;
  text-align: right;
  padding: 7px;
}

.image-preview {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 6px;
  min-height: 148px;
  background: var(--base);
  border: 1px dashed var(--wire);
  border-radius: 12px;
  padding: 12px;
  cursor: pointer;
}
.image-preview:hover,
.image-preview:focus-visible {
  border-color: var(--blue);
  background: var(--soft);
}
.image-preview > .q-icon {
  color: var(--blue);
}
.image-preview img {
  max-width: 100%;
  max-height: 168px;
  object-fit: contain;
}
.image-preview .remove {
  position: absolute;
  right: 6px;
  top: 6px;
  color: var(--ink);
  background: var(--paper);
  border: 1px solid var(--edge);
  padding: 4px;
}
</style>
