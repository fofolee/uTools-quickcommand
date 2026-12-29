import {
  control,
  flow,
  literal,
  node,
  port,
  reference,
} from "./core/document.js";
import { generateUBrowserCode } from "./generateUBrowserCode.js";
import { newVarInputVal } from "./varInputValManager.js";
import { fromOption, toOption } from "./core/legacy.js";

const result = (n, path) => reference(n.output.id, path);
const show = (input) => ({ ...control("log"), input });
const source = (label, value) => ({
  ...control("set"),
  label,
  input: literal(value),
});
function task(label, op, ...inputs) {
  return node("task", label, { definition: op, op, inputs, output: port() });
}

function scores() {
  const marks = source("练习分数", [85, 48, 98]);
  const repeat = control("repeat"),
    branch = control("branch");
  repeat.mode = "array";
  repeat.source = result(marks);
  branch.sections[0].test = {
    operator: ">=",
    left: reference(repeat.item.id),
    right: literal(60),
  };
  branch.sections[0].nodes.push(show(literal("通过")));
  branch.sections[1].nodes.push(show(literal("继续练习")));
  repeat.sections[0].nodes.push(branch);
  repeat.sections[0].yield = reference(repeat.item.id);
  repeat.output = port("汇总分数");
  return { nodes: [marks, repeat, show(result(repeat))] };
}

function products(flows) {
  const child = flow("normalizeSku", "规范商品编号");
  for (
    let i = 2;
    flows.some((f) => f.name === child.name || f.label === child.label);
    i++
  ) {
    child.name = "normalizeSku" + i;
    child.label = "规范商品编号 " + i;
  }
  const sku = port("商品编号", "sku");
  child.params.push(sku);
  const trim = task(
    "去掉首尾空格",
    "quickcomposer.data.string.trim",
    reference(sku.id),
    literal("both")
  );
  const upper = task(
    "转为大写",
    "quickcomposer.data.string.changeCase",
    result(trim),
    literal("upper")
  );
  child.nodes.push(trim, upper, { ...control("return"), input: result(upper) });
  const calls = ["  ab-01 ", "cd-02  "].map((input, index) =>
    node("call", child.label, {
      target: child.id,
      bindings: { [sku.id]: literal(input) },
      output: port("标准编号 " + (index + 1)),
    })
  );
  return {
    child,
    nodes: [
      ...calls,
      show({
        type: "template",
        parts: ["编号 ", result(calls[0]), "、", result(calls[1]), ""],
      }),
    ],
  };
}

function books() {
  const url = "https://books.toscrape.com/";
  const config = { responseType: "text", timeout: 6000 };
  const request = node("extension", "获取书店首页", {
    definition: "axios",
    op: "axios",
    wait: "await",
    output: port("网页响应"),
    settings: {
      argvs: {
        url: toOption(literal(url), true),
        method: "GET",
        headers: {},
        otherHeaders: {},
        params: {},
        data: {},
        auth: {},
        ...config,
      },
    },
    expression: `axios.get(${JSON.stringify(url)}, ${JSON.stringify(config)})`,
  });
  const guard = control("guard");
  guard.label = "获取网页或使用样本";
  guard.output = port("网页 HTML");
  guard.sections[0].nodes.push(request);
  guard.sections[0].yield = result(request, "data");
  guard.sections[1].nodes.push(
    show(literal("网页请求失败，以下书名来自内置样本"))
  );
  guard.sections[1].yield = literal(
    ["海边日记", "漫步星空", "城市速写"]
      .map(
        (title) =>
          `<article class="product_pod"><h3><a title="${title}">${title}</a></h3></article>`
      )
      .join("")
  );
  guard.sections.pop();
  const titles = task(
    "提取书名",
    "quickcomposer.data.htmlParser",
    result(guard),
    literal("article.product_pod h3 a"),
    literal("title")
  );
  return { nodes: [guard, titles, show(result(titles))] };
}

function browserForm() {
  const text = (value) => newVarInputVal("str", value);
  const pause = () => ({ key: "waitTime", value: "wait", args: [450] });
  const click = (selector) => ({
    key: "click",
    value: "click",
    args: [text(selector)],
  });
  const fill = (selector, value) => ({
    key: "setValue",
    value: "value",
    args: [text(selector), text(value)],
  });
  const argvs = {
    goto: { url: text("https://www.selenium.dev/selenium/web/web-form.html") },
    operations: [
      { key: "waitElement", value: "wait", args: [text("#my-check-2")] },
      click("#my-check-2"),
      pause(),
      click("#my-radio-2"),
      pause(),
      fill("#my-text-id", "QuickCommand"),
      pause(),
      fill('textarea[name="my-textarea"]', "已完成两次点击和两处输入。"),
    ],
    run: { show: true },
  };
  const form = node("extension", "填写练习表单", {
    op: "ubrowser",
    definition: "ubrowser",
    wait: "await",
    settings: { argvs },
    expression: generateUBrowserCode(argvs),
    note: "勾选复选框、选择单选项，再填写两处文本",
  });
  return { nodes: [form, show(literal("已填写练习表单，未提交"))] };
}

function invokeCommand() {
  const text = source("待处理文本", "你好，QuickCommand 2026！");
  const invoke = task(
    "调用默认命令「文本处理」",
    "quickcomposer.invoke",
    literal("default_textManipulation"),
    result(text)
  );
  invoke.wait = "await";
  invoke.output.label = "命令输出列表";
  return {
    nodes: [
      text,
      invoke,
      show({ ...result(invoke, "[0]"), fallback: "未选择处理结果" }),
    ],
  };
}

function tags() {
  const text = source("逗号分隔的标签", "设计,开发, 设计, ,测试,开发");
  const split = task(
    "拆分标签",
    "quickcomposer.data.string.split",
    result(text),
    literal(",")
  );
  const loop = control("repeat");
  loop.label = "逐个清理标签";
  loop.mode = "array";
  loop.source = result(split);
  loop.output = port("清理后的标签");
  const trim = task(
    "去除空白",
    "quickcomposer.data.string.trim",
    reference(loop.item.id),
    literal("both")
  );
  loop.sections[0].nodes.push(trim);
  loop.sections[0].yield = result(trim);
  const nonempty = task(
    "去掉空项",
    "quickcomposer.data.array.filter",
    result(loop),
    fromOption({ field: "", operator: "present", value: "" })
  );
  const unique = task(
    "去重",
    "quickcomposer.data.array.unique",
    result(nonempty)
  );
  const join = task(
    "合并标签",
    "quickcomposer.data.array.join",
    result(unique),
    literal("、")
  );
  return {
    nodes: [text, split, loop, nonempty, unique, join, show(result(join))],
  };
}

export const examples = [
  {
    label: "编排基础",
    items: [
      {
        label: "循环与条件分支",
        icon: "route",
        hint: "逐个判断分数是否达标",
        build: scores,
      },
      {
        label: "调用子流程",
        icon: "functions",
        hint: "传入两个商品编号，返回统一格式",
        build: products,
      },
      {
        label: "调用已有命令",
        icon: "extension",
        hint: "用默认命令「文本处理」，选择后复制结果",
        build: invokeCommand,
      },
    ],
  },
  {
    label: "常用操作",
    items: [
      {
        label: "网页爬虫",
        icon: "travel_explore",
        hint: "联网采集书名，失败时用样本",
        build: books,
      },
      {
        label: "uBrowser 模拟操作",
        startLabel: "模拟点击和填写表单",
        icon: "ads_click",
        hint: "打开练习网页，点击并填表，不提交",
        build: browserForm,
      },
      {
        label: "标签去重",
        icon: "sell",
        hint: "拆分文本、去空项、合并标签",
        build: tags,
      },
    ],
  },
];
