// Test on any OS without installing a toolchain or monitoring the test desktop.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { test } = require("node:test");

function load(file, dir, mocks) {
  const mod = { exports: {} };
  const source = fs.readFileSync(require.resolve(file), "utf8");
  vm.runInNewContext(source, {
    __dirname: dir,
    module: mod,
    setTimeout,
    require: (name) =>
      mocks[name] ||
      require("node:module").createRequire(require.resolve(file))(name),
    process: { platform: "darwin", arch: "arm64", pid: 23, env: {} },
  });
  return mod.exports;
}

test("Swift 编译环境提示、并发复用、源码更新与失败重试", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-swift-"));
  const source = path.join(dir, "main.swift");
  let installed = false,
    builds = 0,
    fail = false;
  async function execute(file, args, opts) {
    if (file.endsWith("osascript")) return { stdout: "true, false, true" };
    if (!installed) throw Error("no developer tools");
    if (file.endsWith("xcode-select")) return { stdout: dir };
    if (args[0] === "--find") return;
    assert.ok(args.includes("-Onone"));
    assert.ok(args.includes("-num-threads"));
    builds++;
    if (fail) throw Error("syntax error");
    fs.writeFileSync(path.join(opts.cwd, "automation"), "fixture", {
      mode: 0o700,
    });
  }
  try {
    fs.writeFileSync(source, "v1");
    const helper = load("../plugin/lib/swift", dir, {
      util: { promisify: () => execute },
      "../files/paths": { getQuickcommandDataDir: () => dir },
    });
    const missing = await helper.inspect();
    assert.equal(missing.compiler, false);
    assert.equal(missing.permissions.input, false);
    assert.equal(missing.permissions.screen, true);
    await assert.rejects(helper.executable(), /xcode-select --install/);
    installed = true;
    assert.equal((await helper.inspect()).features.swift.cached, false);
    assert.equal(builds, 0);
    const other = load("../plugin/lib/swift", dir, {
      util: { promisify: () => execute },
      "../files/paths": { getQuickcommandDataDir: () => dir },
    });
    const [a, b, c] = await Promise.all([
      helper.executable(),
      helper.executable(),
      other.executable(),
    ]);
    assert.equal(a, c);
    installed = false;
    assert.equal(await other.executable(), a);
    installed = true;
    assert.equal(a, b);
    assert.equal(await helper.executable(), a);
    assert.equal(builds, 1);
    fs.writeFileSync(source, "v2");
    fail = true;
    await assert.rejects(helper.executable(), /syntax error/);
    fail = false;
    assert.notEqual(await helper.executable(), a);
    assert.equal(builds, 3);
    assert.ok(!fs.readdirSync(dir).some((name) => name.startsWith(".build-")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("编译期间取消录制不会启动后台进程", async () => {
  let spawned = false,
    ended = 0;
  const recorder = load("../plugin/lib/recorder", __dirname, {
    "../swift": { executable: async () => "fixture" },
    child_process: {
      spawn() {
        spawned = true;
      },
    },
  });
  const stop = recorder.start(
    () => {},
    () => ended++
  );
  stop();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spawned, false);
  assert.equal(ended, 1);
});
