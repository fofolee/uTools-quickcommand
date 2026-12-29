// Never resolve a client supplied property path. A session can only use handles
// issued from its three roots and values returned by those objects.
const codec = require("./webCodec");
const blocked = new Set([
  "prototype",
  "constructor",
  "__proto__",
  "caller",
  "callee",
  "arguments",
  "then",
]);
function channel(roots) {
  const handles = new Map(),
    ids = new WeakMap(),
    callbacks = new Map(),
    events = [];
  let seq = 0;
  function retain(obj) {
    if (!ids.has(obj)) {
      if (handles.size >= 5000) throw Error("代理引用过多，请刷新页面");
      ids.set(obj, ++seq);
      handles.set(seq, obj);
    }
    return ids.get(obj);
  }
  function get(id) {
    if (!handles.has(id)) throw Error("对象引用已失效");
    return handles.get(id);
  }
  function members(obj) {
    const keys = new Set();
    for (
      let p = obj;
      p && p !== Object.prototype && p !== Function.prototype;
      p = Object.getPrototypeOf(p)
    ) {
      for (const key of Object.getOwnPropertyNames(p))
        if (!blocked.has(key) && !key.startsWith("_")) keys.add(key);
    }
    return keys;
  }
  function describe(obj) {
    const entries = [];
    for (const key of members(obj)) {
      let owner = obj;
      while (!Object.hasOwn(owner, key)) owner = Object.getPrototypeOf(owner);
      const d = Object.getOwnPropertyDescriptor(owner, key);
      entries.push([
        key,
        d.get ? "get" : typeof d.value === "function" ? "method" : "property",
      ]);
    }
    return ["object", retain(obj), entries];
  }
  const { encode, decode } = codec({
    reference(value) {
      if (typeof value === "function") return ["function", retain(value)];
      if (value instanceof Promise) {
        const pending = value
          .then((v) => ({ value: encode(v) }))
          .catch((e) => ({ error: String(e?.message || e) }));
        return ["promise", retain(pending)];
      }
      if (Array.isArray(value)) return;
      const proto = Object.getPrototypeOf(value);
      if (
        ids.has(value) ||
        (proto && proto !== Object.prototype) ||
        Object.values(Object.getOwnPropertyDescriptors(value)).some(
          (d) => d.get || typeof d.value === "function"
        )
      )
        return describe(value);
    },
    restore([tag, id]) {
      if (tag === "handle") return get(id);
      if (tag !== "callback") throw Error("未知参数类型");
      if (!callbacks.has(id))
        callbacks.set(id, (...args) => {
          if (events.length >= 512) events.shift();
          events.push([id, encode(args)]);
        });
      return callbacks.get(id);
    },
  });
  return {
    roots: () =>
      Object.entries(roots).map(([name, obj]) => [name, describe(obj)]),
    access(id, key, args) {
      const obj = get(id);
      if (key === null && typeof obj === "function")
        return encode(obj(...decode(args)));
      if (!members(obj).has(key)) throw Error("不可访问此成员");
      const value = obj[key];
      return encode(
        args == null ? value : Reflect.apply(value, obj, decode(args))
      );
    },
    async wait(id) {
      const pending = get(id);
      if (!(pending instanceof Promise)) throw Error("非异步引用");
      const result = await pending;
      handles.delete(id);
      if (result.error) throw Error(result.error);
      return result.value;
    },
    poll: () => events.splice(0),
  };
}
module.exports = function (roots) {
  const clients = new Map();
  return ["roots", "access", "wait", "poll", "close"].map((method) => [
    "objects." + method,
    (key, ...args) => {
      if (typeof key !== "string" || !/^[-a-f0-9]{36}$/.test(key))
        throw Error("无效客户端");
      if (method === "close") return clients.delete(key);
      if (method === "roots") {
        if (clients.size >= 16) clients.delete(clients.keys().next().value);
        clients.set(key, channel(roots));
      }
      if (!clients.has(key)) throw Error("代理会话已失效");
      return clients.get(key)[method](...args);
    },
  ]);
};
