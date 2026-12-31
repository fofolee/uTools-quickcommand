import { scriptCalls } from "./scriptCalls.js";
import { results } from "./document.js";

// Keep all paths visible, even when the canvas has a folded loop.
export function overview(flows, original = flows) {
  const ids = new Map(original.map((f) => [f.name, f.id]));
  const index = new Map(
    flows.map((flow) => [
      flow.id,
      {
        flow,
        rows: [],
        count: 0,
        outputs: 0,
        callers: new Set(),
        calledByName: false,
        targets: new Set(),
      },
    ])
  );
  for (const info of index.values()) {
    function link(target) {
      if (!target) return;
      info.targets.add(target.flow);
      if (target !== info) target.callers.add(info.flow);
    }
    function scripts(node) {
      const targets = [];
      if (index.size > 1)
        for (const id of scriptCalls(node, ids)) {
          const target = index.get(id);
          if (!target) continue;
          target.calledByName = true;
          link(target);
          targets.push(target.flow);
        }
      return targets;
    }
    info.flow.locals.forEach(scripts);
    function sequence(nodes, depth, muted, path = []) {
      for (const n of nodes) {
        const disabled = muted || !!n.disabled;
        const callback = n.wait === "callback";
        const target = index.get(
          callback ? ids.get(n.callback) : n.kind === "call" ? n.target : null
        );
        link(target);
        const embedded = scripts(n);
        const ports = disabled || callback ? [] : results(n);
        info.outputs += ports.length;
        info.rows.push({
          id: n.id,
          path,
          n,
          depth,
          disabled,
          ports,
          target: target?.flow || embedded[0],
          number: ++info.count,
        });
        for (const section of n.sections || []) {
          const route = [...path, { node: n.id, section: section.id }];
          info.rows.push({
            id: section.id,
            path: route,
            section,
            depth: depth + 1,
            disabled,
          });
          sequence(section.nodes, depth + 1, disabled, route);
        }
      }
    }
    sequence(info.flow.nodes, 0, false);
  }
  return index;
}
