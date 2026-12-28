// Measure each sequence before placing siblings, so nested forks never overlap.
const row = 188,
  step = 316;
export function layout(list) {
  const nodes = [],
    edges = [],
    entries = new Map();
  function put(id, type, x, y, data = {}, extra = {}) {
    nodes.push({
      id,
      type,
      position: { x, y },
      draggable: false,
      selectable: false,
      data,
      ...extra,
    });
  }
  function link(source, target, dashed = false) {
    edges.push({
      id: JSON.stringify([source, target]),
      source,
      target,
      selectable: false,
      markerEnd: { type: "arrowclosed", color: "#879bb5" },
      style: {
        stroke: "var(--wire)",
        strokeWidth: 2,
        strokeDasharray: dashed ? "5 4" : undefined,
      },
    });
  }
  function measure(items) {
    return items.map((n) => {
      const groups =
        n.kind === "repeat" && n.folded
          ? []
          : (n.sections || []).map((s) => {
              const children = measure(s.nodes);
              return {
                s,
                children,
                height: Math.max(row, ...children.map((c) => c.height)),
              };
            });
      const final = groups.find((g) => g.s.role === "finally");
      const arms = groups.filter((g) => g !== final);
      const height = Math.max(
        row,
        arms.reduce((sum, g) => sum + g.height, 0),
        final?.height || 0
      );
      return {
        n,
        arms,
        final,
        height: n.kind === "repeat" && arms.length ? height + 60 : height,
      };
    });
  }
  function place(items, path, x, y, source) {
    for (const [i, { n, arms, final, height }] of items.entries()) {
      const offset = n.offset || { x: 0, y: 0 };
      const pos =
        !path.length && n.position
          ? n.position
          : { x: x + offset.x, y: y - 50 + offset.y };
      entries.set(n.id, { n, path, i });
      put(
        n.id,
        "block",
        pos.x,
        pos.y,
        {},
        { draggable: true, selectable: true }
      );
      link(source, n.id);
      source = n.id;
      const left = x;
      x += step;
      function lane(g, cy, from) {
        const { s, children } = g;
        const route = [...path, { node: n.id, section: s.id }];
        put(s.id, "lane", x, cy - 19, {
          label: s.label,
          path: route,
          owner: n.id,
          role: s.role,
        });
        link(from, s.id, s.role === "catch");
        return place(children, route, x + 182, cy, s.id);
      }
      if (arms.length) {
        const total = arms.reduce((h, g) => h + g.height, 0);
        let top = y - total / 2;
        const tails = arms.map((g) => {
          const out = lane(g, top + g.height / 2, n.id);
          top += g.height;
          return out;
        });
        x = Math.max(...tails.map((t) => t.x)) - 18;
        source = "join:" + n.id;
        put(source, "join", x, y - 15, { owner: n.id, path });
        tails.forEach((t) => link(t.source, source));
        x += 110;
        if (final) {
          const out = lane(final, y, source);
          x = out.x;
          source = out.source;
        }
        if (n.kind === "repeat") {
          put(
            "frame:" + n.id,
            "frame",
            left - 24,
            y - height / 2,
            { width: x - left - 24, height: height - 14 },
            { zIndex: -1, style: { pointerEvents: "none" } }
          );
        }
      }
    }
    return { source, x };
  }
  put("start", "start", 0, -44);
  place(measure(list), [], 248, 0, "start");
  return { nodes, edges, entries };
}
