export function names(output) {
  return [output?.name, ...Object.values(output?.details || {})].filter(
    Boolean
  );
}
export function outputs(flow) {
  return flow.commands.flatMap((c, index) =>
    c.disabled || c.asyncMode === "then"
      ? []
      : names(c.outputVariable).map((name) => ({
          name,
          type: "output",
          sourceCommand: { index, id: c.id, label: c.label || c.value },
        }))
  );
}
export function variables(flow, until = flow.commands.length) {
  const manual = (flow.customVariables || []).map(({ name, type }) => ({
    name,
    type,
    sourceCommand: { label: type === "param" ? "输入参数" : "流程变量" },
  }));
  const scope = new Map();
  const starts = new Map();

  // A value produced exclusively by a different arm cannot feed this arm.
  const arms = new Map();
  for (const [i, c] of flow.commands.slice(0, until).entries()) {
    if (!c.chainId || c.disabled) continue;

    if (c.commandType === "if") starts.set(c.chainId, i);
    if (["else", "else if"].includes(c.commandType))
      arms.set(c.chainId, [starts.get(c.chainId), i]);
    if (c.commandType === "end") arms.delete(c.chainId);
    if (["end", "finally"].includes(c.commandType)) scope.delete(c.chainId);
    const keys = {
      loop: ["indexVar"],
      forEach: ["indexVar", "itemVar"],
      forIn: ["keyVar", "valueVar"],
      catch: ["errorVar"],
    }[c.commandType];
    if (keys)
      scope.set(
        c.chainId,
        keys
          .map((k) => c.argvs?.[k])
          .filter(Boolean)
          .map((name) => ({
            name,
            type: "scope",
            sourceCommand: { label: c.label },
          }))
      );
  }
  return [
    ...manual,
    ...outputs(flow).filter(
      ({ sourceCommand: { index } }) =>
        index < until &&
        ![...arms.values()].some(([start, end]) => index > start && index < end)
    ),
    ...[...scope.values()].flat(),
  ];
}
