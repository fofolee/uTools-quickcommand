// capacity 为零时保留手动布局与已有偏移。自动布局按可用主轴长度递归排版。
export function layout(
  list,
  vertical = false,
  capacity = 0,
  adjustments = new Map(),
  dense = false
) {
  const width = dense ? 172 : 242,
    row = dense ? (vertical ? 242 : 130) : vertical ? 322 : 188,
    step = dense ? (vertical ? 124 : 242) : vertical ? 256 : 316;
  const pad = 20;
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
  function link(source, target, section) {
    edges.push({
      id: JSON.stringify([source, target]),
      source,
      target,
      sourceHandle: section?.id,
      selectable: false,
      markerEnd: { type: "arrowclosed", color: "#879bb5" },
      style: {
        stroke: "var(--wire)",
        strokeWidth: 2,
        strokeDasharray: section?.role === "catch" ? "5 4" : undefined,
      },
    });
  }
  function exits(n) {
    if (n.kind === "repeat" && n.folded) return [];
    return n.sections || [];
  }
  // 末尾分支各自结束。只有同层、外层或 finally 有后续步骤时才需要汇合。
  const joins = new Set();
  function markJoins(items, followed = false) {
    for (const [i, n] of items.entries()) {
      const sections = exits(n).filter((s) => s.nodes.length);
      if (!sections.length) continue;
      const next = followed || i + 1 < items.length;
      const arms = sections.filter((s) => s.role !== "finally");
      const merge = next || sections.length > arms.length;
      if (merge && arms.length > 1) joins.add(n.id);
      for (const s of sections)
        markJoins(s.nodes, s.role === "finally" ? next : merge);
    }
  }
  markJoins(list);
  function heightOf(n) {
    const count = exits(n).length;
    const extra = count ? (vertical ? 1 : count) * 26 + 8 : 0;
    return (
      (dense ? 52 : 170) + extra + (!dense && n.kind === "repeat" ? 38 : 0)
    );
  }
  function block(n, pos) {
    put(
      n.id,
      "block",
      pos,
      {
        exits: exits(n).map(({ id, label, role, nodes }) => ({
          id,
          label,
          role,
          count: nodes.length,
        })),
        height: heightOf(n),
      },
      { draggable: true, selectable: true }
    );
  }
  function measure(items) {
    return items.map((n) => {
      const groups = exits(n)
        .filter((s) => s.nodes.length)
        .map((s) => {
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
        vertical ? 0 : heightOf(n) + 36,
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
  function place(items, path, x, y, source, section) {
    for (const [i, { n, arms, final, height }] of items.entries()) {
      const offset = (vertical ? n.verticalOffset : n.offset) || {
        x: 0,
        y: 0,
      };
      const first = nodes.length;
      const origin = position(x, y, width / 2, heightOf(n) / 2);
      const pos =
        !vertical && !path.length && n.position
          ? { ...n.position }
          : { x: origin.x + offset.x, y: origin.y + offset.y };
      entries.set(n.id, { n, path, i, order: entries.size + 1 });
      block(n, pos);
      link(source, n.id, i === 0 ? section : undefined);
      source = n.id;
      const left = x;
      x += vertical ? Math.max(step, heightOf(n) + 68) : step;
      function branch(g, cy, from) {
        const { s, children } = g;
        const route = [...path, { node: n.id, section: s.id }];
        return place(
          children,
          route,
          x,
          cy,
          from,
          from === n.id && s.role !== "finally" ? s : undefined
        );
      }
      if (exits(n).length) {
        const total = arms.reduce((h, g) => h + g.height, 0);
        let top = y - total / 2;
        const tails = arms.map((g) => {
          const out = branch(g, top + g.height / 2, n.id);
          top += g.height;
          return out;
        });
        if (tails.length) {
          x = Math.max(...tails.map((t) => t.x));
          source = tails[0].source;
        }
        if (joins.has(n.id)) {
          source = "join:" + n.id;
          put(source, "join", position(x, y, 15, 15), { owner: n.id, path });
          tails.forEach((t) => link(t.source, source));
          x += 94;
        }
        if (final) {
          const out = branch(final, y, source);
          x = out.x;
          source = out.source;
        }
        if (n.kind === "repeat") {
          // 循环卡片是整组的锚点。保留子节点自己的偏移，再按实际范围扩展外框。
          const dx = pos.x - origin.x,
            dy = pos.y - origin.y;
          const corner = position(left - 24, y - height / 2, 0, 0);
          let minX = corner.x + dx,
            minY = corner.y + dy;
          let maxX = minX + (vertical ? height : x - left - 24);
          let maxY = minY + (vertical ? x - left - 24 : height);
          for (let j = first; j < nodes.length; j++) {
            const child = nodes[j];
            const p = child.position;
            if (j !== first) {
              p.x += dx;
              p.y += dy;
            }
            if (child.type !== "block" && child.type !== "frame") continue;
            minX = Math.min(minX, p.x - pad);
            minY = Math.min(minY, p.y - pad);
            maxX = Math.max(maxX, p.x + (child.data.width || width) + pad);
            maxY = Math.max(maxY, p.y + child.data.height + pad);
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
    }
    return { source, x };
  }
  put("start", "start", position(0, 0, dense ? 86 : 84, dense ? 26 : 44));
  if (capacity) {
    arrange();
  } else {
    place(measure(list), [], vertical ? (dense ? 124 : 182) : 248, 0, "start");
  }
  return { nodes, edges, entries };

  // 先在各自的局部坐标系里排版。父级只看子块的边界、入口和出口，
  // 换行时整块移动，不能把循环或分支中的节点平铺到其他分支上。
  function arrange() {
    const pitch = dense ? (vertical ? 124 : 242) : vertical ? 264 : 322;
    const band = dense ? (vertical ? 242 : 130) : vertical ? 322 : 260;
    const limit = capacity * pitch;
    const sizes = {
      block: dense ? [172, 52] : [242, 170],
      start: dense ? [172, 52] : [168, 86],

      join: [30, 30],
    };
    function cell(node) {
      const [w, baseHeight] = sizes[node.type];
      const h = node.data.height || baseHeight;
      const length =
        dense && node.type === "block"
          ? vertical
            ? h + 72
            : pitch
          : (vertical ? h : w) +
            (node.type === "block" ? (vertical ? 94 : 80) : 72);
      node.position = position(0, 0, w / 2, h / 2);
      return {
        first: node,
        last: node,
        length,
        breadth: vertical ? band : Math.max(band, h + 48),
        members: [node],
      };
    }
    function shift(box, along, across) {
      for (const node of box.members) {
        node.position.x += vertical ? across : along;
        node.position.y += vertical ? along : across;
      }
    }
    function connect(a, b, wrap = false, section) {
      link(a.id, b.id, section);
      const edge = edges.at(-1);
      if (wrap) {
        a.data.outlet = vertical ? "right" : "bottom";
        b.data.inlet = vertical ? "left" : "top";
      }
      if (b.type === "join" && !wrap) edge.type = "merge";
      else if (wrap || a.type === "join") edge.type = "smoothstep";
    }
    function sequence(first, items, path, budget) {
      const box = first ? cell(first) : { length: 0, breadth: 0, members: [] };
      let cursor = box.length,
        line = 0;
      for (const [i, n] of items.entries()) {
        const child = group(n, i, path, budget);
        const wrap = !!box.last && cursor + child.length > budget;
        if (wrap) {
          cursor = 0;
          line = box.breadth;
        }
        shift(child, cursor, line);
        if (box.last) connect(box.last, child.first, wrap);
        else box.first = child.first;
        box.members.push(...child.members);
        box.last = child.last;
        cursor += child.length;
        box.length = Math.max(box.length, cursor);
        box.breadth = Math.max(box.breadth, line + child.breadth);
      }
      return box;
    }
    function group(n, i, path, budget) {
      entries.set(n.id, { n, path, i, order: entries.size + 1 });
      block(n, {});
      const box = cell(nodes.at(-1));
      const sections = exits(n);
      if (!sections.length) return box;
      const head = box.length;
      const bodyBudget = Math.max(
        2 * pitch,
        budget - head - (joins.has(n.id) ? 102 : 0)
      );
      let depth = 0;
      const ends = [];
      function branch(s) {
        const route = [...path, { node: n.id, section: s.id }];
        return sequence(null, s.nodes, route, bodyBudget);
      }
      for (const s of sections) {
        if (s.role === "finally" || !s.nodes.length) continue;
        const arm = branch(s);
        shift(arm, head, depth);
        connect(box.first, arm.first, false, s);
        box.members.push(...arm.members);
        box.length = Math.max(box.length, head + arm.length);
        depth += arm.breadth;
        ends.push(arm.last);
      }
      box.breadth = Math.max(box.breadth, depth);
      if (ends.length === 1) box.last = ends[0];
      if (joins.has(n.id)) {
        put("join:" + n.id, "join", {}, { owner: n.id, path });
        const join = cell(nodes.at(-1));
        shift(join, box.length, box.breadth - band);
        for (const end of ends) connect(end, join.first);
        box.members.push(join.first);
        box.last = join.first;
        box.length += join.length;
      }
      const final = sections.find((s) => s.role === "finally");
      if (final?.nodes.length) {
        const tail = branch(final);
        const wrap = box.length + tail.length > budget;
        shift(tail, wrap ? 0 : box.length, wrap ? box.breadth : 0);
        connect(box.last, tail.first, wrap);
        box.members.push(...tail.members);
        box.length = wrap
          ? Math.max(box.length, tail.length)
          : box.length + tail.length;
        box.breadth = wrap
          ? box.breadth + tail.breadth
          : Math.max(box.breadth, tail.breadth);
        box.last = tail.last;
      }
      if (n.kind === "repeat") loops.push({ id: n.id, members: box.members });
      return box;
    }
    const loops = [];
    sequence(nodes[0], list, [], limit);
    // 拖动循环头时带动整组，子节点的临时偏移仍会计入外框。
    for (const node of nodes) {
      const offset = adjustments.get(node.id);
      if (offset) {
        node.position.x += offset.x;
        node.position.y += offset.y;
      }
    }
    for (const { id, members } of loops.slice().reverse()) {
      const offset = adjustments.get(id);
      if (offset)
        shift(
          { members: members.slice(1) },
          vertical ? offset.y : offset.x,
          vertical ? offset.x : offset.y
        );
    }
    const frames = new Map();
    for (const { id, members } of loops) {
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity;
      for (const node of members) {
        const frame = frames.get(node.id);
        const { x, y } = (frame || node).position;
        const [w, h] = frame
          ? [frame.data.width, frame.data.height]
          : sizes[node.type];
        left = Math.min(left, x - 18);
        top = Math.min(top, y - 18);
        right = Math.max(right, x + w + 18);
        bottom = Math.max(bottom, y + (node.data.height || h) + 18);
      }
      put(
        "frame:" + id,
        "frame",
        { x: left, y: top },
        { width: right - left, height: bottom - top },
        { zIndex: -1, style: { pointerEvents: "none" } }
      );
      frames.set(id, nodes.at(-1));
    }
  }
}
