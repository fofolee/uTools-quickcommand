import { provide, shallowReactive, ref, onBeforeUnmount } from "vue";
import {
  walk,
  results,
  hostPorts,
  flow,
  expression,
  id,
} from "../core/document.js";
import { sample, editorRun } from "../core/trace.js";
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
    focus = ref("");
  let generation = 0;
  function clear() {
    generation++;
    records.clear();
    values.clear();
    lanes.clear();
    focus.value = "";
  }

  function prepare(command, mode, current, selected, sources, path) {
    const single = mode === "test",
      until = mode === "until";
    const name = "_trace_" + id();
    const saved = new Map();
    const all = command.flows;
    const active = all.find((f) => f.id === current);
    const nodes = new Map(),
      labels = new Map();
    for (const f of all) {
      for (const p of [...f.params, ...f.locals]) labels.set(p.id, p.label);
      for (const n of walk(f.nodes)) {
        nodes.set(n.id, n);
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
      }
      const literals = new Map();
      for (const n of walk(active.nodes))
        if (n.kind === "set" && n.input?.type === "literal" && n.output)
          literals.set(n.output.id, n.input);
      const locals = new Map(active.locals.map((p) => [p.id, p]));
      const symbols = new Set();
      for (const p of single ? sources : active.params) {
        if (hostPorts.some((h) => h.id === p.id)) continue;
        const cached = values.get(p.id);
        let initial = literals.get(p.id);
        // Never repeat an arbitrary initializer while running one node.
        const local = locals.get(p.id);
        if (local?.initial?.type === "literal") initial = local.initial;
        if (cached?.usable) {
          saved.set(p.id, structuredClone(cached.data));
          initial = expression(
            name + '("", "reuse", ' + JSON.stringify(p.id) + ")"
          );
        } else if (!single) throw Error("请先运行完整流程，获取子流程参数");
        else if (cached || (!initial && (!local || local.initial))) continue;
        // Historical nodes can reuse a JS variable name. Keep both port ids.
        const symbol = symbols.has(p.symbol) ? "cached_" + id() : p.symbol;
        symbols.add(symbol);
        main.locals.push({ ...p, symbol, initial });
      }
      if (until) main.locals.push(...active.locals);
      command.flows = [main, ...all.slice(1)];
      command.output = "text";
    }
    const code = compile(command.flows, {
      name,
      until: until ? selected : null,
    });
    const previous =
      single && values.get("enter.payload")?.usable
        ? {
            payload: structuredClone(values.get("enter.payload").data),
            type: values.get("enter.type")?.data,
          }
        : null;
    command[editorRun] = {
      code,
      previous,
      start(entry) {
        if (!single) clear();
        else
          for (const n of walk([nodes.get(selected)])) {
            records.delete(n.id);
            for (const p of results(n)) values.delete(p.id);
            for (const s of n.sections || []) lanes.delete(s.id);
          }
        const run = ++generation;
        if (entry)
          for (const p of hostPorts)
            values.set(p.id, sample(entry[p.id.split(".")[1]]));
        let budget = 2000000;
        function probe(key, event, field, value) {
          if (event === "reuse") return saved.get(field);
          if (generation !== run || budget <= 0) return value;
          if (event === "start") {
            const last = records.get(key);
            const visit = { inputs: [], outputs: [], steps: [], rounds: 0 };
            const visits = [...(last?.visits || []).slice(-99), visit];
            records.set(key, {
              visits,
              count: (last?.count || 0) + 1,
              reused: single && saved.size > 0,
            });
            budget -= 80;
            if (key === selected && (single || until)) focus.value = key;
            return value;
          }
          const record = records.get(key);
          const row = record?.visits.at(-1);
          const n = nodes.get(key);
          const snap = sample(
            event === "input" && n?.kind === "branch" ? Boolean(value) : value,
            labels.get(field) || field
          );
          budget -= JSON.stringify(snap.data)?.length + 32 || 32;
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
                snap.data,
              ]);
          else if (event === "yield")
            row.steps.at(-1)?.values.push(["收集", snap.data]);
          else if (event === "input") {
            if (row.inputs.length === 100) row.inputs.shift();
            row.inputs.push([field, snap.data]);
          } else if (event === "output" || event === "result")
            row.outputs.push([labels.get(field) || "结果", snap.data]);
          records.set(key, { ...record });
          return value;
        }
        return { [name]: probe };
      },
    };
    return command;
  }
  return { records, values, lanes, focus, clear, prepare };
}
