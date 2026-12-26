const assert = require("node:assert/strict");
const {
  resolveTriggers,
  editableTriggers,
  outputRestriction,
} = require("../src/js/commandRules");

function save(explain, rules) {
  const { triggerByName, cmds } = resolveTriggers({ explain, cmds: rules });
  return { features: { explain, cmds }, triggerByName };
}

const initial = save("旧名称", []);
assert.deepEqual(initial.features.cmds, ["旧名称"]);
const renamed = save("新名称", editableTriggers(initial));
assert.deepEqual(renamed.features.cmds, ["新名称"]);

const custom = save("新名称", [...editableTriggers(renamed), "", "别名"]);
assert.deepEqual(custom.features.cmds, ["别名"]);
assert.deepEqual(save("再次改名", editableTriggers(custom)).features.cmds, [
  "别名",
]);
assert.deepEqual(save("新名称", [" "]), renamed);
assert.deepEqual(editableTriggers(save("同名", ["同名"])), ["同名"]);
assert.deepEqual(editableTriggers({ features: initial.features }), []);
assert.deepEqual(
  editableTriggers({
    features: { explain: "旧名称", cmds: ["旧名称", "别名"] },
  }),
  ["旧名称", "别名"]
);
assert.deepEqual(
  save("处理图片", [{ type: "img", label: "旧名称" }]).features.cmds,
  [{ type: "img", label: "处理图片" }]
);
for (const program of ["quickcommand", "quickcomposer"]) {
  assert.match(outputRestriction(program, false, "terminal"), /插件内/);
}
assert.equal(outputRestriction("shell", false, "terminal"), "");
assert.equal(outputRestriction("python", false, "terminal"), "");
assert.match(outputRestriction("html", false, "terminal"), /HTML/);
assert.match(outputRestriction("shell", true, "terminal"), /推送/);
assert.equal(outputRestriction("shell", true, "text"), "");
const { applyCommandConfigPatch } = require("../src/js/ai/editorCommandUtils");
const cleared = applyCommandConfigPatch(
  { ...custom, program: "quickcommand", output: "text" },
  { match_rules: [] }
);
assert.deepEqual(resolveTriggers(cleared.command.features).cmds, ["新名称"]);
console.log("命令触发与输出限制测试通过");
