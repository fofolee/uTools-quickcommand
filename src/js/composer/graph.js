// Compatibility API for consumers of the legacy flat command format.
import { readSequence, flatten, move } from "./workflow/model.js";
import { layout } from "./workflow/layout.js";
export function connect(commands, from, target) {
  const steps = readSequence(commands);
  if (
    !commands[target] ||
    !move(steps, from < 0 ? "entry" : commands[from]?.id, commands[target].id)
  )
    return commands;
  return flatten(steps);
}
export function graph(commands) {
  const index = new Map(commands.map((c, i) => [c.id, i]));
  const view = layout(readSequence(commands));
  const nodes = view.nodes.map(({ action: c, x, y }) => ({
    c,
    i: index.get(c.id),
    ...(c.position || { x, y }),
  }));
  const byId = new Map(nodes.map((n) => [n.c.id, n]));
  return {
    nodes,
    edges: view.edges
      .filter((e) => e.source !== "entry")
      .map((e) => [
        byId.get(e.source),
        byId.get(e.target),
        e.kind !== "normal",
      ]),
  };
}
