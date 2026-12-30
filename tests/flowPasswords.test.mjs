import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import lodash from "lodash";
import { createRequire } from "node:module";
import runner from "../plugin/lib/run/sandboxRunner.js";
import runtime from "../plugin/lib/run/runContext.js";
import storage from "../plugin/lib/recorder/passwords.js";
import { buildSteps } from "../src/js/composer/recording/steps.js";
import { generateUBrowserCode } from "../src/js/composer/generateUBrowserCode.js";
import {
  shareCommand,
  passwordContext,
} from "../src/js/composer/core/passwords.js";
import { upgrade } from "../src/js/composer/core/legacy.js";
import { compile } from "../src/js/composer/core/compile.js";
import { importScript } from "../src/js/composer/core/importScript.js";
import { editorRun } from "../src/js/composer/core/trace.js";
import { createTrace } from "../src/js/composer/canvas/useTrace.js";
createRequire(new URL("../plugin/main.js", import.meta.url))("ses");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-test-local-"));
const fixture = {
  getPluginLocalDataPath: () => dir,
  localEncrypt: (value) => Buffer.from("test:" + value),
  localDecrypt: (data) => data.subarray(5),
};
const vault = storage.createVault(fixture);
globalThis.window = { lodashM: lodash, qcFlowPasswords: vault };
const testValue = "示例🔑test-22";
try {
  for (const url of ["", "https://example.test/"]) {
    const lookup = (value) => ({
      value,
      label: "输入",
      asyncMode: url ? "await" : undefined,
    });
    const { commands, variables } = buildSteps(
      [{ kind: "manual", selector: "#pw" }],
      url,
      { commands: [], customVariables: [] },
      lookup,
      generateUBrowserCode
    );
    const flows = upgrade([{ commands, customVariables: variables }], lookup);
    const command = { program: "quickcomposer", flows };
    const slot = flows[0].locals[0];
    assert(slot.password);
    assert(!slot.initial);
    slot.label = "改名后";
    const code = compile(flows);
    assert(!code.includes(slot.id));
    assert(importScript(code, lookup)[0].locals[0].password);
    const values = [];
    const utools = {
      hideMainWindowTypeString(value) {
        values.push(value);
      },
      ubrowser: {
        goto() {
          return this;
        },
        wait() {
          return this;
        },
        value(selector, value) {
          assert.equal(selector, "#pw");
          values.push(value);
          return this;
        },
        run() {
          return true;
        },
      },
    };
    async function replay(cmd) {
      return vm.runInNewContext(compile(cmd.flows), {
        utools,
        ...passwordContext(cmd),
      });
    }
    await assert.rejects(replay(command), /设置本机密码/);
    assert.equal(values.length, 0);
    const preview = vault.context(flows, new Map([[slot.id, testValue]]));
    assert.equal(preview.__qcPassword("main.password1"), testValue);
    assert.equal(preview.__qcMask(testValue), "〈已隐藏〉");
    assert(!vault.has(slot.id));
    vault.save([[slot.id, testValue]]);
    assert(vault.has(slot.id));
    window.qcFlowPasswords = storage.createVault(fixture);
    assert.equal(passwordContext(command).__qcMask("normal"), "normal");
    const ctx = passwordContext(command);
    await vm.runInNewContext(code, { utools, ...ctx });
    assert.equal(ctx.__qcMask(testValue), "〈已隐藏〉");
    assert.throws(() => ctx.__qcPassword("other.password1"), /未声明/);
    assert.deepEqual(values, [testValue]);
    const log = runtime.createRunContext({
      program: "quickcomposer",
      name: "密码日志测试",
    });
    const output = [];
    runner.runSandboxCode({
      code: 'const p=__qcPassword("main.password1"); console.log(p,{nested:p}); throw Error("测试"+p)',
      sandboxBase: {},
      baseQuickcommand: {},
      addVars: passwordContext(command),
      runContext: log,
      callback: (...args) => output.push(args),
    });
    assert.match(JSON.stringify(output), /已隐藏/);
    assert(!JSON.stringify([output, log.getDetail()]).includes(testValue));
    for (const mode of ["run", "test", "until"]) {
      const trace = createTrace();
      const draft = trace.prepare(
        structuredClone(command),
        mode,
        "main",
        flows[0].nodes[0].id,
        [slot],
        []
      );
      const run = draft[editorRun];
      await vm.runInNewContext(run.code, {
        utools,
        ...passwordContext(draft),
        ...run.start(),
      });
      assert(!JSON.stringify([...trace.records]).includes(testValue));
      assert.equal(trace.values.get(slot.id), "〈已隐藏〉");
    }
    assert.equal(values.length, 4);
    const shared = shareCommand(command);
    assert(!JSON.stringify(shared).includes(slot.id));
    assert(!JSON.stringify(command).includes(testValue));
    assert(
      !JSON.stringify(command).includes(
        Buffer.from("test:" + testValue).toString("base64")
      )
    );
    assert.equal(compile(shared.flows), code);
    await assert.rejects(replay(shared), /设置本机密码/);
    vault.save([[slot.id, "updated"]]);
    await replay(command);
    assert.equal(values.at(-1), "updated");
    vault.save([[slot.id, null]]);
    await assert.rejects(replay(command), /设置本机密码/);
  }
  assert.throws(
    () => storage.createVault({}).save([["abc", testValue]]),
    /本地加解密/
  );
  const commandWith = (id) => ({
    flows: [{ locals: [] }, { locals: [{ id, password: true }] }],
  });
  const ids = ["saved", "standalone", "current", "orphan"];
  vault.save(ids.map((key) => [key, testValue]));
  fixture.db = {
    get: (key) =>
      key === "cfg_composerHistory"
        ? { data: commandWith("standalone") }
        : null,
    allDocs: () => null,
  };
  vault.prune();
  assert(ids.every(vault.has));
  fixture.db.allDocs = () => [{ data: commandWith("saved") }];
  vault.prune(commandWith("current"));
  assert.deepEqual(ids.map(vault.has), [true, true, true, false]);
  fixture.db.allDocs = () => [];
  vault.prune();
  assert.deepEqual(ids.map(vault.has), [false, true, false, false]);
  console.log("桌面与 uBrowser 密码变量、调试脱敏、分享隔离和本机更新通过");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
