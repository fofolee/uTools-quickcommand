import { id } from "./document.js";

export function savePasswords(changes) {
  if (!changes.length) return;
  if (!window.qcFlowPasswords) throw Error("请在 uTools 插件内设置本机密码");
  window.qcFlowPasswords.save(changes);
}

export function passwordContext(command) {
  if (
    command.program !== "quickcomposer" ||
    !command.flows?.some((f) => f.locals?.some((p) => p.password))
  )
    return {};
  return (
    window.qcFlowPasswords?.context(command.flows) || {
      __qcPassword() {
        throw Error("请在 uTools 插件内配置并运行密码变量");
      },
    }
  );
}

// Keep the shape of the flow but never let a shared copy address a local slot.
export function shareFlows(flows) {
  if (!Array.isArray(flows)) return flows;
  const keys = new Map();
  for (const f of flows || [])
    for (const p of f.locals || [])
      if (p.password === true) keys.set(p.id, id());
  if (!keys.size) return flows;
  return JSON.parse(
    JSON.stringify(flows, (key, value) => {
      if (value?.password === true && keys.has(value.id))
        return {
          id: keys.get(value.id),
          label: value.label,
          symbol: value.symbol,
          password: true,
        };
      if (key === "source" && keys.has(value)) return keys.get(value);
      return value;
    })
  );
}
export function shareCommand(command) {
  return command?.flows
    ? { ...command, flows: shareFlows(command.flows) }
    : command;
}
