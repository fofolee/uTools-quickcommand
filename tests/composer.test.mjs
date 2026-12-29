import assert from "node:assert/strict";
import { importScript as parseCode } from "../src/js/composer/core/importScript.js";
import { compile as generateFlowsCode } from "../src/js/composer/core/compile.js";
import { otherCommands } from "../src/js/composer/commands/otherCommands.js";
import { notifyCommands } from "../src/js/composer/commands/notifyCommands.js";
import lodash from "lodash";
globalThis.window = { lodashM: lodash };
const find = (value) =>
  [...otherCommands.commands, ...notifyCommands.commands].find(
    (c) => c.value === value
  );
const parse = (s) => parseCode(s, find);
const flows = parse(
  'if(a){await quickcommand.asyncSleep(100)}else{console.log("a")} unknown(1)'
);
const cmds = flows[0].nodes;
assert.deepEqual(
  cmds.map((n) => n.kind),
  ["branch", "code"]
);
assert.equal(cmds[0].sections[0].nodes[0].op, "quickcommand.asyncSleep");
assert.equal(cmds[0].sections[1].nodes[0].input.value, "a");
const code = generateFlowsCode(flows);
assert.equal(parseCode(code, find, flows), flows);
assert.equal(parse(code)[0].nodes.length, 2);
assert.throws(() => parse("if ("));
assert.equal(
  parse("function other(x){console.log(x)}; function main(){other(1)};main()")
    .length,
  2
);
assert.equal(parse("let a=1; a++;")[0].locals[0].symbol, "a");
console.log("编排转换与画布测试通过");
import {
  appendAction,
  buildSteps,
  suggest,
} from "../src/js/composer/recording/steps.js";
const browserFlow = parse(
  'let inputText="a"; await utools.ubrowser.goto("https://example.org").wait("#q").value("#q",inputText).click("#submit").run()'
)[0];
assert.equal(browserFlow.nodes[0].op, "ubrowser");
assert.equal(browserFlow.nodes[0].settings.argvs.operations[1].key, "setValue");
assert.equal(
  browserFlow.nodes[0].settings.argvs.operations[1].args[1].isString,
  false
);
const recordingContext = {
  commands: [],
  customVariables: browserFlow.locals.map((p) => ({ name: p.symbol })),
};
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
  recordingContext,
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
const desktop = buildSteps(actions, "", recordingContext, find);
assert.equal(desktop.commands[0].argvs[0], "DoubleClick");
assert.equal(desktop.commands[1].argvs[0], 1000);
for (const cmd of desktop.commands) {
  assert.equal(parse(cmd.code)[0].nodes[0].op, cmd.value);
}
console.log("录制动作转换与参数化测试通过");
const positioned = parse(
  'console.log("first");await quickcommand.asyncSleep(500)'
);
positioned[0].nodes[0].position = { x: -110, y: 42 };
positioned[0].nodes[1].position = { x: 212, y: 60 };
const changed = parseCode(
  generateFlowsCode(positioned).replace("500", "750"),
  find,
  positioned
);
assert.deepEqual(changed[0].nodes[0].position, positioned[0].nodes[0].position);
assert.deepEqual(changed[0].nodes[1].position, { x: 212, y: 60 });
assert.equal(changed[0].nodes[1].inputs[0].value, 750);
for (const [value, source] of Object.entries({
  range: "for(let i=0;i<=9;i+=1){console.log(i)}",
  array: "for(let [i,v] of list.entries()){console.log(v)}",
  object: "for(const k in obj){const v=obj[k];console.log(v)}",
  guard:
    "try{console.log(1)}catch(err){console.log(err)}finally{console.log(2)}",
  switch: "switch(x){case 1:console.log(x);break;default:console.log(2)}",
})) {
  const parsed = parse(source);
  assert.equal(parsed[0].nodes[0].mode || parsed[0].nodes[0].kind, value);
  assert.equal(
    parse(generateFlowsCode(parsed))[0].nodes.length,
    parsed[0].nodes.length
  );
}
assert.equal(parse("for(;;)break;")[0].nodes[0].kind, "code");
const short = await suggest(actions, async () => ({
  success: true,
  result: '{"remove":[],"skipWait":[1]}',
}));
assert.equal(buildSteps(short, "", recordingContext, find).commands.length, 2);
const guarded = parse(
  "try{console.log(1)}catch(e){console.log(e)}finally{console.log(2)}"
)[0];
assert.deepEqual(
  guarded.nodes[0].sections.map((s) => s.role),
  ["try", "catch", "finally"]
);
const withResult = parse(
  "let result = await quickcommand.asyncSleep(20); console.log(result)"
);
assert.equal(withResult[0].nodes[0].output.symbol, "result");
assert.match(
  generateFlowsCode(withResult),
  /result = await quickcommand.asyncSleep\(20\)/
);
