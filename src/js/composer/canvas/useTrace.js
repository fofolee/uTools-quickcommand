import {
  provide,
  shallowReactive,
  shallowRef,
  ref,
  onBeforeUnmount,
} from "vue";
import { walk, results, hostPorts, flow, id } from "../core/document.js";
import { sample, editorRun, errorPreview } from "../core/trace.js";
import { compile } from "../core/compile.js";

export function useTrace() {
  const trace = createTrace();
  onBeforeUnmount(trace.clear);
  provide("trace", trace);
  return trace;
}

export function createTrace() {
  const records = shallowReactive(new Map()),
    values = shallowReactive(new Map()),
    lanes = shallowReactive(new Set()),
    running = shallowRef(null),
    focus = ref("");
  const isRunning = ref(false);
  let generation = 0,
    abort;
  function stop() {
    abort?.();
  }
  function clear() {
    stop();
    abort = null;
    isRunning.value = false;
    generation++;
    records.clear();
    values.clear();
    lanes.clear();
    focus.value = "";
    running.value = null;
  }

  function prepare(command, mode, current, selected, sources, path) {
    const single = mode === "test",
      until = mode === "until";
    const name = "_trace_" + id();
    const all = command.flows;
    const active = all.find((f) => f.id === current);
    const nodes = new Map(),
      owners = new Map(),
      labels = new Map();
    for (const f of all) {
      for (const p of [...f.params, ...f.locals]) labels.set(p.id, p.label);
      for (const n of walk(f.nodes)) {
        nodes.set(n.id, n);
        owners.set(n.id, f.id);
        for (const p of results(n)) labels.set(p.id, p.label);
      }
    }
    if (single || until) {
      const target = nodes.get(selected);
      if (!target || target.disabled) throw Error("请先启用节点");
      const main = { ...flow(), nodes: single ? [target] : active.nodes };
      if (until) {
        // Stop at the first visit, even inside a loop. Prune later siblings
        // also when the chosen arm isn't taken.
        let group = main;
        for (const step of [...path, { node: selected }]) {
          const i = group.nodes.findIndex((n) => n.id === step.node);
          if (i < 0 || group.nodes[i].disabled) throw Error("所选节点不可达");
          group.nodes = group.nodes.slice(0, i + 1);
          if (step.section) {
            group = group.nodes[i].sections.find((s) => s.id === step.section);
            delete group.yield;
          }
        }
        if (active.params.length)
          throw Error("子流程需要调用参数，请从主流程运行。");
        main.locals = active.locals;
      } else {
        // Single-step inputs come only from the current document, never from previews.
        const constants = new Map();
        for (const p of active.locals)
          if (p.password || p.initial?.type === "literal")
            constants.set(p.id, p.initial);
        for (const n of walk(active.nodes)) {
          if (n.writeTo) constants.delete(n.writeTo);
          if (n.kind === "set" && n.input?.type === "literal" && n.output)
            constants.set(n.output.id, n.input);
        }
        const symbols = new Set();
        for (const p of sources) {
          if (!constants.has(p.id)) continue;
          const symbol = symbols.has(p.symbol) ? "local_" + id() : p.symbol;
          symbols.add(symbol);
          main.locals.push({ ...p, symbol, initial: constants.get(p.id) });
        }
      }
      command.flows = [main, ...all.slice(1)];
      command.output = "text";
    }
    const code = compile(command.flows, {
      name,
      until: until ? selected : null,
      checkCancellation: true,
    });
    command[editorRun] = {
      code,
      start(entry, context) {
        if (!single) clear();
        else
          for (const n of walk([nodes.get(selected)])) {
            records.delete(n.id);
            for (const p of results(n)) values.delete(p.id);
            for (const s of n.sections || []) lanes.delete(s.id);
          }
        const run = ++generation;
        running.value = null;
        isRunning.value = true;
        abort = () => context?.abort?.("已手动终止");
        let lastYield = Date.now();
        const finish = () => {
          if (run !== generation) return;
          generation++;
          abort = null;
          isRunning.value = false;
          running.value = null;
        };
        this.finish = finish;
        context?.trackDisposer(finish);
        if (entry)
          for (const p of hostPorts)
            values.set(p.id, sample(entry[p.id.split(".")[1]]));
        let budget = 2000000;
        const callers = [];
        const passwords = new Set(
          all.flatMap((f) =>
            f.locals.filter((p) => p.password).map((p) => p.id)
          )
        );
        const sensitive = new Set();
        function enter(key, section) {
          const flow = owners.get(key),
            previous = running.value;
          if (previous && previous.flow !== flow) {
            const parent = callers.findIndex((step) => step.flow === flow);
            if (parent >= 0) callers.length = parent;
            else if (nodes.get(previous.id)?.target === flow)
              callers.push({ flow: previous.flow, id: previous.id });
            else callers.length = 0;
          }
          running.value = { id: key, flow, section, callers };
        }
        function probe(key, event, field, value) {
          if (event === "cancelled")
            return context?.isAborted || generation !== run;
          if (event === "shouldYield")
            return (
              !!context && (context.isAborted || Date.now() - lastYield >= 12)
            );
          if (event === "checkpoint") {
            lastYield = Date.now();
            return new Promise((resolve) =>
              setTimeout(
                () => resolve(context?.isAborted || generation !== run),
                0
              )
            );
          }
          if (generation !== run) return value;
          if (event === "start" || event === "section")
            enter(key, event === "section" ? field : null);
          if (budget <= 0) return value;
          if (event === "start") {
            const last = records.get(key);
            const visit = { inputs: [], outputs: [], steps: [], rounds: 0 };
            const visits = [...(last?.visits || []).slice(-99), visit];
            records.set(key, {
              visits,
              count: (last?.count || 0) + 1,
            });
            budget -= 80;
            if (key === selected && (single || until)) focus.value = key;
            return value;
          }
          const record = records.get(key);
          const row = record?.visits.at(-1);
          const n = nodes.get(key);
          if (
            event === "port" &&
            passwords.has(field) &&
            typeof value === "string" &&
            value
          )
            sensitive.add(JSON.stringify(value).slice(1, -1));
          let snap = sample(
            event === "error"
              ? errorPreview(value)
              : event === "input" && n?.kind === "branch"
              ? Boolean(value)
              : value,
            labels.get(field) || field
          );
          if (sensitive.size) {
            const text = JSON.stringify(snap);
            for (const secret of sensitive)
              if (text?.includes(secret)) {
                snap = "〈已隐藏〉";
                break;
              }
          }
          budget -= JSON.stringify(snap)?.length + 32 || 32;
          if (["port", "output"].includes(event)) values.set(field, snap);
          if (!row) return value;
          if (event === "section") {
            lanes.add(field);
            row.rounds++;
            if (row.steps.length === 100) row.steps.shift();
            row.steps.push({
              label: nodes.get(key).sections.find((s) => s.id === field)?.label,
              values: [],
            });
          } else if (
            event === "port" &&
            row.steps.length &&
            [n.index?.id, n.item?.id, n.error?.id].includes(field)
          )
            row.steps
              .at(-1)
              .values.push([
                n.index?.id === field
                  ? "序号"
                  : n.error?.id === field
                  ? "异常"
                  : "当前项",
                snap,
              ]);
          else if (event === "yield")
            row.steps.at(-1)?.values.push(["收集", snap]);
          else if (event === "input") {
            if (row.inputs.length === 100) row.inputs.shift();
            row.inputs.push([field, snap]);
          } else if (event === "error") row.error = snap;
          else if (event === "output" || event === "result")
            row.outputs.push([labels.get(field) || "结果", snap]);
          records.set(key, { ...record });
          return value;
        }
        return { [name]: probe };
      },
    };
    return command;
  }
  return {
    records,
    values,
    lanes,
    focus,
    running,
    isRunning,
    stop,
    clear,
    prepare,
  };
}
