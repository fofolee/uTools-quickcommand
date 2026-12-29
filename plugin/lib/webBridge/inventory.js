// Resolve the published declarations in the renderer itself. No proxy or
// client-supplied property paths are involved and no methods are invoked.
module.exports = function inventory(roots) {
  const methods = {};
  for (const [name, entry] of Object.entries(require("../mcp/apiIndex.json"))) {
    if (!entry.method || !/^(utools|quickcommand|quickcomposer)\./.test(name))
      continue;
    try {
      const value = name.split(".").reduce((owner, key) => owner?.[key], roots);
      methods[name] = typeof value === "function";
    } catch {
      methods[name] = null;
    }
  }
  return methods;
};
