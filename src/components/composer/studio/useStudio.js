import { ref, computed, watch, provide, nextTick } from "vue";
import { refreshCalls, bindCall, callable } from "js/composer/workflow/calls";
import { useRoute } from "vue-router";
import { findCommandByValue as find } from "js/composer/composerConfig";
import { newVarInputVal } from "js/composer/varInputValManager";
import { parseCode } from "js/composer/parseCode";
import { variables, names } from "js/composer/workflow/variables";
import {
  readFlows,
  writeFlow,
  readSequence,
  newFlow,
  createStep,
  addArm,
  controlAction,
  locate,
  after,
  flatten,
  move,
  remove,
  duplicate,
} from "js/composer/workflow/model";
const clone = (v) => window.lodashM.cloneDeep(v);
export function useStudio(props, emit) {
  const doc = ref(readFlows(clone(props.modelValue.flows)));
  const flows = computed(() => doc.value.map(writeFlow));
  const active = ref("main"),
    selected = ref(null),
    board = ref(),
    library = ref(),
    showLibrary = ref(true),
    manager = ref(false),
    pending = ref(null);
  const current = computed(
    () => doc.value.find((f) => f.id === active.value) || doc.value[0]
  );
  const flow = computed(() =>
    flows.value.find((f) => f.id === current.value.id)
  );
  refreshCalls(flows.value);
  const targets = computed(() => callable(flows.value, active.value));
  const selection = computed(() =>
    selected.value ? locate(current.value.steps, selected.value) : null
  );
  const index = computed(() =>
    flow.value.commands.findIndex((c) => c.id === selected.value)
  );
  const route = useRoute();
  const globals = computed(() =>
    route.name === "composer"
      ? []
      : ["type", "payload"].map((key, i) => ({
          name: "quickcommand.enterData." + key,
          type: "global",
          sourceCommand: { label: i ? "匹配内容" : "匹配模式" },
          description: i
            ? "触发命令时传入的文本、文件、图片或窗口信息"
            : "触发当前命令的方式",
        }))
  );
  provide("getCurrentFunctions", () => flows.value.slice(1));
  provide(
    "getFunctionParams",
    (id) =>
      flows.value
        .find((f) => f.id === id)
        ?.customVariables.filter((v) => v.type === "param") || []
  );
  provide("getCurrentVariables", () => [
    ...globals.value,
    ...variables(flow.value, index.value),
  ]);
  const history = ref([]);
  // A settings session can visit several flows. Cancel restores the entire draft.
  let beforeSettings;
  watch(
    manager,
    (open) => {
      if (open)
        beforeSettings = clone({ doc: doc.value, active: active.value });
    },
    { flush: "sync" }
  );
  function closeSettings(commit = false) {
    manager.value = false;
    if (!beforeSettings) return;
    if (commit) {
      refreshCalls(flows.value);
      pushHistory(beforeSettings);
      emit("update:modelValue", { ...props.modelValue, flows: flows.value });
    } else {
      doc.value = beforeSettings.doc;
      switchTo(beforeSettings.active);
    }
    beforeSettings = null;
  }
  function remember() {
    if (manager.value) return;
    pushHistory(clone({ doc: doc.value, active: active.value }));
  }
  function pushHistory(snapshot) {
    history.value.push(snapshot);
    if (history.value.length > 25) history.value.shift();
  }
  function undo() {
    const state = history.value.pop();
    if (state) {
      doc.value = state.doc;
      switchTo(state.active);
    }
  }
  function switchTo(id) {
    selected.value = null;
    active.value = id;
    fit();
  }
  function fit() {
    nextTick(() => board.value?.fit());
  }
  function replace(list) {
    remember();
    doc.value = readFlows(clone(list));
    refreshCalls(flows.value);
    switchTo("main");
  }
  function addFlow() {
    manager.value = true;
    let i = 1;
    while (doc.value.some((f) => f.name === "flow" + i)) i++;
    const f = newFlow("flow" + i);
    f.label = "子流程 " + i;
    doc.value.push(f);
    switchTo(f.id);
  }
  function deleteFlow(id) {
    if (id === "main") return;
    remember();
    doc.value = doc.value.filter((f) => f.id !== id);
    switchTo("main");
  }
  function select(id) {
    selected.value = id === "entry" ? null : id;
    if (id === "entry") manager.value = true;
  }
  function add(id) {
    selected.value = id;
    showLibrary.value = true;
    nextTick(() => library.value?.focus());
  }
  function insert(value, point) {
    const target = targets.value.find((f) => "flow:" + f.id === value);
    const def = find(target ? "injectJs" : value);
    if (!def) return;
    remember();
    const step = createStep(clone(def));
    if (target) bindCall(step.action, target);
    const dest =
      selected.value === "entry"
        ? { list: current.value.steps, index: 0 }
        : after(current.value.steps, selection.value);
    if (point) step.action.position = point;
    dest.list.splice(dest.index, 0, step);
    selected.value = step.action.id;
    fit();
  }
  function append({ commands, variables }) {
    remember();
    current.value.customVariables.push(...variables);
    current.value.steps.push(...readSequence(commands));
    selected.value = null;
    fit();
  }
  function example() {
    let name = "score";
    while (current.value.customVariables.some((v) => v.name === name))
      name += "_";
    const sample = parseCode(
      "let " +
        name +
        "=85; if (" +
        name +
        ' >= 60) { console.log("通过") } else { console.log("继续练习") }',
      find
    )[0];
    append({ commands: sample.commands, variables: sample.customVariables });
  }
  function connect({ source, target }) {
    if (!target || !source || source === target) return;
    remember();
    if (!move(current.value.steps, source, target)) {
      history.value.pop();
      return;
    }
    arrange(false);
  }
  function arrange(snapshot = true) {
    if (snapshot) remember();
    for (const a of flow.value.commands) delete a.position;
    fit();
  }
  function requestRemove(id) {
    const s = locate(current.value.steps, id);
    if (!s || s.join) return;
    if (
      s.arm &&
      s.block.action.value === "switch" &&
      s.block.arms.length === 2
    ) {
      quickcommand.showMessageBox(
        "请至少保留一个匹配分支，或删除整个条件分支节点",
        "info"
      );
      return;
    }
    if (
      s.arm &&
      s.block.action.value === "tryCatch" &&
      s.block.arms.length === 2
    ) {
      quickcommand.showMessageBox(
        "异常处理至少要保留一个捕获或最后执行分支",
        "info"
      );
      return;
    }
    selected.value = id;
    if (s.arm || s.block.arms) pending.value = id;
    else erase();
  }
  function erase(keep = false) {
    if (selection.value) {
      remember();
      remove(selection.value, keep);
    }
    pending.value = null;
    selected.value = null;
    fit();
  }
  function branch(type) {
    const { block, arm } = selection.value;
    remember();
    if (["break", "continue"].includes(type)) {
      const body = arm || block.arms[block.action.value === "switch" ? 1 : 0];
      if (!body) return;
      const a = controlAction(
        find(block.action.value),
        type,
        block.action.chainId
      );
      body.steps.push({ action: a });
      selected.value = a.id;
    } else selected.value = addArm(block, type).id;
    block.action.isCollapsed = false;
    fit();
  }
  function output(data) {
    remember();
    Object.assign(selection.value.action, data);
    if (data.callbackFunc) {
      const params = names(data.outputVariable);
      const existing = doc.value.find((f) => f.name === data.callbackFunc);
      if (!existing) doc.value.push(newFlow(data.callbackFunc, params));
    }
  }
  function printable(a) {
    if (!names(a.outputVariable).length)
      a.outputVariable = { name: "result" + (index.value + 1) };
    const keys = names(a.outputVariable);
    const exp = keys.length === 1 ? keys[0] : "[" + keys.join(",") + "]";
    const item = createStep(find("console.log"));
    Object.assign(item.action, {
      argvs: [newVarInputVal("var", exp)],
      code: "console.log(" + exp + ")",
    });
    return item;
  }
  function test() {
    const a = clone(selection.value.action);
    if (!a.code) return quickcommand.showMessageBox("请先填写节点参数", "info");
    const commands =
      a.neverHasOutput || a.asyncMode === "then"
        ? [a]
        : [a, printable(a).action];
    emit("action", "run", {
      ...props.modelValue,
      flows: [
        {
          ...writeFlow(newFlow()),
          commands,
          customVariables: flow.value.customVariables.filter(
            (v) => v.type === "var"
          ),
        },
        ...flows.value.slice(1),
      ],
    });
  }
  function op(key) {
    const { block, list, index: i, action: a } = selection.value;
    if (key === "first") return connect({ source: "entry", target: a.id });
    remember();
    if (key === "toggle") {
      const off = !a.disabled;
      for (const item of flatten([block])) item.disabled = off;
    }
    if (key === "collapse") a.isCollapsed = !a.isCollapsed;
    if (key === "copy" || key === "print") {
      const item = key === "copy" ? duplicate(block, clone) : printable(a);
      list.splice(i + 1, 0, item);
      selected.value = item.action.id;
    }
    fit();
  }
  function positions(pairs) {
    remember();
    for (const [id, position] of pairs) {
      const action = locate(current.value.steps, id)?.action;
      if (action) action.position = position;
    }
  }
  function collapse(all) {
    remember();
    for (const f of flows.value)
      for (const a of f.commands)
        if (a.commandType === a.commandChain?.[0] && a.chainId)
          a.isCollapsed = all;
    selected.value = null;
    fit();
  }
  watch(
    flows,
    (list) => {
      if (!manager.value)
        emit("update:modelValue", { ...props.modelValue, flows: list });
    },
    { immediate: true, deep: true }
  );
  const sortFlows = (list) => {
    remember();
    doc.value = [
      doc.value[0],
      ...list.map((f) => doc.value.find((x) => x.id === f.id)),
    ];
  };
  return {
    targets,
    closeSettings,
    sortFlows,
    flows,
    current,
    flow,
    active,
    selected,
    selection,
    index,
    board,
    library,
    manager,
    showLibrary,
    pending,
    history,
    globals,
    undo,
    switchTo,
    replace,
    addFlow,
    deleteFlow,
    select,
    add,
    insert,
    append,
    example,
    connect,
    arrange,
    requestRemove,
    erase,
    branch,
    output,
    test,
    op,
    positions,
    collapse,
    remember,
    fit,
  };
}
