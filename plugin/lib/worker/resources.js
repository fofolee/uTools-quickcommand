// There is exactly one command per renderer. Native resources created from a
// DOM callback have no async parent, so observe the whole execution window.
const { createHook } = require("async_hooks");
const timers = require("timers");
const resourceType =
  /^(FSREQ|FILEHANDLECLOSEREQ|FSEVENT|STATWATCHER|GETADDRINFO|GETNAMEINFO|QUERYWRAP|TCP|UDP|PIPE|HTTP|TLSWRAP|SHUTDOWNWRAP|PROCESSWRAP|WRITEWRAP|WORKER$)/;

function observeResources(ctx) {
  const active = new Map();
  const idleSockets = new WeakSet();
  const token = {};
  let timer,
    quietSince = 0;
  const hook = createHook({
    init(id, type, trigger, resource) {
      if (!resourceType.test(type)) return;
      quietSince = 0;
      active.set(id, type === "TCPWRAP" ? new WeakRef(resource) : null);
      // An HTTP Agent may retain an idle socket. Never infer this just
      // from unref(): an unreferenced user socket can still receive data.
      if (type === "HTTPCLIENTREQUEST") {
        const socket = resource.req?.socket;
        if (socket?._handle) {
          const handle = socket._handle;
          idleSockets.delete(handle);
          socket.once("free", () => idleSockets.add(handle));
        }
      }
    },
    destroy(id) {
      if (active.delete(id)) quietSince = 0;
    },
  });
  const cleanup = () => {
    hook.disable();
    timers.clearTimeout(timer);
    active.clear();
  };
  function check() {
    if (ctx.isFinished) return;
    let busy = false;
    for (const ref of active.values()) {
      if (!ref || !idleSockets.has(ref.deref())) {
        busy = true;
        break;
      }
    }
    if (busy || ctx.hasPendingWork(token)) quietSince = 0;
    else if (!quietSince) quietSince = performance.now();
    else if (performance.now() - quietSince >= 50) {
      cleanup();
      ctx.untrackTimer(token);
      return;
    }
    timer = timers.setTimeout(check, 25);
  }
  ctx.trackTimer(token, cleanup);
  hook.enable();
  return check;
}
module.exports = { observeResources };
