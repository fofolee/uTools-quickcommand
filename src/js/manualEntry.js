import { resolveTriggers } from "./commandRules";
import commandTypes from "./options/commandTypes";

export function manualRule(features, preferKeyword = false) {
  const { cmds } = resolveTriggers(features);
  return (preferKeyword && cmds.find((cmd) => typeof cmd === "string")) || cmds[0];
}

export function fileDialogFor(rule) {
  return commandTypes[rule?.type]?.fileDialog;
}

async function readInput(rule, fromDock, paths) {
  if (rule.type === "regex" || rule.type === "over") {
    if (fromDock)
      return (await quickcommand.showSystemInputBox(["需要处理的文本"]))?.[0];
    const result = await quickcommand.showInputBox({
      labels: ["需要处理的文本"],
      values: [""],
      multiline: true,
      hints: ["支持多行粘贴，按 ⌘ / Ctrl + Enter 确定"],
    });
    return result?.[0];
  }
  const options = fileDialogFor(rule);
  if (!options) return {};
  const files = fromDock ? paths : utools.showOpenDialog(options);
  if (!files?.length) return null;
  if (rule.type === "img") return window.resolveFileToBase64(files[0]);
  return fromDock ? files : window.convertFilePathToUtoolsPayload(files);
}

export async function manualEntry(features) {
  const rule = manualRule(features);
  if (typeof rule === "string") return { type: "text", payload: rule };
  const payload = await readInput(rule, false);
  return payload == null ? null : { type: rule.type, payload };
}

export async function redirectInput(rule, paths) {
  const data = await readInput(rule, true, paths);
  if (data == null || data === "") return null;
  return fileDialogFor(rule) ? { type: rule.type, data } : data;
}
