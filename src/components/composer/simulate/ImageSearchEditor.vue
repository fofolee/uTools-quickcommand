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
      <template v-if="argvs.imagePreview">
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
    <small>在主屏幕上逐像素匹配，图片大小和颜色需与屏幕一致。</small>
    <TargetAction
      :model-value="argvs.mouseAction"
      @update:model-value="updateArgvs('mouseAction', $event)"
    />
    <small>找到时返回左上角坐标和宽高，未找到时返回 null。</small>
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
  props: {
    modelValue: {
      type: Object,
      default: () => ({}),
    },
  },

  emits: ["update:modelValue"],

  data() {
    return {
      defaultArgvs: {
        imagePreview: "",
        threshold: 1,
        mouseAction: "none",
      },
    };
  },

  computed: {
    argvs() {
      return (
        this.modelValue.argvs || window.lodashM.cloneDeep(this.defaultArgvs)
      );
    },
  },

  methods: {
    // 触发文件上传
    triggerImageUpload() {
      this.$refs.fileInput.click();
    },

    updateArgvs(key, value) {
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
        JSON.stringify({
          threshold: argvs.threshold ?? 1,
          mouseAction: argvs.mouseAction || "none",
        }) +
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
