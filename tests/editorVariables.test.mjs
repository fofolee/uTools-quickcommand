import assert from "node:assert/strict";
import specialVars from "../src/js/options/specialVars.js";
import {
  allowsEdit,
  catalog,
  variableContext,
  variableGroups,
  searchVariables,
  variableInsertion,
  variableMembers,
  variableRanges,
} from "../src/js/editorVariables.js";

const items = catalog.flatMap(([, rows]) => rows);
assert.deepEqual(
  items.map(([key]) => key).sort(),
  Object.keys(specialVars).sort()
);
for (const [key, , , example] of items) {
  const item = specialVars[key];
  const text = example || item.label;
  const ranges = variableRanges(text);
  assert.equal(ranges.length, 1, text);
  assert.equal(ranges[0].item, item);
  assert.equal(allowsEdit(ranges, text, 0, 1, ""), false);
  assert.equal(allowsEdit(ranges, text, 3, 3, "x"), false);
  assert.equal(allowsEdit(ranges, text, 0, text.length, ""), true);
  assert.equal(allowsEdit(ranges, text, text.length, text.length, "x"), true);
  const { field } = ranges[0];
  if (field !== null) {
    assert.equal(
      allowsEdit(
        ranges,
        text,
        field,
        text.length - 2,
        item.type === "json" ? "[0].id" : "1"
      ),
      true
    );
    for (const value of ["\n", "}}", "{{input}}"]) {
      assert.equal(allowsEdit(ranges, text, field, field, value), false);
    }
  }
}
const source = "文字🙂{{ClipText}}{{usr:name}}\r\n{{js:1+2}}";
const ranges = variableRanges(source);
assert.equal(ranges.length, 3);
assert.equal(ranges[0].start, 4);
assert.equal(ranges[1].field, null);
assert.equal(allowsEdit(ranges, source, 0, ranges[1].start + 3, ""), false);
assert.equal(allowsEdit(ranges, source, 0, source.length, ""), true);
assert.equal(variableRanges("{{other}}{{input.name}}{{js}}").length, 0);
assert.equal(variableRanges("{{bad {{input}}")[0].item, specialVars.input);
assert.equal(variableRanges("{{subinput}}")[0].field, null);
for (const inString of [true, false]) {
  const { text, start, end } = variableInsertion("{{js:1 + 2}}", inString);
  assert.equal(text, inString ? "{{js:1 + 2}}" : '"{{js:1 + 2}}"');
  assert.equal(text.slice(start, end), "1 + 2");
}
// 删除提示文字后，空参数仍然是一个独立的变量，不能吞掉后续内容。
assert.equal(
  "{{subinput:}} / {{input}}".replace(specialVars.subinput.match, "示例"),
  "示例 / {{input}}"
);
const triggers = (...cmds) => variableContext({ features: { cmds } });
const win = { type: "window" };
const files = { type: "files" };
function members(prefix, context) {
  return variableMembers(prefix, prefix.length, context).options.map(
    ([key]) => key
  );
}
for (const context of [
  triggers(),
  triggers("关键词"),
  triggers({ type: "regex" }),
  triggers({ type: "over" }),
  triggers({ type: "img" }),
  variableContext({ features: { cmds: [win] } }, true),
]) {
  assert.deepEqual(members("{{payload.", context), ["length"]);
  assert.deepEqual(members("{{payload[", context), ["0", "length"]);
  assert.deepEqual(members("{{payload[0].", context), []);
}
assert.deepEqual(members("{{payload.", triggers(files)), ["length"]);
assert.deepEqual(members("{{payload[0].", triggers(files)), [
  "path",
  "name",
  "isFile",
  "isDirectory",
]);
for (const key of ["input", "{{input}}", "INPUT"]) {
  assert.equal(
    searchVariables(triggers(), key)[0].rows[0].item,
    specialVars.input
  );
}
assert.equal(searchVariables(triggers(), "js")[0].rows[0].item, specialVars.js);
const windowKeys = members("{{payload.", triggers("  ", win));
assert.ok(windowKeys.includes("id") && windowKeys.includes("title"));
assert.ok(!windowKeys.includes("length"));
assert.deepEqual(members("{{payload[", triggers(win)), windowKeys);
assert.deepEqual(members("{{payload[0].", triggers(win)), []);
const mixed = triggers(win, files, files, "文本");
assert.deepEqual(mixed.types, ["window", "files", "key"]);
assert.deepEqual(members("{{payload.", mixed), [...windowKeys, "length"]);
assert.ok(members("{{payload[1].", mixed).includes("name"));
assert.equal(members("{{payload.", triggers(files, win))[0], "length");
const widget = variableContext({ widget: {}, features: { cmds: [win] } });
assert.deepEqual(members("{{payload.", widget), []);
const rows = (context) =>
  variableGroups(context).flatMap((group) => group.rows);
assert.ok(!rows(widget).some((row) => row.item === specialVars.payload));
assert.equal(
  rows(triggers(files)).find((row) => row.item === specialVars.payload).note,
  "文件列表"
);
assert.ok(
  rows(triggers(files)).find((row) => row.item === specialVars.WindowInfo)
    .unmatched
);

function complete(source, key, context = triggers()) {
  const index = source.indexOf("|");
  const line = source.replace("|", "");
  const { start, end, options } = variableMembers(line, index, context);
  const [, , text] = options.find(([name]) => name === key);
  return line.slice(0, start) + text + line.slice(end);
}
assert.equal(complete("{{payload.i|}}", "id", triggers(win)), "{{payload.id}}");
assert.equal(
  complete('"{{WindowInfo[|]}}"', "title"),
  "\"{{WindowInfo['title']}}\""
);
assert.equal(
  complete(" '{{WindowInfo[|}}'", "app"),
  " '{{WindowInfo[\"app\"]}}'"
);
assert.equal(complete("{{MatchedFiles[|]}}", "0"), "{{MatchedFiles[0]}}");
assert.equal(
  complete("{{MatchedFiles[1].|}}", "path"),
  "{{MatchedFiles[1].path}}"
);
assert.equal(
  complete("{{payload[2][|]}}", "name", triggers(files)),
  "{{payload[2]['name']}}"
);
for (const prefix of ["payload.", "{{input.", "{{js:payload.", "{{other["]) {
  assert.equal(variableMembers(prefix, prefix.length), undefined);
}
console.log("编辑器变量识别、保护范围、插入选区与字段补全通过");
