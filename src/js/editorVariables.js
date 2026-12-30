import rules from "./commandRules.js";
import commandTypes from "./options/commandTypes.js";
import specialVars from "./options/specialVars.js";

// 只识别运行时已有的占位符。模板语言里的其他双花括号仍是普通文本。
const names = new Map(
  Object.values(specialVars).map((item) => [
    item.label.slice(2, -2).split(":")[0],
    item,
  ])
);

export function variableRanges(code) {
  const ranges = [];
  if (!code.includes("{{")) return ranges;
  const pattern = /\{\{((?:(?!\{\{).)*?)\}\}/g;
  for (const match of code.matchAll(pattern)) {
    const [text, body] = match;
    const name = /^\w+/.exec(body)?.[0];
    const item = names.get(name);
    if (!item) continue;
    const tail = body.slice(name.length);
    const start = match.index;
    const end = start + text.length;
    let field = null;
    if (item.type === "json") {
      if (tail && !tail.startsWith(".") && !tail.startsWith("[")) continue;
      field = start + 2 + name.length;
    } else if (item.label.includes(":") && tail.startsWith(":")) {
      if (item !== specialVars.userData) field = start + 3 + name.length;
    } else if (text !== item.label && text !== "{{subinput}}") continue;
    ranges.push({ start, end, field, item });
  }
  return ranges;
}

// 按修改前的偏移检查整批编辑。允许整体替换、跨行选区和参数区内的单行修改。
export function allowsEdit(ranges, code, start, end, text) {
  for (const token of ranges) {
    if (token.start >= end) break;
    if (token.end <= start || (start <= token.start && end >= token.end))
      continue;
    if (token.field === null || start < token.field || end > token.end - 2)
      return false;
    const value =
      code.slice(token.field, start) + text + code.slice(end, token.end - 2);
    if (/\r|\n|\{\{|\}\}/.test(value)) return false;
    if (
      token.item.type === "json" &&
      value &&
      !value.startsWith(".") &&
      !value.startsWith("[")
    )
      return false;
  }
  return true;
}

export function variableInsertion(label, inString) {
  const quote = inString ? "" : '"';
  const token = variableRanges(label)[0];
  const text = quote + label + quote;
  if (token?.field == null)
    return { text, start: text.length, end: text.length };
  return {
    text,
    start: quote.length + token.field,
    end: quote.length + label.length - 2,
  };
}

// 与保存和试跑使用相同的默认名称、空关键词和桌面组件规则。
// RunCode 入口由插件自身的关键词触发，不继承上一次编辑的命令规则。
export function variableContext(command, runCode = false) {
  if (runCode) return { types: ["key"], payload: "关键词文本" };
  const { cmds } = rules.resolveTriggers(
    command.features || {},
    rules.isWidgetCommand(command)
  );
  const types = [...new Set(cmds.map((rule) => rule?.type || "key"))];
  const labels = {
    key: "关键词文本",
    regex: "匹配文本",
    over: "匹配文本",
    img: "图片 Data URL",
    files: "文件列表",
    window: "窗口信息",
  };
  const payload = [
    ...new Set(types.map((type) => labels[type]).filter(Boolean)),
  ].join(" / ");
  return { types, payload };
}

export const catalog = [
  [
    "常用",
    [
      ["ClipText", "剪贴板文本"],
      ["subinput", "运行时询问", "可修改输入框提示"],
      ["userData", "用户变量", "从已保存的变量中选择"],
      ["BrowserUrl", "浏览器当前网址"],
      ["input", "主输入框文本"],
    ],
  ],
  [
    "命令触发",
    [
      ["type", "触发类型"],
      ["payload", "触发数据"],
      ["MatchedFiles", "匹配的文件", "可追加 [0].path"],
      ["MatchImage", "匹配的图片", "返回 Data URL"],
      ["WindowInfo", "窗口信息", "输入 . 或 [ 选择字段"],
    ],
  ],
  [
    "表达式",
    [
      ["js", "JavaScript", "填写单行表达式", "{{js:1 + 2}}"],
      ["python", "Python", "用 print 输出结果", "{{py:print(1)}}"],
    ],
  ],
  [
    "系统与文件",
    [
      ["pwd", "文件管理器当前目录"],
      ["SelectFile", "选中的文件", "不支持 Linux"],
      ["LocalId", "本机唯一 ID"],
      ["isWin", "是否为 Windows", "是返回 1，否则返回 0"],
    ],
  ],
];

export function variableGroups(context) {
  return catalog
    .map(([title, items]) => ({
      title,
      rows: items
        .map(([key, title, info, example]) => {
          const item = specialVars[key];
          const types = item.onlyCmdTypes;
          const unmatched =
            types && !context.types.some((type) => types.includes(type));
          const requirement =
            types &&
            (unmatched ? "需设置" : "仅限") +
              types.map((type) => commandTypes[type].label).join("或") +
              "触发";
          const note =
            key === "payload"
              ? context.payload
              : [requirement, info].filter(Boolean).join(" · ");
          const label = example || item.label;
          const preview =
            key === "userData" ? "usr:变量名" : label.slice(2, -2);
          return { item, title, label, preview, note, unmatched };
        })
        .filter(
          ({ item }) =>
            context.types.length ||
            !(
              item.onlyCmdTypes ||
              item === specialVars.payload ||
              item === specialVars.type
            )
        ),
    }))
    .filter((group) => group.rows.length);
}

// 优先匹配变量名，避免输入 input 后按回车误插入 subinput。
export function searchVariables(context, query) {
  const groups = variableGroups(context);
  const key = query
    ?.trim()
    .replace(/^\{\{|\}\}$/g, "")
    .toLowerCase();
  if (!key) return groups;
  const results = [];
  for (const group of groups) {
    for (const row of group.rows) {
      const name = row.preview.toLowerCase().split(":")[0];
      const rank = [
        name === key,
        name.startsWith(key),
        row.title.toLowerCase().includes(key),
        [row.preview, row.note, group.title, row.item.desc].some((value) =>
          value.toLowerCase().includes(key)
        ),
      ].indexOf(true);
      if (rank >= 0) results.push({ row, rank });
    }
  }
  if (!results.length) return [];
  results.sort((a, b) => a.rank - b.rank);
  return [{ title: "搜索结果", rows: results.map(({ row }) => row) }];
}

const windowFields = [
  ["id", "窗口 ID"],
  ["title", "窗口标题"],
  ["app", "应用名称"],
  ["appPath", "应用路径"],
  ["pid", "进程 ID"],
  ["class", "窗口类名"],
  ["x", "窗口横坐标"],
  ["y", "窗口纵坐标"],
  ["width", "窗口宽度"],
  ["height", "窗口高度"],
];
const fileFields = [
  ["path", "完整路径"],
  ["name", "文件名"],
  ["isFile", "是否为文件"],
  ["isDirectory", "是否为目录"],
];

// 只在对象变量内补全，保留用户已输入的索引，复用编辑器自动配对的右括号。
export function variableMembers(line, index, context) {
  const match =
    /\{\{(payload|WindowInfo|MatchedFiles)(\[\d+\])?([.\[])(\w*)$/.exec(
      line.slice(0, index)
    );
  if (!match) return;
  const [, name, subscript, operator, partial] = match;
  const types =
    name === "payload" ? context.types : specialVars[name].onlyCmdTypes;
  const files = types.includes("files");
  const windowInfo = types.includes("window");
  const text = types.some((type) =>
    ["key", "over", "regex", "img"].includes(type)
  );
  const bracket = operator === "[";
  const fields = [];
  // 同一命令可能由不同类型的数据触发。合并共同字段，标明专用字段的适用范围。
  if (subscript) {
    if (files) {
      for (const [key, desc] of fileFields)
        fields.push([key, text || windowInfo ? "文件 · " + desc : desc]);
    }
  } else {
    if (files || text) {
      const source = files && text ? "文件或文本" : files ? "文件" : "文本";
      if (bracket) fields.push(["0", source + " · 索引从 0 开始"]);
      fields.push([
        "length",
        files && text ? "文件数量或文本长度" : files ? "文件数量" : "文本长度",
      ]);
    }
    if (windowInfo) {
      const windows = windowFields.map(([key, desc]) => [
        key,
        files || text ? "窗口 · " + desc : desc,
      ]);
      // 试跑取首条有效规则，优先显示该规则的字段。
      if (types[0] === "window") fields.unshift(...windows);
      else fields.push(...windows);
    }
  }
  const outer = line.slice(0, match.index).match(/["'`][^"'`]*$/)?.[0][0];
  const quote = outer === "'" ? '"' : "'";
  return {
    start: index - partial.length,
    end: index + (bracket && line[index] === "]" ? 1 : 0),
    options: fields.map(([key, description]) => {
      const property = key === "0" ? key : quote + key + quote;
      return [key, description, bracket ? property + "]" : key];
    }),
  };
}
