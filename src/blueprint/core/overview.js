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
        targets: new Set(),
      },
    ])
  );
  for (const info of index.values()) {
    function sequence(nodes, depth, muted) {
      for (const n of nodes) {
        const disabled = muted || !!n.disabled;
        const callback = n.wait === "callback";
        const target = index.get(
          callback ? ids.get(n.callback) : n.kind === "call" ? n.target : null
        );
        if (target) {
          info.targets.add(target.flow);
          if (target !== info) target.callers.add(info.flow);
        }
        const ports = disabled || callback ? [] : results(n);
        info.outputs += ports.length;
        info.rows.push({
          id: n.id,
          n,
          depth,
          disabled,
          ports,
          target: target?.flow,
          number: ++info.count,
        });
        for (const section of n.sections || []) {
          info.rows.push({
            id: section.id,
            section,
            depth: depth + 1,
            disabled,
          });
          sequence(section.nodes, depth + 1, disabled);
        }
      }
    }
    sequence(info.flow.nodes, 0, false);
  }
  return index;
}
