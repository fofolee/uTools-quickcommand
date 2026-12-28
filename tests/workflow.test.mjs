import assert from "node:assert/strict";
import vm from "node:vm";
import { parseCode } from "../src/js/composer/parseCode.js";
import { generateFlowsCode } from "../src/js/composer/generateCode.js";
import { controlCommands } from "../src/js/composer/commands/controlCommands.js";
import { notifyCommands } from "../src/js/composer/commands/notifyCommands.js";
import {
  readFlows,
  writeFlow,
  flatten,
  createStep,
  locate,
  addArm,
  remove,
  move,
  duplicate,
  after,
} from "../src/js/composer/workflow/model.js";
import { layout } from "../src/js/composer/workflow/layout.js";
import { variables } from "../src/js/composer/workflow/variables.js";
const find = (value) =>
  [...controlCommands.commands, ...notifyCommands.commands].find(
    (c) => c.value === value
  );
const parse = (source) => parseCode(source, find);
async function execute(flows) {
  const captured = [];
  const script = generateFlowsCode(flows);
  await vm.runInNewContext(
    script,
    { console: { log: (x) => captured.push(x) } },
    { timeout: 500 }
  );
  return captured;
}
for (const [source, expected] of [
  [
    "let n=3; if(n<1){console.log(0)}else if(n>2){console.log(n)}else{console.log(1)}",
    [3],
  ],
  ["let n=0;while(n<3){n++;console.log(n)}", [1, 2, 3]],
  [
    "for(let i=0;i<=4;i+=1){if(i===2){continue}if(i===4){break}console.log(i)}",
    [0, 1, 3],
  ],
  [
    'for(let [i,item] of ["a","b"].entries()){console.log(item+i)}',
    ["a0", "b1"],
  ],
  ["let obj={k:2};for(const k in obj){const v=obj[k];console.log(v)}", [2]],
  [
    "switch(2){case 1:console.log(1);break;case 2:console.log(2);default:console.log(3)}",
    [2, 3],
  ],
  [
    'try{throw Error("test")}catch(e){console.log(e.message)}finally{console.log(2)}',
    ["test", 2],
  ],
  [
    "function plus(n){return n+1} function main(){console.log(plus(2))}main()",
    [3],
  ],
  [
    "async function double(n){return 2*n} async function main(){console.log(await double(3))}main()",
    [6],
  ],
]) {
  const flows = parse(source);
  const doc = readFlows(flows);
  assert.deepEqual(doc.map(writeFlow), flows);
  assert.deepEqual(await execute(doc), expected);
  assert.deepEqual(await execute(doc.map(writeFlow)), expected);
  const graph = layout(doc[0].steps);
  const ids = new Set(["entry", ...graph.nodes.map((n) => n.action.id)]);
  assert.ok(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target)));
}
const [main] = readFlows(
  parse("if(true){console.log(1)}else{console.log(2)}console.log(result)")
);
const [block, last] = main.steps;
for (const [i, arm] of block.arms.entries()) {
  arm.steps[0].action = {
    id: "op" + i,
    code: "Promise.resolve({x:" + (i + 1) + "})",
    asyncMode: "await",
    outputVariable: { name: "data", details: { x: "result" } },
  };
}
assert.deepEqual(await execute([main]), [1]);
block.action.code = "if(false){";
assert.deepEqual(await execute([main]), [2]);
remove(locate(main.steps, block.arms[1].marker.id));
assert.deepEqual(await execute([main]), [undefined]);
const copied = duplicate(block, structuredClone);
assert.notEqual(copied.action.chainId, block.action.chainId);
assert.equal(copied.action.chainId, copied.join.chainId);
assert.equal(move(main.steps, "op0", block.action.id), false);
assert.equal(move(main.steps, block.action.id, last.action.id), true);
assert.equal(block.arms[0].steps[0], last);
const switchStep = createStep(find("switch"));
assert.equal(
  after([switchStep], locate([switchStep], switchStep.action.id)).list,
  switchStep.arms[1].steps
);
addArm(switchStep, "default");
addArm(switchStep, "case");
assert.equal(switchStep.arms.at(-1).marker.commandType, "default");
assert.equal(flatten([switchStep])[2].code, "case 1:");
const [loop] = parse("for(let i=0;i<=2;i+=1){console.log(i)}console.log(0)");
assert.equal(variables(loop, 1)[0].name, "i");
assert.deepEqual(variables(loop, 3), []);
const callback = {
  name: "main",
  commands: [
    {
      code: "Promise.resolve({id:42})",
      asyncMode: "then",
      callbackFunc: "show",
      outputVariable: { details: { id: "key" } },
    },
  ],
};
const show = {
  name: "show",
  customVariables: [{ type: "param", name: "key" }],
  commands: [
    { code: "key+1", outputVariable: { name: "key" } },
    { code: "console.log(key)" },
  ],
};
assert.deepEqual(await execute([callback, show]), [43]);
console.log("新画布控制流、跨分支输出、子流程参数及旧格式往返测试通过");
import {
  bindCall,
  refreshCalls,
  callable,
} from "../src/js/composer/workflow/calls.js";
import { newVarInputVal } from "../src/js/composer/varInputValManager.js";
const calls = parse(
  "function double(x){return x*2}function main(){console.log(answer)}main()"
);
const action = { id: "test", outputVariable: { name: "answer" } };
bindCall(action, calls[1], [newVarInputVal("var", "21")]);
calls[0].commands.unshift(action);
assert.deepEqual(await execute(calls), [42]);
calls[1].name = "multiply";
refreshCalls(calls);
assert.equal(action.code, "multiply(21)");
assert.deepEqual(await execute(calls), [42]);
assert.deepEqual(callable(calls, calls[1].id), []);
assert.equal(callable(calls, "main")[0].name, "multiply");
const [exclusive] = parse(
  "if(true){console.log(1)}else{console.log(2)}console.log(3)"
);
exclusive.commands[1].outputVariable = { name: "onlyFirst" };
assert.equal(variables(exclusive, 3).length, 0);
assert.equal(variables(exclusive, 5)[0].name, "onlyFirst");
