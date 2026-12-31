// Exercise real cache I/O and interprocess locking, substituting only Windows processes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const cp = require("node:child_process");
const execFile = require("node:util").promisify(cp.execFile);
const script = require.resolve("../plugin/lib/csharp");
const load = require("node:module").createRequire(script);

function adapter(dir) {
  const mod = { exports: {} };
  const runner = {
    execFile(compiler, args, { cwd }, callback) {
      assert.equal(path.basename(compiler), "csc.exe");
      const source = args.at(-1);
      const output = args.find((a) => a.startsWith("/out:")).slice(5);
      const text = fs.readFileSync(path.join(cwd, source), "utf8");
      fs.appendFileSync(path.join(dir, "calls"), source + "\n");
      fs.writeFileSync(path.join(cwd, output), text, { mode: 0o700 });
      setTimeout(
        () => callback(text === "invalid" ? Error("syntax error") : null),
        100
      );
    },
    spawn(file) {
      assert.match(path.basename(file), /^window-[0-9a-f]{24}\.exe$/);
      return cp.spawn(process.execPath, ["-e", "process.stdout.write('ok')"]);
    },
  };
  vm.runInNewContext(fs.readFileSync(script, "utf8"), {
    module: mod,
    __dirname: dir,
    Buffer,
    process: { platform: "win32", arch: "x64", env: { WINDIR: dir } },
    window: { utools: { isDev: () => true } },
    require(name) {
      if (name === "child_process") return runner;
      if (name === "../files/paths")
        return {
          getQuickcommandDataDir(sub) {
            assert.equal(sub, "csharp");
            const root = path.join(dir, sub);
            fs.mkdirSync(root, { recursive: true });
            return root;
          },
        };
      return load(name);
    },
  });
  return mod.exports;
}

if (require.main === module && process.argv[2] === "worker") {
  adapter(process.argv[3])
    .getCsharpFeatureExe("window")
    .then((file) => process.stdout.write(file));
} else {
  require("node:test").test("录制器兼容仅安装 .NET 3.5 的系统", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-net35-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const framework = path.join(dir, "Microsoft.NET", "Framework64");
    for (const name of [
      "v3.5/csc.exe",
      "v2.0.50727/System.Drawing.dll",
      "v2.0.50727/System.Windows.Forms.dll",
      "v3.0/WPF/UIAutomationClient.dll",
      "v3.0/WPF/UIAutomationTypes.dll",
      "v3.0/WPF/WindowsBase.dll",
    ]) {
      const file = path.join(framework, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "");
    }
    fs.copyFileSync(
      path.join(path.dirname(script), "recorder.cs"),
      path.join(dir, "recorder.cs")
    );
    const { inspect, getCsharpFeatureExe } = adapter(dir);
    assert.equal(inspect().compiler, "v3.5");
    assert.equal(inspect().features.recorder.issue, "");
    await getCsharpFeatureExe("recorder");
    assert.equal(inspect().features.recorder.cached, true);
  });
  require("node:test").test(
    "C# 分模块缓存、开发模式复用、并发编译、更新和失败清理",
    async (t) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc csharp 测试-"));
      t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
      const compiler = path.join(
        dir,
        "Microsoft.NET",
        "Framework64",
        "v4.0.30319",
        "csc.exe"
      );
      fs.mkdirSync(path.dirname(compiler), { recursive: true });
      fs.writeFileSync(compiler, "");
      const source = path.join(dir, "window.cs");
      fs.writeFileSync(source, "first");
      fs.writeFileSync(path.join(dir, "process.cs"), "other");
      const calls = () =>
        fs.readFileSync(path.join(dir, "calls"), "utf8").trim().split("\n");
      const {
        getCsharpFeatureExe: get,
        runCsharpFeature: run,
        inspect,
      } = adapter(dir);
      const paths = await Promise.all(
        Array.from(
          { length: 3 },
          async () =>
            (
              await execFile(process.execPath, [__filename, "worker", dir])
            ).stdout
        )
      );
      assert.equal(new Set(paths).size, 1);
      const first = paths[0],
        root = path.dirname(first);
      assert.equal(root, path.join(dir, "csharp"));
      assert.deepEqual(calls(), ["window.cs"]);
      assert.equal(inspect().features.window.cached, true);
      assert.equal(await run("window"), "ok");
      assert.equal(await run("window"), "ok");
      fs.unlinkSync(compiler);
      assert.equal(await get("window"), first);
      assert.equal(inspect().compiler, false);
      fs.writeFileSync(compiler, "");
      const other = await get("process");
      assert.deepEqual(calls(), ["window.cs", "process.cs"]);
      fs.writeFileSync(source, "second");
      assert.equal(inspect().features.window.cached, false);
      const second = await get("window");
      assert.notEqual(first, second);
      assert.equal(fs.readFileSync(first, "utf8"), "first");
      const stale = new Date(Date.now() - 8 * 86400000);
      for (const file of [other, first]) fs.utimesSync(file, stale, stale);
      fs.writeFileSync(source, "invalid");
      await assert.rejects(get("window"), /syntax error/);
      assert.equal(inspect().features.window.cached, false);
      fs.writeFileSync(source, "third");
      const third = await get("window");
      assert.equal(await get("process"), other);
      assert.deepEqual(
        fs.readdirSync(root).sort(),
        [other, second, third].map((f) => path.basename(f)).sort()
      );
      await assert.rejects(get("../other"), /未知/);
    }
  );
}
