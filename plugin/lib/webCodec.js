// Tagged values keep user objects separate from protocol messages.
function codec({ reference, restore }) {
  function encode(value, seen = new Map()) {
    if (value === undefined) return ["undefined"];
    if (typeof value === "bigint") return ["bigint", String(value)];
    if (typeof value === "number" && !Number.isFinite(value))
      return ["number", String(value)];
    if (value === null || !["object", "function"].includes(typeof value))
      return value;
    if (seen.has(value)) return ["back", seen.get(value)];
    if (value instanceof Date) return ["date", value.toISOString()];
    if (value instanceof RegExp) return ["regexp", value.source, value.flags];
    if (value instanceof Uint8Array || value instanceof ArrayBuffer)
      return ["bytes", Buffer.from(value).toString("base64")];
    const ref = reference(value);
    if (ref) return ref;
    const id = seen.size;
    seen.set(value, id);
    if (Array.isArray(value))
      return ["list", id, value.map((v) => encode(v, seen))];
    return [
      "record",
      id,
      Object.entries(value).map(([key, v]) => [key, encode(v, seen)]),
    ];
  }
  function decode(value, seen = new Map()) {
    if (!Array.isArray(value)) return value;
    const [tag, id, data] = value;
    switch (tag) {
      case "undefined":
        return undefined;
      case "bigint":
        return BigInt(id);
      case "number":
        return Number(id);
      case "date":
        return new Date(id);
      case "regexp":
        return new RegExp(id, data);
      case "bytes":
        return Buffer.from(id, "base64");
      case "back":
        return seen.get(id);
      case "list": {
        const result = [];
        seen.set(id, result);
        for (const item of data) result.push(decode(item, seen));
        return result;
      }
      case "record": {
        const result = {};
        seen.set(id, result);
        for (const [key, item] of data)
          Object.defineProperty(result, key, {
            value: decode(item, seen),
            writable: true,
            enumerable: true,
            configurable: true,
          });
        return result;
      }
      default:
        return restore(value);
    }
  }
  return { encode, decode };
}
module.exports = codec;
