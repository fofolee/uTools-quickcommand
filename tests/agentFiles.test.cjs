const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const assert = require("node:assert/strict");
const { createAgentFiles } = require("../plugin/lib/ai/agentFiles");
const { artifacts } = require("../plugin/lib/ai/agentRuntime");
const { storedHistory } = require("../src/js/aiConversationUtils");
const cache = require("../src/js/ai/localAgent");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "qc-storage-"));
let now = Date.now();
const agent = path.join(root, "agent");
const open = () => createAgentFiles(agent, () => now);
const store = open();
global.window = { qcAgentFiles: store, dispatchEvent() {} };
global.CustomEvent = class {};
global.localStorage = Object.assign(
  Object.create({
    getItem(k) {
      return this[k] ?? null;
    },
    removeItem(k) {
      delete this[k];
    },
  }),
  {}
);
try {
  const id = "../对话/%/A",
    other = "../对话/%/a";
  const cmd = { program: "html", cmd: "⭐".repeat(15000) };
  const canvas = { flows: [{ name: "旧画布" }], history: [[]] };
  localStorage["qc_canvas_draft:" + id] = JSON.stringify(canvas);
  localStorage["qc_script_draft:" + id] = JSON.stringify(cmd);
  cache.maintain();
  assert.equal(Object.keys(localStorage).length, 0);
  assert.deepEqual(store.read("drafts", id, "script"), cmd);
  assert.deepEqual(store.read("drafts", id, "canvas"), canvas);
  assert.equal(
    cache.usage().drafts.bytes,
    Buffer.byteLength(JSON.stringify(cmd)) +
      Buffer.byteLength(JSON.stringify(canvas))
  );
  assert.throws(() => store.write("../", id, "script", {}));
  assert.throws(() => store.write("drafts", id, "../abc", {}));
  assert.throws(() => store.drop(undefined));
  assert.throws(() => store.clear(["../"]));
  assert.throws(() => store.write("drafts", id, "script", { a: 1n }));
  assert.deepEqual(store.read("drafts", id, "script"), cmd);
  const a = artifacts(cache.artifacts(id));
  const data = "x".repeat(14000) + "分页读取";
  const ref = a.store("qc_run_command", data);
  assert(ref.persisted);
  window.qcAgentFiles = open();
  const b = artifacts(cache.artifacts(id));
  assert.equal(b.read({}).files[0].id, ref.id);
  assert(b.read({ id: ref.id, query: "分页读取" }).text.includes("分页读取"));
  assert.throws(() => artifacts(cache.artifacts(other)).read({ id: ref.id }));
  const task = {
    plan: [{ title: "生成页面", status: "active" }],
    stats: { requests: 1, trace: [{ name: "模型", ms: 321 }] },
  };
  const owner = { role: "user", content: "请求", turnKey: "turn01", task };
  cache.checkpoint(id, owner);
  const recovered = cache.restore(id, [{ role: "user", turnKey: "turn01" }]);
  assert.equal(recovered[0].task.status, "stopped");
  assert.deepEqual(recovered[0].task.stats.trace, task.stats.trace);
  assert(!cache.restore(id, [{ role: "user", turnKey: "next" }])[0].task);
  const clean = cache.archive(
    id,
    [
      owner,
      {
        role: "tool",
        status: "success",
        toolName: "write_code",
        args: { code: "secret" },
      },
    ],
    storedHistory,
    () => "detail"
  );
  assert(!JSON.stringify(clean).includes("secret"));
  assert.deepEqual(clean[0].task.stats.trace, []);
  assert.equal(
    cache.restore(id, structuredClone(clean))[1].args.code,
    "secret"
  );
  cache.copy(id, other);
  cache.drop(id);
  for (const group of ["drafts", "traces", "artifacts", "checkpoints"]) {
    assert.equal(store.list(group, id).length, 0);
    assert(store.list(group, other).length > 0);
  }
  now += 8 * 86400000;
  store.prune();
  assert.equal(cache.usage().artifacts.count, 0);
  assert.equal(cache.usage().traces.count, 2);
  now += 23 * 86400000;
  store.prune();
  assert.equal(cache.usage().traces.count, 0);
  assert.equal(cache.usage().drafts.count, 2);
  assert.equal(cache.usage().checkpoints.count, 1);
  assert.deepEqual(cache.restore(other, clean)[0].task.stats.trace, []);
  cache.finish(other, "turn01");
  assert.equal(cache.usage().checkpoints.count, 0);
  cache.clear(["drafts"]);
  assert.equal(cache.usage().drafts.bytes, 0);
  localStorage["qc_script_draft:" + id] = JSON.stringify(cmd);
  window.qcAgentFiles = {
    ...store,
    write() {
      throw Error("simulated disk full");
    },
  };
  const warn = console.warn;
  try {
    console.warn = () => {};
    assert.deepEqual(cache.loadDraft("script", id), cmd);
  } finally {
    console.warn = warn;
  }
  assert(localStorage["qc_script_draft:" + id]);
  cache.drop(id);
  assert(!localStorage["qc_script_draft:" + id]);
  console.log(
    "AI 文件存储、旧草稿迁移、跨轮读取、清理隔离、过期与写入失败回退通过"
  );
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
