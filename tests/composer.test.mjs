import assert from "node:assert/strict";
import { parseCode } from "../src/js/composer/parseCode.js";
import { generateFlowsCode } from "../src/js/composer/generateCode.js";
import { graph, connect } from "../src/js/composer/graph.js";
import { controlCommands } from "../src/js/composer/commands/controlCommands.js";
import { otherCommands } from "../src/js/composer/commands/otherCommands.js";
import { notifyCommands } from "../src/js/composer/commands/notifyCommands.js";
import lodash from "lodash";
globalThis.window = { lodashM: lodash };
const find = (value) =>
  [
    ...controlCommands.commands,
    ...otherCommands.commands,
    ...notifyCommands.commands,
  ].find((c) => c.value === value);
const parse = (s) => parseCode(s, find);
const flows = parse(
  'if(a){await quickcommand.asyncSleep(100)}else{console.log("a")} unknown(1)'
);
const cmds = flows[0].commands;
assert.deepEqual(
  cmds.map((c) => c.commandType || c.value),
  ["if", "quickcommand.asyncSleep", "else", "console.log", "end", "injectJs"]
);
assert.equal(cmds[3].argvs[0].value, "a");
assert.equal(graph(cmds).edges.length, 6);
assert.equal(connect(cmds, 1, 0), cmds);
assert.equal(connect(cmds, 5, 0)[0], cmds[5]);
cmds[0].isCollapsed = true;
assert.equal(graph(cmds).nodes.length, 2);
const code = generateFlowsCode(flows);
assert.equal(parseCode(code, find, flows), flows);
assert.equal(parse(code)[0].commands.length, 6);
assert.throws(() => parse("if ("));
assert.equal(
  parse("function other(x){console.log(x)}; function main(){other(1)};main()")
    .length,
  2
);
assert.equal(parse("let a=1; a++;")[0].customVariables[0].name, "a");
console.log("编排转换与画布测试通过");
import {
  appendAction,
  buildSteps,
  suggest,
} from "../src/js/composer/recording/steps.js";
const browserFlow = parse(
  'let inputText="a"; await utools.ubrowser.goto("https://example.org").wait("#q").value("#q",inputText).click("#submit").run()'
)[0];
assert.equal(browserFlow.commands[0].value, "ubrowser");
assert.equal(browserFlow.commands[0].argvs.operations[1].key, "setValue");
assert.equal(
  browserFlow.commands[0].argvs.operations[1].args[1].isString,
  false
);
const events = [];
for (const value of ["a", "sensitive test string"]) {
  appendAction(events, {
    kind: "value",
    value,
    selector: "#private",
    parameter: "inputText",
  });
}
assert.equal(events.length, 1);
const plan = await suggest(events, async ({ prompt }) => {
  assert(!prompt.includes("private") && !prompt.includes("sensitive"));
  return {
    success: true,
    result: '{"remove":[],"names":{"0":"input;throw Error()"}}',
  };
});
const result = buildSteps(
  plan,
  "https://example.org",
  browserFlow,
  find,
  () => {}
);
assert.equal(result.variables[0].name, "inputText2");
const actions = [];
for (const time of [5, 105])
  appendAction(actions, { kind: "mouse", x: 20, y: 10, button: "Click", time });
appendAction(actions, {
  kind: "key",
  key: "v",
  mods: ["control"],
  time: 22000,
});
const desktop = buildSteps(actions, "", browserFlow, find);
assert.equal(desktop.commands[0].argvs[0], "DoubleClick");
assert.equal(desktop.commands[1].argvs[0], 1000);
for (const cmd of desktop.commands) {
  assert.equal(parse(cmd.code)[0].commands[0].value, cmd.value);
}
console.log("录制动作转换与参数化测试通过");
const positioned = parse(
  'console.log("first");await quickcommand.asyncSleep(500)'
);
positioned[0].commands[0].position = { x: -110, y: 42 };
positioned[0].commands[1].position = { x: 212, y: 60 };
const changed = parseCode(
  generateFlowsCode(positioned).replace("500", "750"),
  find,
  positioned
);
assert.equal(changed[0].commands[0], positioned[0].commands[0]);
assert.deepEqual(changed[0].commands[1].position, { x: 212, y: 60 });
assert.equal(changed[0].commands[1].argvs[0], 750);
