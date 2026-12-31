import { id, reference } from "../core/document.js";
import { getUniqueId } from "../../common/uuid.js";
import { newVarInputVal as input } from "../varInputValManager.js";

export function appendAction(events, e) {
  const action = { time: Date.now(), ...e };
  const prev = events.at(-1);
  if (action.kind === "text" && action.target && prev?.inputTarget)
    events.pop();
  if (prev?.kind === action.kind) {
    if (
      action.kind === "scroll" &&
      action.selector === prev.selector &&
      action.time - prev.time < 400
    )
      events.pop();
    if (
      action.selector &&
      prev.selector === action.selector &&
      ["value", "text", "check", "manual"].includes(action.kind)
    )
      events.pop();
    if (
      action.kind === "mouse" &&
      prev.button === "Click" &&
      action.button === "Click" &&
      action.time - prev.time < 350 &&
      Math.hypot(prev.x - action.x, prev.y - action.y) < 4
    ) {
      events.pop();
      action.button = "DoubleClick";
    }
  }
  if (action.kind !== "text" || action.value) events.push(action);
}

export function buildSteps(events, url, flow, find, generateBrowser) {
  const names = new Set(
    [
      ...flow.customVariables,
      ...flow.commands.flatMap((c) => [
        c.outputVariable,
        ...Object.values(c.outputVariable?.details || {}).map((name) => ({
          name,
        })),
      ]),
    ].map((v) => v?.name)
  );
  const variables = [],
    commands = [],
    operations = [];
  function add(value, argvs, code, summary) {
    commands.push({
      ...find(value),
      value,
      id: getUniqueId(),
      argvs,
      code,
      summary,
    });
  }
  function parameter(e) {
    if (e.kind === "manual") {
      let i = 1;
      while (
        names.has("password" + i) ||
        flow.customVariables.some((p) => p.label === "密码 " + i)
      )
        i++;
      const name = "password" + i;
      names.add(name);
      const key = id();
      variables.push({ name, label: "密码 " + i, type: "password", id: key });
      return { ...input("var", name), binding: reference(key) };
    }
    if (!e.parameter) return input("str", e.value);
    const base = /^input[A-Za-z0-9_]{0,30}$/.test(e.parameter)
      ? e.parameter
      : "inputText";
    let name = base,
      i = 2;
    while (names.has(name)) name = base + i++;
    names.add(name);
    variables.push({ name, type: "var", value: JSON.stringify(e.value) });
    return input("var", name);
  }
  function output(base) {
    let name = base,
      i = 2;
    while (names.has(name)) name = base + i++;
    names.add(name);
    commands.at(-1).outputVariable = { name };
    return input("var", name);
  }
  function system(op, args, note) {
    const def = find(op);
    const sub = def?.subCommands?.find((s) => s.value === op);
    add(def?.value || op, args, undefined, note);
    if (sub)
      Object.assign(commands.at(-1), {
        subCommand: op,
        label: def.useParentDefinition ? def.label : sub.label,
      });
    Object.assign(commands.at(-1), { asyncMode: "await", userComments: note });
  }
  const mac = (op, args, note) =>
    system("quickcomposer.macos.tools." + op, args, note);
  let last, search;
  const selected = events.filter((e) => !e.skip);
  for (const [i, e] of selected.entries()) {
    const gap = last ? Math.min(1000, Math.max(0, e.time - last.time)) : 0;
    last = e;
    if (url) {
      if (e.kind === "scroll" && !e.selector) {
        operations.push({
          key: "scrollToPosition",
          value: "scroll",
          args: [e.x, e.y],
        });
        continue;
      }
      const selector = input("str", e.selector);
      operations.push({ key: "waitElement", value: "wait", args: [selector] });
      if (e.kind === "scroll") {
        operations.push({
          key: "scrollContainer",
          value: "evaluate",
          args: [selector, e.x, e.y],
        });
        continue;
      }
      const args = [{ ...selector }];
      const fill = e.kind === "value" || e.kind === "manual";
      if (fill) args.push(parameter(e));
      if (e.kind === "check") args.push(e.value);
      operations.push({
        key: fill ? "setValue" : e.kind,
        value: fill ? "value" : e.kind,
        args,
      });
      continue;
    }
    const t = e.target,
      next = selected[i + 1]?.target;
    if (e.kind === "focus" && e.app && next?.id === e.app) {
      system("quickcomposer.macos.app.launch", [e.app], next.app);
      continue;
    }
    if (t && (e.kind === "element" || e.kind === "text")) {
      const app = t.id || t.app;
      const win = [app, t.windowTitle];
      if (t.op === "pressButton") {
        mac(
          t.op,
          [app, t.name, next?.windowTitle === t.name && next.id === t.id],
          t.name
        );
      } else if (t.op === "clickElement") {
        const args = [...win, t.kind, t.name, t.index];
        if (t.windowTitle) mac("waitElement", args, t.name);
        mac(t.op, args, t.name);
      } else if (t.op === "fillInput") {
        const value = parameter(e);
        search = { value, target: t, source: e.selector };
        mac(t.op, [...win, t.name, value, t.index], t.name);
      } else if (t.op === "clickRow") {
        if (
          t.filtered &&
          (!search ||
            search.source !== t.source ||
            search.target.id !== t.id ||
            search.target.windowTitle !== t.windowTitle)
        )
          throw Error("请同时勾选列表筛选对应的输入步骤");
        mac(
          t.op,
          [...win, t.filtered ? search.value : "", t.index],
          "第 " + t.index + " 条匹配行"
        );
        if (e.readPage && e === selected.at(-1)) {
          const row = output("selectedRow");
          mac("readPage", [app, row], "核对所点击的网址");
          const page = output("pageInfo");
          add("return", { returnValue: page });
        }
      }
      continue;
    }
    if (gap >= 250 && !e.skipWait)
      add(
        "quickcommand.asyncSleep",
        [gap],
        "quickcommand.asyncSleep(" + gap + ")",
        String(gap)
      );
    if (e.kind === "text" || e.kind === "manual") {
      const value = parameter(e);
      add(
        "utools.hideMainWindowTypeString",
        [value],
        "utools.hideMainWindowTypeString(" +
          (value.isString ? JSON.stringify(value.value) : value.value) +
          ")",
        "输入文字"
      );
      if (e.kind === "manual") commands.at(-1).label = "输入密码";
    }
    if (e.kind === "focus" || e.kind === "control") {
      const focus = e.kind === "focus";
      const windowId = String(e.windowId || "");
      const note = focus ? e.app : e.selector;
      switch (window.processPlatform) {
        case "darwin":
          if (focus)
            system("quickcomposer.macos.app.launch", [e.app, windowId], note);
          else mac("pressButton", [e.app, e.selector, false, true], note);
          break;
        case "win32":
          if (focus)
            system(
              "quickcomposer.windows.window.setFocus",
              [windowId, e.app],
              note
            );
          else
            system(
              "quickcomposer.windows.automation.click",
              ["", "id", e.selector, e.app],
              note
            );
          break;
        case "linux":
          if (!focus) throw Error("X11 不支持按控件标识点击");
          system(
            "quickcomposer.system.os.focusX11Window",
            [e.app, windowId],
            note
          );
          break;
        default:
          throw Error("当前系统不支持桌面录制");
      }
    }
    if (e.kind === "mouse") {
      const { x, y, button } = e;
      add(
        "quickcomposer.simulate.mouseClick",
        [button, { x: input("var", x), y: input("var", y), count: 1 }],
        "quickcomposer.simulate.mouseClick(" +
          JSON.stringify(button) +
          "," +
          JSON.stringify({ x, y }) +
          ")",
        x + ", " + y
      );
    }
    if (e.kind === "key") {
      const modifiers = {
        control: false,
        command: false,
        shift: false,
        alt: false,
      };
      for (const m of e.mods) modifiers[m] = true;
      add(
        "quickcomposer.simulate.keyboardTap",
        {
          mainKey: e.key,
          modifiers,
          repeatCount: 1,
          repeatInterval: 0,
          keyDelay: 0,
        },
        "quickcomposer.simulate.keyboardTap(" +
          JSON.stringify([e.key, ...e.mods]) +
          ")",
        [...e.mods, e.key].join(" + ")
      );
    }
  }
  if (operations.length) {
    const argvs = { goto: { url: input("str", url) }, operations, run: {} };
    add("ubrowser", argvs, generateBrowser(argvs), url);
    if (events.some((e) => !e.skip && e.kind === "manual"))
      commands.at(-1).label = "网页操作 · 填写密码";
  }
  return { commands, variables };
}

// AI gets only relative timing and anonymous target indices. Its output never becomes code.
export async function suggest(events, ask) {
  const targets = new Map();
  const data = events.map((e, i) => {
    const target = e.selector || e.app || [e.x, e.y, e.key, e.mods].join(",");
    if (!targets.has(target)) targets.set(target, targets.size);
    return {
      i,
      kind: e.kind,
      target: targets.get(target),
      gap: i ? e.time - events[i - 1].time : 0,
    };
  });
  const prompt =
    '分析自动化动作序列。仅建议删除明确误操作的索引，保留有意双击和重复操作。将建议去除前置停顿的桌面动作索引写入 skipWait。为 value 和 text 步骤建议 input 开头的英文变量名。仅返回 JSON {"remove":[],"skipWait":[],"names":{"1":"inputText"}}。' +
    JSON.stringify(data);
  const result = await ask({ prompt }, undefined, { showProcessBar: false });
  if (!result.success) throw Error(result.error || "检查 AI 配置");
  const plan = JSON.parse(
    result.result
      .split("</think>")
      .pop()
      .trim()
      .replace(/^```(?:json)?|```$/g, "")
  );
  if (!Array.isArray(plan.remove)) throw Error("AI 返回格式无效");
  return events.map((e, i) => {
    if (e.kind === "manual") return { ...e };
    const next = { ...e, skip: !!e.skip || plan.remove.includes(i) };
    if (
      !["value", "click", "check", "scroll"].includes(e.kind) &&
      Array.isArray(plan.skipWait)
    )
      next.skipWait = plan.skipWait.includes(i);
    const name = plan.names?.[i];
    if (
      ["value", "text"].includes(e.kind) &&
      typeof name === "string" &&
      /^input[A-Za-z0-9_]{0,30}$/.test(name)
    )
      next.parameter = name;
    return next;
  });
}
