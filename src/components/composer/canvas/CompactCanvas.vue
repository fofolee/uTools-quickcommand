<template>
  <section class="compact-canvas">
    <button v-if="canClose" class="back line" @click="$emit('close')">
      <q-icon name="arrow_back" />返回
    </button>
    <div>
      <div class="mini" aria-hidden="true">
        <div class="diagram">
          <i><q-icon name="play_arrow" /></i><span></span>
          <i><q-icon name="data_object" /></i><span></span>
          <i><q-icon name="check" /></i>
          <q-icon class="expand" name="open_in_new" />
        </div>
      </div>
      <h2>请在独立窗口中打开画布</h2>
      <p>点击 uTools 右上角的菜单，选择「分离为独立窗口」，再将窗口最大化。</p>
      <small>已分离？将窗口放大至 1060 × 630 以上即可继续编辑。</small>
    </div>
  </section>
</template>
<script setup>
defineProps({ canClose: Boolean });
defineEmits(["close"]);
</script>
<style scoped>
.compact-canvas {
  position: relative;
  flex: 1;
  display: grid;
  place-items: center;
  padding: 36px 20px;
  text-align: center;
  overflow: auto;
  background: radial-gradient(ellipse at 50% 35%, var(--wash), transparent 68%),
    var(--base);
}
.back {
  position: absolute;
  top: 12px;
  left: 14px;
}
.mini {
  display: grid;
  place-items: center;
  margin: auto;
  width: 300px;
  max-width: 90%;
  height: 138px;
  background: radial-gradient(var(--dot) 1px, transparent 1px) center/14px 14px;
  mask-image: radial-gradient(ellipse, black 52%, transparent 74%);
}
.diagram {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  border: 1px solid var(--edge);
  background: var(--base);
  width: 184px;
  height: 96px;
  box-shadow: 0 10px 32px #10294a12;
  border-radius: 16px;
}
.diagram i:not(.q-icon) {
  display: grid;
  place-items: center;
  background: var(--wash);
  color: var(--blue);
  width: 32px;
  height: 32px;
  border-radius: 10px;
  font-size: 20px;
}
.diagram span {
  width: 21px;
  height: 2px;
  background: var(--wire);
}
.expand {
  position: absolute;
  top: -5px;
  right: -6px;
  background: var(--accent);
  color: white;
  font-size: 17px;
  border-radius: 8px;
  width: 29px;
  height: 29px;
}
h2 {
  font-size: 21px;
  font-weight: 650;
  margin: 9px 0 10px;
  line-height: 1.4;
  letter-spacing: normal;
}
p {
  margin: 0 auto 9px;
  max-width: 440px;
  line-height: 1.75;
}
@media (max-height: 390px) {
  .mini {
    display: none;
  }
}
</style>
