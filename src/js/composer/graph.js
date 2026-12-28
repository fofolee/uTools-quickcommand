// Execution is structured. A link moves a whole block, never one of its delimiters.
export function connect(commands, from, target) {
  const item = commands[target];
  if (!item || from === target) return commands;
  let end = target;
  if (item.chainId) {
    if (commands.findIndex((c) => c.chainId === item.chainId) !== target)
      return commands;
    end = commands.findLastIndex((c) => c.chainId === item.chainId);
    if (from >= target && from <= end) return commands;
  }
  const result = commands.slice();
  const block = result.splice(target, end - target + 1);
  result.splice(from < 0 ? 0 : result.indexOf(commands[from]) + 1, 0, ...block);
  return result;
}

export function graph(commands) {
  const ends = new Map();
  commands.forEach((c, i) => {
    if (c.chainId) ends.set(c.chainId, i);
  });
  const nodes = [],
    edges = [],
    stack = [];
  let x = 48,
    y = 104,
    prev = null;
  for (const [i, c] of commands.entries()) {
    const top = stack.at(-1);
    const branch = top && c.chainId === top.id;
    if (top?.hidden && i !== top.end) continue;
    if (branch) {
      top.right = Math.max(x, top.right);
      top.bottom = Math.max(top.bottom, y);
      if (i === top.end) {
        stack.pop();
        if (top.hidden) continue;
        x = top.right;
        y = top.y;
        for (const tail of top.tails) edges.push([tail, i]);
        if (top.condition && !top.otherwise && prev !== top.start)
          edges.push([top.start, i, true]);
      } else if (c.commandType === "finally") {
        x = top.right;
        y = top.y;
        for (const tail of top.tails) edges.push([tail, i]);
        top.tails = [];
      } else if (
        !["break", "continue"].includes(c.commandType) &&
        !(c.value === "switch" && prev === top.start)
      ) {
        top.tails.push(prev);
        y = top.bottom + 132;
        x = top.x + 266;
        prev = top.start;
        if (c.commandType === "else") top.otherwise = true;
      }
    }
    if (prev !== null) edges.push([prev, i]);
    nodes.push({ i, c, ...(c.position || { x, y }) });
    if (c.chainId && !branch) {
      const end = ends.get(c.chainId);
      if (end > i)
        stack.push({
          id: c.chainId,
          start: i,
          end,
          x,
          y,
          right: x,
          bottom: y,
          tails: [],
          hidden: c.isCollapsed,
          condition: c.value === "condition",
        });
    }
    for (const frame of stack) frame.bottom = Math.max(frame.bottom, y);
    prev = i;
    x += 266;
  }
  const byIndex = new Map(nodes.map((n) => [n.i, n]));
  return {
    nodes,
    edges: edges.map(([a, b, bypass]) => [
      byIndex.get(a),
      byIndex.get(b),
      bypass,
    ]),
  };
}
