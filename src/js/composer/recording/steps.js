import { id, reference } from "../core/document.js";
import { getUniqueId } from "../../common/uuid.js";
import { newVarInputVal as input } from "../varInputValManager.js";

export function appendAction(events, e) {
  const action = { time: Date.now(), ...e };
  // 输入通知可能晚于按键，也可能隔着滚轮事件才到达。
  const resolved =
    action.kind === "manual"
      ? action.replaces
      : action.kind === "text" && action.app && action.selector;
  if (resolved) {
    const at = events.findLastIndex(
      (item) => item.missing && item.selector === resolved
    );
    if (at >= 0) {
      if (action.missing) {
        // Keep the original time and position even if the user scrolled while typing.
        events[at].typingCount = action.typingCount;
        if (action.keys) events[at].keys = action.keys;
        if (action.keyEvents) events[at].keyEvents = action.keyEvents;
        return;
      }
      action.time = events[at].time;
      events.splice(at, 1, action);
      if (action.target && events[at - 1]?.inputTarget)
        events.splice(at - 1, 1);
      return;
    }
  }
  const prev = events.at(-1);
  if (action.kind === "text" && action.target && prev?.inputTarget)
    events.pop();
  if (prev?.kind === action.kind) {
    if (
      action.kind === "wheel" &&
      prev.app === action.app &&
      action.time - prev.time < 320 &&
      Math.hypot(action.x - prev.x, action.y - prev.y) < 25 &&
      action.dx * prev.dx >= 0 &&
      action.dy * prev.dy >= 0
    ) {
      action.dx += prev.dx;
      action.dy += prev.dy;
      events.pop();
    }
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
  if (action.kind !== "text" || action.value || action.missing)
    events.push(action);
}

const specialKeyMap = {
  Enter: "enter",
  Tab: "tab",
  Space: "space",
  Backspace: "backspace",
  Delete: "delete",
  Esc: "escape",
  Left: "left",
  Right: "right",
  Up: "up",
  Down: "down",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
};
function toKeyboardTap(label) {
  if (/^[A-Z]$/.test(label))
    return { key: label.toLowerCase(), mods: ["shift"] };
  if (/^[a-z0-9]$/.test(label)) return { key: label, mods: [] };
  if (specialKeyMap[label]) return { key: specialKeyMap[label], mods: [] };
  if (/^F([1-9]|1[0-5])$/.test(label))
    return { key: label.toLowerCase(), mods: [] };
  return { key: label, mods: [] };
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
  const pointer = (op, args, note) =>
    window.processPlatform === "win32"
      ? system("quickcomposer.windows.automation." + op, args, note)
      : mac(op, args, note);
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
    if (
      e.kind === "text" &&
      e.missing &&
      !e.value &&
      e.replayKeys &&
      e.keys?.length
    ) {
      if (gap >= 250 && !e.skipWait)
        add(
          "quickcommand.asyncSleep",
          [gap],
          "quickcommand.asyncSleep(" + gap + ")",
          String(gap)
        );
      for (const label of e.keys) {
        const { key, mods } = toKeyboardTap(label);
        const modifiers = {
          control: false,
          command: false,
          shift: false,
          alt: false,
        };
        for (const m of mods) modifiers[m] = true;
        add(
          "quickcomposer.simulate.keyboardTap",
          {
            mainKey: key,
            modifiers,
            repeatCount: 1,
            repeatInterval: 0,
            keyDelay: 40,
          },
          "quickcomposer.simulate.keyboardTap(" +
            JSON.stringify([key, ...mods]) +
            ")",
          [...mods, key].join(" + ")
        );
      }
      continue;
    }
    if (t && (e.kind === "element" || e.kind === "text")) {
      const app = t.id || t.app;
      const win = [app, t.windowTitle];
      if (t.op === "pressButton") {
        mac(
          t.op,
          [
            app,
            t.name,
            !t.byId && next?.windowTitle === t.name && next.id === t.id,
            !!t.byId,
          ],
          t.name
        );
      } else if (t.op === "clickElement") {
        const args = [...win, t.kind, t.name, t.index];
        if (t.windowTitle) mac("waitElement", args, t.name);
        mac(t.op, args, t.name);
      } else if (t.op === "fillInput") {
        const value = parameter(e);
        search = { value, target: t, source: e.selector };
        mac(t.op, [...win, t.name, value, t.index, true], t.name);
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
    if (e.kind === "wheel") {
      pointer(
        "wheel",
        [e.app, e.x, e.y, Math.round(e.dx), Math.round(e.dy)],
        "滚动鼠标滚轮"
      );
      continue;
    }
    if (e.kind === "drag") {
      pointer("drag", [e.app, input("str", JSON.stringify(e.path))], "拖拽鼠标");
      continue;
    }
    if (e.kind === "text" && e.app && window.processPlatform === "darwin") {
      if (e.missing && !e.value) {
        const keyHint = e.keys?.length
          ? `（按键：${e.keys.join(" ")}）`
          : "";
        mac(
          "typeText",
          [e.app, input("str", "")],
          "录制时可能受输入法影响未能读取输入框文字，请补填「输入内容」后再运行。" + keyHint
        );
        commands.at(-1).label = "待补填 · 输入文字";
      } else mac("typeText", [e.app, parameter(e)], "在焦点处输入文字");
      continue;
    }
    if (e.kind === "text" || e.kind === "manual") {
      const missing = e.kind === "text" && e.missing && !e.value;
      const keyHint =
        missing && e.keys?.length ? `（按键：${e.keys.join(" ")}）` : "";
      const value = missing ? input("str", "") : parameter(e);
      add(
        "utools.hideMainWindowTypeString",
        [value],
        "utools.hideMainWindowTypeString(" +
          (value.isString ? JSON.stringify(value.value) : value.value) +
          ")",
        missing
          ? "录制时可能受输入法影响未能读取输入框文字，请补填「输入内容」后再运行。" +
              keyHint
          : "输入文字"
      );
      if (e.kind === "manual") commands.at(-1).label = "输入密码";
      else if (missing) {
        commands.at(-1).label = "待补填 · 输入文字";
        commands.at(-1).userComments =
          "录制时可能受输入法影响未能读取输入框文字，请补填「输入内容」后再运行。" +
          keyHint;
      }
    }
    if (e.kind === "focus" || e.kind === "control") {
      const focus = e.kind === "focus";
      const windowId = String(e.windowId || "");
      const note = focus ? e.app : e.selector;
      switch (window.processPlatform) {
        case "darwin":
          if (focus) system("quickcomposer.macos.app.launch", [e.app], note);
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
    if (e.kind === "manual" || (e.missing && !e.value)) return { ...e };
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
