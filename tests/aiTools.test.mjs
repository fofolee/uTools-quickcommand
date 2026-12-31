import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { createAITools } from "../plugin/lib/ai/composerTools.js";
import { compile } from "../src/js/composer/core/compile.js";
import {
  flow,
  control,
  literal,
  section,
} from "../src/js/composer/core/document.js";

const main = flow();
const n = control("switch");
n.op = "quickcommand.classifyAI";
n.modelId = "chosen";
n.input = literal("反馈");
n.sections = ["建议", "问题", "其他"].map((label, i) => {
  const result = control("return");
  result.input = literal(label);
  const s = section(label, [result]);
  if (i < 2) s.match = literal(label + "描述");
  return s;
});
main.nodes.push(n);
let response;
const api = {
  async askAI(content, config, options) {
    assert.equal(config.configId, "chosen");
    assert.equal(content.prompt, "反馈");
    assert.match(content.system, /建议描述/);
    assert.equal(options.showProcessBar, false);
    return { success: true, result: response };
  },
};
const quickcommand = createAITools(api, {});
const run = () => runInNewContext(compile([main]), { quickcommand });
for (const [id, expected] of [
  [1, "建议"],
  [2, "问题"],
  [0, "其他"],
]) {
  response =
    "<think>thinking</think>\n```json\n" + JSON.stringify({ id }) + "\n```";
  assert.equal(await run(), expected);
}
response = '{"id":3}';
await assert.rejects(run(), /分类编号/);
response = "无效";
await assert.rejects(run(), /JSON/);
api.askAI = async () => ({ success: false, error: "请求失败" });
await assert.rejects(run(), /请求失败/);
n.sections[1].label = "建议";
assert.throws(() => compile([main]), /重复/);
const ctrl = new AbortController();
let sent = false;
const cancelled = createAITools(
  {
    signal: ctrl.signal,
    askAI: () => {
      sent = true;
    },
  },
  {
    quickcomposer: {
      simulate: {
        captureScreen() {
          ctrl.abort();
          return "data:image/png;base64,xyz";
        },
      },
    },
  }
);
await assert.rejects(cancelled.locateAI("目标"), { name: "AbortError" });
await assert.rejects(cancelled.classifyAI("内容", []), { name: "AbortError" });
assert.equal(sent, false);
console.log("AI 分类分支、兜底、异常、重复名称校验及停止检查通过");
