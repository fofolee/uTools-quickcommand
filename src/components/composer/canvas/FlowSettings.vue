<template>
  <aside class="stack">
    <div class="line">
      <q-icon name="tune" /><strong>流程设置</strong><q-space /><button
        v-if="current.id !== 'main'"
        class="danger"
        :disabled="linked"
        @click="remove"
      >
        <q-icon name="delete_outline" /> 移除子流程
      </button>
    </div>
    <small v-if="linked">有其他流程调用此流程，解除调用后可移除。</small>
    <template v-if="current.id !== 'main'">
      <div class="stack">
        <label>名称<input v-model="current.label" /></label
        ><label
          >函数标识<input v-model.trim="current.name" :disabled="calledByName"
        /></label>
        <small v-if="calledByName"
          >脚本或表达式通过函数名调用此流程。修改标识前请先调整相关调用。</small
        >
      </div>
      <div class="line">
        <q-icon name="input" /><b>传入参数</b><q-space /><button
          class="jump"
          @click="create('params')"
        >
          <q-icon name="add" />添加参数
        </button>
      </div>
      <small>参数顺序就是调用顺序。子流程可在左侧节点库中直接添加。</small>
      <div v-for="(p, i) in current.params" :key="p.id" class="line">
        <input v-model="p.label" aria-label="参数名称" /><code>{{
          p.symbol
        }}</code
        ><button @click="current.params.splice(i, 1)" aria-label="移除">
          <q-icon name="delete_outline" />
        </button>
      </div>
    </template>
    <div class="line">
      <q-icon name="data_object" /><b>流程变量</b><q-space /><button
        class="jump"
        @click="create('locals')"
      >
        <q-icon name="add" />添加变量
      </button>
    </div>
    <small
      >文本直接填写，数字可切换类型。节点按固定标识引用，修改显示名称不会断开引用。</small
    >
    <section v-for="(p, i) in current.locals" :key="p.id" class="stack">
      <div class="line">
        <input aria-label="变量名称" v-model="p.label" /><code>{{
          p.symbol
        }}</code
        ><button @click="current.locals.splice(i, 1)" aria-label="移除">
          <q-icon name="delete_outline" />
        </button>
      </div>
      <Binding
        label="初始值"
        v-model="p.initial"
        :available="[
          ...globals,
          ...current.params,
          ...current.locals.slice(0, i),
        ]"
      />
    </section>
    <template v-if="globals.length"
      ><div class="line"><q-icon name="bolt" /><b>uTools 触发数据</b></div>
      <div v-for="g in globals" :key="g.id" class="trigger">
        <span class="line"><q-icon name="keyboard_return" />{{ g.label }}</span
        ><code>{{ g.symbol }}</code>
      </div></template
    >
  </aside>
</template>
<script setup>
import Binding from "./Binding.vue";
import { computed } from "vue";
const props = defineProps({
  draft: Object,
  globals: Array,
  linked: Boolean,
  calledByName: Boolean,
});
const current = computed(() => props.draft);
const emit = defineEmits(["create", "remove"]);
const create = (key) => emit("create", key);
const remove = () => emit("remove");
</script>
<style scoped>
aside {
  overflow: auto;
  padding: 18px;
  border-left: 1px solid var(--edge);
}
aside :deep(.q-icon) {
  color: var(--blue);
}
aside .danger i {
  color: inherit;
}
section {
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 12px;
}
aside code {
  overflow-wrap: anywhere;
}
aside input {
  min-width: 0;
}
aside .line > input {
  flex: 1;
  width: 0;
}
aside .line > code {
  max-width: 38%;
}
.trigger {
  display: grid;
  gap: 3px;
  font-size: 13px;
}
.trigger code {
  padding-left: 21px;
}
</style>
