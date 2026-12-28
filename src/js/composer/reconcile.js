import { generateCode } from "./generateCode.js";

// Match complete generated statements. Never keep stale arguments for changed code.
export function previousSteps(flow) {
  const bySource = new Map();
  if (flow)
    generateCode(flow, (step, source) => {
      if (step.chainId || !source) return;
      const key = source.trim();
      if (!bySource.has(key)) bySource.set(key, []);
      bySource.get(key).push(step);
    });
  return (code) => bySource.get(code.trim())?.shift();
}

export function restoreLayout(commands, old) {
  if (!old) return commands;
  const retained = new Set(commands.map((c) => c.id));
  const original = new Set(old.commands.map((c) => c.id));
  return commands.map((cmd, i) => {
    const before = old.commands[i];
    if (
      !before ||
      original.has(cmd.id) ||
      retained.has(before.id) ||
      before.value !== cmd.value ||
      before.commandType !== cmd.commandType
    )
      return cmd;
    return {
      ...cmd,
      position: before.position,
      userComments: before.userComments,
    };
  });
}
