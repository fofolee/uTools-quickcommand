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
assert.equal(parse("let a=1; a++;")[0].commands.length, 2);
console.log("编排转换与画布测试通过");
