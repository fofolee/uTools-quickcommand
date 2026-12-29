import codec from "../../../plugin/lib/webBridge/codec";
// Legacy synchronous APIs have to return before the caller's next statement.
// Promise settlement and callback notifications never block the renderer.
export function connect(call, sync) {
  const key = crypto.randomUUID();
  const refs = new WeakMap(),
    objects = new Map(),
    callbacks = new Map(),
    callbackIds = new WeakMap();
  let polling = false,
    closed = false;
  async function poll() {
    if (polling || closed) return;
    polling = true;
    try {
      const items = await call("objects.poll", key);
      for (const [id, args] of items)
        queueMicrotask(() => callbacks.get(id)?.(...decode(args)));
    } catch (e) {
      console.warn(e);
      closed = true;
    } finally {
      polling = false;
      if (!closed) setTimeout(poll, 100);
    }
  }
  const { encode, decode } = codec({
    reference(v) {
      if (refs.has(v)) return ["handle", refs.get(v)];
      if (typeof v === "function") {
        if (!callbackIds.has(v)) {
          const id = callbacks.size + 1;
          callbacks.set(id, v);
          callbackIds.set(v, id);
          if (id === 1) setTimeout(poll, 0);
        }
        return ["callback", callbackIds.get(v)];
      }
    },
    restore([type, id, entries]) {
      if (type === "promise") return call("objects.wait", key, id).then(decode);
      if (objects.has(id)) return objects.get(id);
      const access = (name, args) =>
        decode(sync("objects.access", key, id, name, args && encode(args)));
      let obj;
      if (type === "function") obj = (...args) => access(null, args);
      else if (type === "object") {
        obj = {};
        for (const [name, kind] of entries) {
          if (kind === "method") obj[name] = (...args) => access(name, args);
          else
            Object.defineProperty(obj, name, {
              enumerable: true,
              configurable: true,
              get: () => access(name),
            });
        }
      } else throw Error("无效远程引用");
      refs.set(obj, id);
      objects.set(id, obj);
      return obj;
    },
  });
  window.addEventListener(
    "pagehide",
    () => {
      closed = true;
      call("objects.close", key).catch(() => {});
    },
    { once: true }
  );
  return Object.fromEntries(
    sync("objects.roots", key).map(([name, obj]) => [name, decode(obj)])
  );
}
