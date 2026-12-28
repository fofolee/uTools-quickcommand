<template>
  <div class="ubrowser-operations">
    <div class="operation-grid">
      <button
        v-for="[key, a] of Object.entries(operationsMap)"
        :key="key"
        class="action-card"
        :class="{ on: actionCount[key] }"
        @click="addAction(key)"
      >
        <q-icon :name="a.icon || 'touch_app'" />{{ a.label
        }}<q-badge v-if="actionCount[key]" color="primary" floating>{{
          actionCount[key]
        }}</q-badge>
      </button>
    </div>
    <div class="text-caption text-grey q-mt-sm">
      可用 &gt;&gt; 进入 iframe，例如 iframe &gt;&gt;
      input。物理操作需元素可见。
    </div>
    <!-- 已选操作列表 -->
    <q-list separator class="operation-list q-mt-md">
      <div
        v-for="(selectedActionKey, index) in selectedActionKeys"
        :key="selectedActionKey + index"
        class="operation-item"
      >
        <div class="row items-center justify-between">
          <q-chip
            square
            removable
            @remove="removeAction(index)"
            class="text-caption q-mb-sm"
            :style="{
              paddingLeft: '7px',
            }"
          >
            <q-avatar color="primary">
              <q-icon
                color="white"
                :name="operationsMap[selectedActionKey].icon || 'touch_app'"
                size="14px"
              />
            </q-avatar>
            <div class="q-mx-sm">
              {{ operationsMap[selectedActionKey].label }}
            </div>
          </q-chip>
          <div class="row items-start q-gutter-xs">
            <q-btn
              round
              dense
              color="primary"
              icon="north"
              v-show="index !== 0"
              @click="moveAction(index, -1)"
              size="xs"
              class="q-mb-xs move-btn"
            />
            <q-btn
              round
              dense
              color="primary"
              icon="south"
              v-show="index !== selectedActionKeys.length - 1"
              @click="moveAction(index, 1)"
              size="xs"
              class="move-btn"
            />
          </div>
        </div>
        <div
          v-if="operationsMap[selectedActionKey].config"
          class="operation-config"
        >
          <ParamInput
            :configs="operationsMap[selectedActionKey].config"
            :values="selectedActionArgs[index]"
            @update="
              (argvIndex, argvVal) =>
                updateActionArgs(argvIndex, argvVal, index)
            "
          />
        </div>
      </div>
    </q-list>
  </div>
</template>

<script>
import { ubrowserOperationConfigs } from "js/composer/ubrowserConfig";
import ParamInput from "components/composer/param/ParamInput.vue";

export default {
  name: "UBrowserOperations",
  components: {
    ParamInput,
  },
  props: {
    modelValue: {
      type: Array,
      required: true,
      default: () => [],
    },
  },
  emits: ["update:model-value"],
  data() {
    return {
      operationsMap: ubrowserOperationConfigs,
    };
  },
  computed: {
    selectedActionKeys() {
      return this.modelValue.map((x) => x.key || x.value);
    },
    selectedActionArgs() {
      return this.modelValue.map((x) => x.args);
    },
    actionCount() {
      const count = {};
      this.selectedActionKeys.forEach((key) => {
        count[key] = (count[key] || 0) + 1;
      });
      return count;
    },
  },
  methods: {
    moveAction(index, direction) {
      const newIndex = index + direction;
      if (newIndex >= 0 && newIndex < this.selectedActionKeys.length) {
        const newOperation = [...this.modelValue];
        [newOperation[index], newOperation[newIndex]] = [
          newOperation[newIndex],
          newOperation[index],
        ];
        this.$emit("update:model-value", newOperation);
      }
    },
    addAction(actionKey) {
      let newOperation = [...this.modelValue];
      // 添加操作
      const { config, value } = this.operationsMap[actionKey];
      const args = config?.length
        ? config.map((field) => field.defaultValue)
        : [];

      const newOperationItem = { value, args };
      if (actionKey !== value) {
        newOperationItem.key = actionKey;
      }

      newOperation.push(newOperationItem);
      this.$emit("update:model-value", newOperation);
    },
    removeAction(index) {
      let newOperation = [...this.modelValue];
      newOperation.splice(index, 1);
      this.$emit("update:model-value", newOperation);
    },
    updateActionArgs(argvIndex, argvVal, actionIndex) {
      const newOperation = [...this.modelValue];
      const newArgs = [...newOperation[actionIndex].args];
      newArgs[argvIndex] = argvVal;
      newOperation[actionIndex].args = newArgs;
      this.$emit("update:model-value", newOperation);
    },
  },
};
</script>

<style scoped>
.operation-list {
  min-height: 50px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.operation-list :deep(.q-field) div,
.operation-list :deep(div.q-checkbox__label) {
  font-size: 12px !important;
}

.operation-item {
  transition: all 0.3s;
  border-radius: 4px;
  margin: 0;
  padding: 2px 4px;
  border-color: rgba(0, 0, 0, 0.15);
}

.operation-config {
  width: 100%;
}

.move-btn {
  opacity: 0.6;
  transition: opacity 0.3s;
}

.operation-item:hover .move-btn {
  opacity: 1;
}

.operation-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(158px, 100%), 1fr));
  gap: 7px;
}
.operation-grid button.action-card {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 7px;
  min-height: 38px;
  padding: 8px;
  white-space: nowrap;
  border: 1px solid var(--edge);
  font-size: 12px;
}
.action-card i {
  color: var(--blue);
}
.action-card:hover,
.action-card.on {
  background: var(--wash);
  border-color: var(--blue);
}
</style>
