<template>
  <q-input
    outlined
    dense
    v-model="query"
    debounce="400"
    clearable
    placeholder="搜索 Icons8，支持中英文"
    :loading="loading"
    ><template #prepend><q-icon name="search" /></template
  ></q-input>
  <div class="grid" v-if="items.length">
    <q-btn
      flat
      v-for="item in items"
      :key="item.id"
      :title="item.name"
      @click="$emit('select', url(item, 2))"
      ><img :src="url(item, 1)" width="30" loading="lazy"
    /></q-btn>
  </div>
  <small v-else>{{ message }}</small>
</template>
<script setup>
import { ref, watch } from "vue";
defineEmits(["select"]);
const query = ref(""),
  items = ref([]),
  loading = ref(false),
  message = ref("");
const platform =
  "office80,color,fluent,nolan,3d-fluency,isometric,emoji,dusk,stickers,plasticine,bubbles,cotton,clouds,doodle,arcade,pulsar-color,clr-gls,ultraviolet,flat_round,parakeet,neon,matisse,tiny-color,stencil,avantgarde,water-color,retro,3d-plastilina,stitch";
const url = (item, size) =>
  "https://img.icons8.com/" +
  item.platform +
  "/" +
  size +
  "x/" +
  encodeURIComponent(item.commonName) +
  ".png";
watch(query, async (term, _, cleanup) => {
  items.value = [];
  message.value = "";
  loading.value = false;
  if (!term?.trim()) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  loading.value = true;
  try {
    const params = new URLSearchParams({
      term,
      amount: 300,
      offset: 0,
      platform,
      language: /[\u4e00-\u9fa5]/.test(term) ? "zh" : "en",
    });
    const response = await fetch(
      "https://search.icons8.com/api/iconsets/v5/search?" + params,
      { signal: controller.signal }
    );
    if (!response.ok) throw Error();
    items.value = (await response.json()).icons;
    message.value = "未找到匹配图标";
  } catch {
    if (!controller.signal.aborted) message.value = "搜索失败，请稍后重试";
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
});
</script>
<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  overflow: auto;
  height: 158px;
  grid-auto-rows: 48px;
}
.grid .q-btn {
  padding: 4px;
}
</style>
