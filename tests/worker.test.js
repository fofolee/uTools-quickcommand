const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createRunContext } = require("../plugin/lib/run");
const { observeResources } = require("../plugin/lib/worker/resources");
const { createWindows } = require("../plugin/lib/worker/windows");
const { channel, encode } = require("../plugin/lib/worker/protocol");
const { hostBridge, workerBridge } = require("../plugin/lib/worker/bridge");

test("only the expected renderer can publish events; preserve proxy data, cycles and buffers", () => {
  const ipc = new EventEmitter();
  const received = [];
  const connection = channel(ipc, 52, "run", (type, data) =>
    received.push([type, data])
  );
  const data = new Proxy({ value: 3n, buffer: Buffer.from("ok") }, {});
  data.ref = data;
  const bytes = encode(data);
  ipc.emit("qc-run-run", { senderId: 12 }, "log", bytes);
  ipc.emit("qc-run-run", { senderId: 52 }, "log", bytes);
  connection.close();
  ipc.emit("qc-run-run", { senderId: 52 }, "log", bytes);
  assert.equal(received.length, 1);
  const v = received[0][1];
  assert.equal(v.ref, v);
  assert.equal(v.value, 3n);
  assert.equal(v.buffer.toString(), "ok");
});

test("only untouched preloads can be reused; stopped windows cannot return to the pool", (t) => {
  const previous = global.window;
  let pagehide;
  global.window = {
    addEventListener(event, listener) {
      pagehide = listener;
    },
  };
  t.after(() => {
    pagehide();
    global.window = previous;
  });
  const slots = [];
  const pool = createWindows({
    createBrowserWindow(file, opts) {
      assert.equal(opts.show, false);
      assert.equal(opts.webPreferences.preload, "lib/worker/preload.js");
      let gone = false;
      const w = {
        isDestroyed: () => gone,
        destroy() {
          gone = true;
        },
        webContents: { getOSProcessId: () => process.pid },
      };
      slots.push(w);
      return w;
    },
  });
  const a = pool.take();
  pool.release(a);
  const b = pool.take();
  pool.prepare();
  assert.equal(slots.length, 3);
  pool.release(b, true);
  const c = pool.take();
  assert.equal(c, slots[2]);
  assert.ok(a.isDestroyed() && b.isDestroyed());
  pagehide();
  assert.ok(c.isDestroyed());
});

test("UI callbacks round-trip and stopping one command cannot close a different command's dialog", async (t) => {
  const previous = global.window;
  t.after(() => {
    global.window = previous;
  });
  let dismiss = 0,
    click;
  global.window = {
    quickcommand: {
      showWaitButton(fn) {
        click = fn;
      },
      closeWaitButton() {},
      showInputBox: () => new Promise(() => {}),
    },
    closeCommandDialog() {
      dismiss++;
    },
  };
  const ctx = createRunContext(),
    other = createRunContext();
  const bridge = hostBridge({}, ctx, (_, msg) => client.reply(msg));
  const client = workerBridge((_, request) => bridge.request(request), ctx, {
    methods: [],
  });
  let calls = 0;
  client.quickcommand.showWaitButton(() => calls++);
  click();
  assert.equal(calls, 1);
  client.quickcommand.showInputBox([]);
  hostBridge({}, other, () => {}).release();
  assert.equal(dismiss, 0);
  ctx.abort();
  bridge.release();
  click();
  assert.equal(calls, 1);
  assert.equal(dismiss, 1);
  await assert.rejects(
    hostBridge({}, other, () => {}).request({
      id: 1,
      method: "createBrowserWindow",
      args: [],
    })
  );
});

test("native request stays active through an unreferenced socket and a nested file read", async (t) => {
  const net = require("node:net");
  const server = net.createServer((socket) =>
    setTimeout(() => socket.end("ok"), 180)
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const ctx = createRunContext({}, { onIdleCheck: () => ctx.finish() });
  const timeout = setTimeout(() => ctx.abort("timeout"), 3000);
  t.after(() => clearTimeout(timeout));
  const check = observeResources(ctx);
  let done = false;
  const socket = net.connect(server.address().port, "127.0.0.1").unref();
  socket.on("data", () =>
    require("node:fs").readFile(__filename, (err, data) => {
      done = !err && !!data.length;
    })
  );
  new Promise(() => {});
  check();
  await ctx.waitForIdle();
  assert.equal(done, true);
  assert.equal(ctx.status, "success");
});
