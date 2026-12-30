import { useCommandManager } from "js/commandManager";
import { outputNames, describeNode } from "../core/summary";
import { lookup } from "../catalog";
import { computed, inject } from "vue";
const icons = {
  repeat: "repeat",
  branch: "call_split",
  switch: "alt_route",
  guard: "shield",
  return: "keyboard_return",
  log: "chat_bubble_outline",
  set: "data_object",
  code: "code",
  call: "functions",
  extension: "extension",
  break: "stop",
  continue: "skip_next",
};
export const color = (n) =>
  n.sections
    ? "#8158df"
    : { log: "#d98621", set: "#059e98", code: "#4d5c74", call: "#c55292" }[
        n.kind
      ] || "var(--accent)";

export function nodeIcon(n) {
  const icon = lookup(n.definition || n.op)?.icon;
  return (
    { database: "storage", network: "lan", script: "code" }[icon] ||
    icon ||
    icons[n.kind] ||
    "bolt"
  );
}
export function outputIcon(n, port = n.output) {
  if (n.wait === "callback") return "schedule_send";
  if (port !== n.output) return "account_tree";
  if (n.kind === "repeat") return "format_list_numbered";
  if (n.sections) return "merge";
  return "output";
}
export function useNodePreview(list, locals) {
  const { state } = useCommandManager();
  const upstream = inject("upstream", null);
  const owners = computed(() => {
    const names = outputNames(list());
    for (const p of locals?.() || upstream?.value || [])
      if (p.password) names.set(p.id, "🔒 " + p.label);
    return names;
  });
  function subtitle(n) {
    const op = lookup(n.definition || n.op)?.subCommands?.find(
      (s) => s.value === n.op
    );
    return describeNode(n, owners.value, op?.label, state.allQuickCommands);
  }
  return { subtitle, owners };
}
