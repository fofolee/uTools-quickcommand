<template>
  <div ref="panel" class="settings-panel"></div>
</template>

<script>
import { createDockModel } from "js/commandDock";
import { mountPanel } from "../../../plugin/lib/dock/panel";
import "../../../plugin/lib/dock/settings.css";

export default {
  mounted() {
    const { snapshot, catalog, change } = createDockModel(this.$root);
    const panel = mountPanel(this.$refs.panel, (key, value) => {
      change(key, value);
      if (key === "enabled") panel.update(read());
    });
    panel.select(true);
    const read = () => ({
      ...snapshot(),
      enabled: !!this.$root.dockWindow,
      catalog: catalog(),
    });
    this.$watch(read, panel.update, { immediate: true });
  },
};
</script>

<style scoped>
.settings-panel {
  height: calc(100vh - var(--footer-height) - 78px);
}
</style>
