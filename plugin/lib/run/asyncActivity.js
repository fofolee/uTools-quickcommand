// One hook for the renderer. Only resources created in a command's async
// scope contribute to its log. Never close a handle or hold its owner alive.
let scope;
const owners = new Map();
const activities = new WeakMap();
const relevant = /^(FSREQ|FILEHANDLECLOSEREQ|FSEVENT|STATWATCHER|GETADDRINFO|GETNAMEINFO|QUERYWRAP|TCP|UDP|HTTP|TLSWRAP|SHUTDOWNWRAP|WRITEWRAP|WORKER$)/;

function current() {
  return scope?.getStore()?.deref();
}

// Wake a deferred snapshot on resource completion. Never run logging or
// application callbacks inside a hook, or poll long-running commands.
function wake(state) {
  if (!state?.retry) return;
  const retry = state.retry;
  state.retry = null;
  outside(() => queueMicrotask(retry));
}

const callbacks = {
  init(id, type, trigger, resource) {
    // Exceptions escaping an async hook are fatal in Node.
    try {
      const state = activities.get(current());
      if (!state) return;
      const timer = type === "Timeout" || type === "Immediate";
      if (!timer && !relevant.test(type)) return;
      const ref = timer || type === "TCPWRAP" ? new WeakRef(resource) : null;
      state.active.set(id, { timer, ref });
      owners.set(id, state.ref);
      if (type === "HTTPCLIENTREQUEST") {
        // A pooled connection can outlive the request that opened it.
        const socket = resource.req?.socket;
        if (socket?._handle) {
          const handle = socket._handle;
          const owner = state.ref;
          socket.once("free", () => {
            const activity = owner.deref();
            activity?.idle.add(handle);
            wake(activity);
          });
        }
      }
    } catch {}
  },
  destroy(id) {
    const owner = owners.get(id);
    if (!owner) return;
    owners.delete(id);
    const state = owner.deref();
    state?.active.delete(id);
    wake(state);
  },
};

// Browser preview has no Node runtime. Observation is optional.
function install(load) {
  if (scope || !load) return;
  try {
    const { AsyncLocalStorage, createHook } = load("async_hooks");
    const storage = new AsyncLocalStorage();
    createHook(callbacks).enable();
    scope = storage;
  } catch {}
}

function run(ctx, fn) {
  if (!scope) return fn();
  if (!activities.has(ctx)) {
    const state = { active: new Map(), idle: new WeakSet() };
    state.ref = new WeakRef(state);
    activities.set(ctx, state);
  }
  return scope.run(new WeakRef(ctx), fn);
}

function outside(fn) {
  return scope ? scope.exit(fn) : fn();
}

// Only postpone an automatic log snapshot. Explicit completion, cancellation,
// expression results and waitForIdle() never depend on these heuristics.
function deferLog(ctx, retry) {
  const state = activities.get(ctx);
  if (!state) return false;
  for (const { timer, ref } of state.active.values()) {
    const handle = ref?.deref();
    if (timer) {
      try {
        if (!handle?.hasRef()) continue;
      } catch {
        continue;
      }
    }
    if (state.idle.has(handle)) continue;
    state.retry = retry;
    return true;
  }
  return false;
}

module.exports = { install, current, run, outside, deferLog };
