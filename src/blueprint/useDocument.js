import { computed, ref, provide, watch, nextTick } from "vue";
import { useRoute } from "vue-router";
import {
  flow,
  scope,
  copy,
  walk,
  control,
  reference,
  cloneNode,
  namePorts,
  hostPorts,
  results,
} from "./core/document";
import { upgrade } from "./core/legacy";
import { connectInput } from "./core/connect";
import { layout } from "./core/layout";
import { create, sample, lookup, fields } from "./catalog";
import { compile } from "./core/compile";
export function useDocument(props, emit) {
  const flows = ref([]);
  let migrationError = "";
  try {
    flows.value = upgrade(copy(props.modelValue.flows || []), lookup);
  } catch (e) {
    migrationError = "无法转换此命令，已保留原始数据。" + e.message;
    flows.value = [flow()];
  }
  const part = ref("main"),
    path = ref([]),
    chosen = ref(null),
    history = ref([]),
    future = ref([]),
    manager = ref(""),
    transfer = ref(false),
    palette = ref(),
    opened = ref(true),
    pending = ref(null),
    warning = ref(migrationError);
  const current = computed(() => flows.value.find((f) => f.id === part.value));
  const route = useRoute(),
    globals = computed(() => (route.name === "composer" ? [] : hostPorts));
  const trail = computed(() => {
    const route = [current.value];
    let group = current.value;
    for (const step of path.value) {
      const n = group.nodes.find((n) => n.id === step.node);
      group = n.sections.find((s) => s.id === step.section);
      route.push({ ...group, owner: n });
    }
    return route;
  });
  const group = computed(() => trail.value.at(-1)),
    list = computed(() => group.value.nodes);
  const selected = computed(() =>
    list.value.find((n) => n.id === chosen.value)
  );
  const sources = computed(() =>
    scope(current.value, path.value, chosen.value, globals.value)
  );
  provide("upstream", sources);
  provide("blueprintInput", true);
  provide("getCurrentVariables", () =>
    sources.value.map((p) => ({
      name: p.symbol,
      type: "output",
      sourceCommand: { label: p.label },
    }))
  );
  provide("getCurrentFunctions", () => flows.value.slice(1));
  provide(
    "getFunctionParams",
    (id) =>
      flows.value
        .find((f) => f.id === id)
        ?.params.map((p) => ({ name: p.symbol })) || []
  );
  const targets = computed(() => {
    const seen = new Set([part.value]);
    for (let i = 0; i < flows.value.length; i++)
      for (const f of flows.value)
        if ([...walk(f.nodes)].some((n) => seen.has(n.target))) seen.add(f.id);
    return flows.value.slice(1).filter((f) => !seen.has(f.id));
  });
  const recorderFlow = computed(() => ({
    customVariables: [
      ...current.value.params,
      ...current.value.locals,
      ...[...walk(current.value.nodes)].flatMap(results),
    ].map((p) => ({ name: p.symbol })),
    commands: [],
  }));
  const snapshot = () =>
    copy({ flows: flows.value, path: path.value, part: part.value });
  function remember() {
    history.value.push(snapshot());
    if (history.value.length > 30) history.value.shift();
    future.value = [];
    warning.value = "";
  }
  function undo(redo = false) {
    const from = redo ? future : history,
      to = redo ? history : future;
    if (!from.value.length) return;
    to.value.push(snapshot());
    const state = from.value.pop();
    chosen.value = null;
    path.value = state.path;
    part.value = state.part;
    flows.value = state.flows;
    warning.value = "";
  }
  function focus(id) {
    part.value = id;
    path.value = [];
    chosen.value = null;
    warning.value = "";
  }
  function enter(n, s) {
    if (n.kind === "repeat") n.folded = false;
    path.value.push({ node: n.id, section: s.id });
    add("start");
  }
  function up(i) {
    chosen.value = path.value[i]?.node;
    path.value = path.value.slice(0, i);
  }
  function choose(id, route = path.value) {
    path.value = route;
    chosen.value = id;
  }
  function add(id, route = path.value) {
    path.value = route;
    chosen.value = id;
    opened.value = true;
    nextTick(() => palette.value?.focus());
  }
  function insert(key, position) {
    const item = create(key, flows.value);
    remember();

    const index =
      chosen.value === "start"
        ? 0
        : selected.value
        ? list.value.indexOf(selected.value) + 1
        : list.value.length;
    connectInput(
      item,
      list.value[index - 1],
      fields(lookup(item.definition), item.op)
    );
    list.value.splice(index, 0, item);
    if (position) {
      const base = layout(
        current.value.nodes,
        current.value.vertical
      ).nodes.find((n) => n.id === item.id).position;
      item[current.value.vertical ? "verticalOffset" : "offset"] = {
        x: position.x - base.x,
        y: position.y - base.y,
      };
    }
    chosen.value = item.id;
  }
  function wire(from, to) {
    const nodes = list.value;
    if (!nodes.some((n) => n.id === to) || from === to) return;
    remember();
    const [item] = nodes.splice(
      nodes.findIndex((n) => n.id === to),
      1
    );
    nodes.splice(nodes.findIndex((n) => n.id === from) + 1, 0, item);
    nodes.forEach((n) => {
      delete n.position;
      delete n.offset;
      delete n.verticalOffset;
    });
    chosen.value = to;
  }
  function move(pairs) {
    remember();
    for (const [key, p] of pairs) {
      const n = [...walk(current.value.nodes)].find((n) => n.id === key);
      if (n) {
        if (!p) {
          delete n.position;
          delete n.offset;
          delete n.verticalOffset;
        } else if (current.value.vertical) n.verticalOffset = p;
        else if (n.position) {
          n.position = { x: n.position.x + p.x, y: n.position.y + p.y };
        } else n.offset = p;
      }
    }
  }
  function action(key) {
    const n = selected.value;
    if (!n) return;
    if (key === "test") return send("test");
    if (key === "first") return wire("start", n.id);
    if (key === "remove") return erase(n.id);
    if (key === "copy" || key === "print") return duplicate(key === "print");
    remember();
    if (key === "fold") n.folded = !n.folded;
    if (key === "toggle") n.disabled = !n.disabled;
  }
  function toggleLayout() {
    remember();
    current.value.vertical = !current.value.vertical;
  }
  function arrange() {
    move([...walk(current.value.nodes)].map((n) => [n.id, null]));
  }
  function erase(id, force = false) {
    const i = list.value.findIndex((n) => n.id === id);
    if (i < 0) return;
    if (!force && list.value[i].sections?.some((s) => s.nodes.length)) {
      pending.value = id;
      return;
    }
    remember();
    list.value.splice(i, 1);
    pending.value = null;
    chosen.value = null;
  }
  function duplicate(print = false) {
    const n = selected.value;
    remember();
    const next = print
      ? { ...control("log"), input: reference(n.output.id) }
      : cloneNode(n);
    delete next.position;
    delete next.offset;
    delete next.verticalOffset;
    list.value.splice(list.value.indexOf(n) + 1, 0, next);
    chosen.value = next.id;
  }
  function replace(data, active = "main") {
    remember();
    const functionNames = new Map(flows.value.map((f) => [f.name, f.id]));
    flows.value = copy(data);
    focus(active);
    manager.value = "";
    transfer.value = false;
    for (const f of flows.value)
      for (const n of walk(f.nodes)) {
        if (n.callback) {
          const target = flows.value.find(
            (f) => f.id === functionNames.get(n.callback)
          );
          if (target) n.callback = target.name;
        }
        if (n.kind === "call") {
          const fn = flows.value.find((x) => x.id === n.target);
          if (fn) n.label = fn.label;
        }
      }
  }
  function append({ commands, variables }) {
    remember();
    const f = upgrade([{ commands, customVariables: variables }], lookup)[0];
    current.value.locals.push(...f.locals);
    list.value.push(...f.nodes);
    chosen.value = null;
  }
  function demo() {
    remember();
    list.value.push(...sample());
    chosen.value = null;
  }
  function send(action) {
    if (migrationError) {
      warning.value = migrationError;
      return;
    }
    const testing = action === "test";
    try {
      let data = flows.value;
      if (testing) {
        const n = selected.value;
        const main = {
          ...flow(),
          locals: [...current.value.locals],
          nodes: [n],
        };
        // Make literal variables available without running upstream side effects.
        const visible = new Set(sources.value.map((p) => p.id));
        for (const source of walk(current.value.nodes)) {
          if (
            source.kind === "set" &&
            source.input?.type === "literal" &&
            visible.has(source.output?.id)
          )
            main.locals.push({ ...source.output, initial: source.input });
        }
        if (n.output && n.wait !== "callback")
          main.nodes.push({ ...control("log"), input: reference(n.output.id) });
        data = [main, ...flows.value.slice(1)];
        action = "run";
      }
      const code = compile(data);
      emit(
        "action",
        action,
        action === "apply" ? code : { ...props.modelValue, flows: copy(data) }
      );
    } catch (e) {
      warning.value =
        testing && e.message.includes("找不到上游输出")
          ? "单独运行缺少上游结果，请运行完整流程或临时改用固定值。"
          : e.message;
    }
  }
  watch(
    flows,
    () => {
      if (migrationError) return;
      flows.value.forEach(namePorts);
      emit("update:modelValue", { ...props.modelValue, flows: flows.value });
      warning.value = "";
    },
    { deep: true, immediate: true }
  );
  return {
    flows,
    part,
    current,
    trail,
    selected,
    chosen,
    list,
    group,
    manager,
    globals,
    transfer,
    targets,
    history,
    future,
    palette,
    opened,
    pending,
    warning,
    recorderFlow,
    focus,
    enter,
    up,
    choose,
    add,
    insert,
    wire,
    move,
    erase,
    action,
    arrange,
    toggleLayout,
    duplicate,
    replace,
    append,
    demo,
    send,
    undo,
  };
}
