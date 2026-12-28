// Lay out independent lanes recursively. A join is placed beyond the widest lane.
export function layout(steps) {
  const nodes = [],
    edges = [];
  function link(a, b, label = "", kind = "normal") {
    if (a && b) edges.push({ source: a, target: b, label, kind });
  }
  function place(action, col, row) {
    nodes.push({ action, x: col * 302, y: row * 164 });
    return action.id;
  }
  function sequence(list, col, row, prev, label = "") {
    let bottom = row;
    for (const { action, arms, join } of list) {
      const start = place(action, col++, row);
      link(prev, start, label);
      label = "";
      prev = start;
      if (!arms || !join || action.isCollapsed) continue;
      let right = col,
        lane = row;
      const exits = [];
      let final;
      for (const { marker, steps: body } of arms) {
        if (marker?.commandType === "finally") {
          final = { marker, body };
          continue;
        }
        if (action.value === "switch" && !marker && !body.length) continue;
        let head = start,
          x = col;
        if (marker) {
          head = place(marker, x++, lane);
          link(
            start,
            head,
            marker.commandType === "catch"
              ? "异常"
              : marker.commandType === "else"
              ? "否"
              : ""
          );
          if (action.value === "switch" && exits.length) {
            const last = exits.at(-1);
            if (last && last.type !== "break")
              link(exits.pop().id, head, "继续执行", "through");
          }
        }
        const res = sequence(
          body,
          x,
          lane,
          head,
          !marker && action.value === "condition" ? "是" : ""
        );
        exits.push({ id: res.prev, type: body.at(-1)?.action.commandType });
        right = Math.max(right, res.col);
        bottom = Math.max(bottom, res.bottom);
        lane = res.bottom + 1;
      }
      if (
        action.value === "condition" &&
        !arms.some((a) => a.marker?.commandType === "else") &&
        exits[0]?.id !== start
      )
        link(start, join.id, "否", "skip");
      if (
        action.value === "switch" &&
        !arms.some((a) => a.marker?.commandType === "default")
      )
        link(start, join.id, "未匹配", "skip");
      if (final) {
        const head = place(final.marker, right++, row);
        exits.forEach((t) => link(t.id, head));
        const res = sequence(final.body, right, row, head);
        right = res.col;
        bottom = Math.max(bottom, res.bottom);
        link(res.prev, join.id);
      } else if (["loop", "forEach", "forIn", "while"].includes(action.value)) {
        link(start, join.id, "结束", "skip");
        for (const t of exits)
          if (t.id !== start) {
            if (t.type === "break") link(t.id, join.id, "跳出");
            else link(t.id, start, "下一轮", "back");
          }
      } else exits.forEach((t) => link(t.id, join.id));
      prev = place(join, right, row);
      col = right + 1;
    }
    return { col, bottom, prev };
  }
  sequence(steps, 1, 0, "entry");
  return { nodes, edges };
}
