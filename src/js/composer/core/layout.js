// Measure each sequence before placing siblings, so nested forks never overlap.
export const denseSize = { width: 164, height: 42, dx: 198, dy: 76 };
export function layout(
  list,
  vertical = false,
  capacity = 0,
  dense = capacity > 0,
  auto = false
) {
  // Measure along the flow axis, then map to screen coordinates.
  const runs = [];
  const width = dense ? denseSize.width : 242;
  const row = dense
      ? vertical
        ? denseSize.dx
        : denseSize.dy
      : vertical
      ? 322
      : 188,
    step = dense
      ? vertical
        ? denseSize.dy
        : denseSize.dx
      : vertical
      ? 256
      : 316;
  const pad = dense ? 9 : 20;
  const position = (along, across, halfWidth, halfHeight) =>
    vertical
      ? { x: across - halfWidth, y: along }
      : { x: along, y: across - halfHeight };
  const nodes = [],
    edges = [],
    entries = new Map();
  function put(id, type, position, data = {}, extra = {}) {
    nodes.push({
      id,
      type,
      position,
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
        height:
          n.kind === "repeat" && arms.length
            ? height + (dense ? 28 : 60)
            : height,
      };
    });
  }
  // 循环卡片比一般节点多一行折叠按钮，汇总输出另占一行。
  const loopHeight = (n) => (n.output ? 178 : 140);
  function place(items, path, x, y, source) {
    for (const [i, { n, arms, final, height }] of items.entries()) {
      const offset = (!dense &&
        !auto &&
        (vertical ? n.verticalOffset : n.offset)) || {
        x: 0,
        y: 0,
      };
      const first = nodes.length;
      const start = x;
      const origin = position(
        x,
        y,
        width / 2,
        dense
          ? denseSize.height / 2
          : n.kind === "repeat"
          ? loopHeight(n) / 2
          : 50
      );
      const pos =
        !dense && !auto && !vertical && !path.length && n.position
          ? { ...n.position }
          : { x: origin.x + offset.x, y: origin.y + offset.y };
      entries.set(n.id, { n, path, i });
      put(
        n.id,
        "block",
        pos,
        {},
        { draggable: !dense && !auto, selectable: true }
      );
      link(source, n.id);
      source = n.id;
      const left = x;
      x += step;
      function lane(g, cy, from) {
        const { s, children } = g;
        const route = [...path, { node: n.id, section: s.id }];
        put(s.id, "lane", position(x, cy, dense ? 55 : 62, dense ? 15 : 19), {
          label: s.label,
          path: route,
          owner: n.id,
          role: s.role,
        });
        link(from, s.id, s.role === "catch");
        return place(
          children,
          route,
          x + (dense ? (vertical ? 54 : 134) : vertical ? 106 : 182),
          cy,
          s.id
        );
      }
      if (arms.length) {
        const total = arms.reduce((h, g) => h + g.height, 0);
        let top = y - total / 2;
        const tails = arms.map((g) => {
          const out = lane(g, top + g.height / 2, n.id);
          top += g.height;
          return out;
        });
        x = Math.max(...tails.map((t) => t.x)) - (dense ? 0 : 18);
        source = "join:" + n.id;
        put(source, "join", position(x, y, 15, 15), { owner: n.id, path });
        tails.forEach((t) => link(t.source, source));
        x += dense ? 54 : 110;
        if (final) {
          const out = lane(final, y, source);
          x = out.x;
          source = out.source;
        }
        if (n.kind === "repeat") {
          // 循环卡片是整组的锚点。保留子节点自己的偏移，再按实际范围扩展外框。
          const dx = pos.x - origin.x,
            dy = pos.y - origin.y;
          const corner = position(
            left - (dense ? 10 : 24),
            y - height / 2,
            0,
            0
          );
          let minX = corner.x + dx,
            minY = corner.y + dy;
          let maxX = minX + (vertical ? height : x - left - (dense ? 12 : 24));
          let maxY = minY + (vertical ? x - left - (dense ? 12 : 24) : height);
          for (let j = first; j < nodes.length; j++) {
            const child = nodes[j];
            const p = child.position;
            if (j !== first) {
              p.x += dx;
              p.y += dy;
            }
            if (child.type !== "block" && child.type !== "frame") continue;
            const item = entries.get(child.id)?.n;
            const h = dense
              ? denseSize.height
              : item?.kind === "repeat"
              ? loopHeight(item)
              : 140;
            minX = Math.min(minX, p.x - pad);
            minY = Math.min(minY, p.y - pad);
            maxX = Math.max(maxX, p.x + (child.data.width || width) + pad);
            maxY = Math.max(maxY, p.y + (child.data.height || h) + pad);
          }
          put(
            "frame:" + n.id,
            "frame",
            { x: minX, y: minY },
            { width: maxX - minX, height: maxY - minY },
            { zIndex: -1, style: { pointerEvents: "none" } }
          );
        }
      }
      if (!path.length && capacity)
        runs.push({ first, start, span: x - start, height, source });
    }
    return { source, x };
  }
  put(
    "start",
    "start",
    dense
      ? position(0, 0, width / 2, denseSize.height / 2)
      : position(0, 0, 84, 44)
  );
  const lead = dense || capacity ? step : vertical ? 182 : 248;
  if (!dense && capacity)
    nodes[0].position[vertical ? "y" : "x"] += step - (vertical ? 182 : 248);
  runs.push({ first: 0, start: 0, span: lead, height: row, source: "start" });
  place(measure(list), [], lead, 0, "start");
  // 每个顶层节点连同分支、循环和汇合点一起换行，保留组内间距。
  if (capacity) {
    const lines = [];
    let line;
    for (const run of runs) {
      if (!line || line.span + run.span > capacity * step) {
        line = { start: run.start, span: 0, height: row, first: run.first };
        lines.push(line);
      }
      line.span += run.span;
      line.height = Math.max(line.height, run.height);
      line.source = run.source;
    }
    if (lines.length > 1) {
      const axis = vertical ? "y" : "x",
        cross = vertical ? "x" : "y";
      const extent = Math.max(...lines.map((l) => l.span));
      let center = 0;
      for (const [i, l] of lines.entries()) {
        const reverse = i % 2 === 1;
        if (i) center += (lines[i - 1].height + l.height) / 2;
        for (const n of nodes.slice(l.first, lines[i + 1]?.first)) {
          const pos = n.position;
          pos[cross] += center;
          pos[axis] -= l.start;
          if (reverse) {
            n.data.reversed = true;
            const size =
              n.type === "frame"
                ? n.data[vertical ? "height" : "width"]
                : n.type === "lane"
                ? vertical
                  ? dense
                    ? 30
                    : 38
                  : dense
                  ? 110
                  : 124
                : n.type === "join"
                ? 30
                : vertical
                ? dense
                  ? denseSize.height
                  : 140
                : width;
            pos[axis] =
              extent -
              (step - (vertical ? (dense ? denseSize.height : 140) : width)) -
              pos[axis] -
              size;
            n.data.inlet = vertical ? "bottom" : "right";
            n.data.outlet = vertical ? "top" : "left";
          }
          if (i && n === nodes[l.first])
            n.data.inlet = vertical ? "left" : "top";
          if (lines[i + 1] && n.id === l.source)
            n.data.outlet = vertical ? "right" : "bottom";
        }
      }
    }
  }
  return { nodes, edges, entries };
}
