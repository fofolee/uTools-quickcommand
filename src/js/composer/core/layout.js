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
  // 循环卡片比一般节点多一行折叠按钮，汇总输出另占一行。
  const loopHeight = (n) => (dense ? 64 : n.output ? 178 : 140);
  function place(items, path, x, y, source) {
    for (const [i, { n, arms, final, height }] of items.entries()) {
      const offset = (vertical ? n.verticalOffset : n.offset) || {
        x: 0,
        y: 0,
      };
      const first = nodes.length;
      const origin = position(
        x,
        y,
        width / 2,
        n.kind === "repeat" ? loopHeight(n) / 2 : dense ? 26 : 50
      );
      const pos =
        !vertical && !path.length && n.position
          ? { ...n.position }
          : { x: origin.x + offset.x, y: origin.y + offset.y };
      entries.set(n.id, { n, path, i, order: entries.size + 1 });
      put(n.id, "block", pos, {}, { draggable: true, selectable: true });
      link(source, n.id);
      source = n.id;
      const left = x;
      x += step;
      function lane(g, cy, from) {
        const { s, children } = g;
        const route = [...path, { node: n.id, section: s.id }];
        put(s.id, "lane", position(x, cy, 62, 19), {
          label: s.label,
          path: route,
          owner: n.id,
          role: s.role,
        });
        link(from, s.id, s.role === "catch");
        return place(children, route, x + (vertical ? 106 : 182), cy, s.id);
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
        put(source, "join", position(x, y, 15, 15), { owner: n.id, path });
        tails.forEach((t) => link(t.source, source));
        x += 110;
        if (final) {
          const out = lane(final, y, source);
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
            const item = entries.get(child.id)?.n;
            const h =
              item?.kind === "repeat" ? loopHeight(item) : dense ? 52 : 140;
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
      lane: [124, 38],
      join: [30, 30],
    };
    function cell(node) {
      const [w, h] = sizes[node.type];
      const length =
        dense && node.type === "block"
          ? pitch
          : (vertical ? h : w) +
            (node.type === "block" ? (vertical ? 94 : 80) : 72);
      node.position = position(0, 0, w / 2, h / 2);
      return {
        first: node,
        last: node,
        length,
        breadth: band,
        members: [node],
      };
    }
    function shift(box, along, across) {
      for (const node of box.members) {
        node.position.x += vertical ? across : along;
        node.position.y += vertical ? along : across;
      }
    }
    function connect(a, b, wrap = false, dashed = false) {
      link(a.id, b.id, dashed);
      const edge = edges.at(-1);
      if (wrap) {
        a.data.outlet = vertical ? "right" : "bottom";
        b.data.inlet = vertical ? "left" : "top";
      }
      if (b.type === "join" && !wrap) edge.type = "merge";
      else if (
        wrap ||
        a.type === "lane" ||
        b.type === "lane" ||
        a.type === "join"
      )
        edge.type = "smoothstep";
    }
    function sequence(first, items, path, budget) {
      const box = cell(first);
      let cursor = box.length,
        line = 0;
      for (const [i, n] of items.entries()) {
        const child = group(n, i, path, budget);
        const wrap =
          cursor + child.length > budget &&
          !(box.last === first && first.type === "lane");
        if (wrap) {
          cursor = 0;
          line = box.breadth;
        }
        shift(child, cursor, line);
        connect(box.last, child.first, wrap);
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
      put(n.id, "block", {}, {}, { draggable: true, selectable: true });
      const box = cell(nodes.at(-1));
      const sections = n.sections || [];
      if (!sections.length || (n.kind === "repeat" && n.folded)) return box;
      const joinSpace = 102;
      const bodyBudget = Math.max(
        2 * pitch + (vertical ? 110 : 196),
        budget - pitch - joinSpace
      );
      let depth = 0;
      const ends = [];
      function branch(s) {
        const route = [...path, { node: n.id, section: s.id }];
        put(
          s.id,
          "lane",
          {},
          { label: s.label, path: route, owner: n.id, role: s.role }
        );
        return sequence(nodes.at(-1), s.nodes, route, bodyBudget);
      }
      for (const s of sections) {
        if (s.role === "finally") continue;
        const arm = branch(s);
        shift(arm, pitch, depth);
        connect(box.first, arm.first, false, s.role === "catch");
        box.members.push(...arm.members);
        box.length = Math.max(box.length, pitch + arm.length);
        depth += arm.breadth;
        ends.push(arm.last);
      }
      box.breadth = Math.max(band, depth);
      put("join:" + n.id, "join", {}, { owner: n.id, path });
      const join = cell(nodes.at(-1));
      shift(join, box.length, box.breadth - band);
      for (const end of ends) connect(end, join.first);
      box.members.push(join.first);
      box.last = join.first;
      box.length += join.length;
      const final = sections.find((s) => s.role === "finally");
      if (final) {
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
        const loopExtra =
          !dense && entries.get(node.id)?.n.kind === "repeat" ? 38 : 0;
        left = Math.min(left, x - 18);
        top = Math.min(top, y - 18);
        right = Math.max(right, x + w + 18);
        bottom = Math.max(bottom, y + h + loopExtra + 18);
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
