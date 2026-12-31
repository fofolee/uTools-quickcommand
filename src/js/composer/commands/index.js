import { fileCommands } from "./fileCommands";
import { networkCommands } from "./networkCommands";
import { systemCommands } from "./systemCommands";
import { notifyCommands } from "./notifyCommands";
import { dataCommands } from "./dataCommands";
import { otherCommands } from "./otherCommands";
import { simulateCommands } from "./simulateCommands";
import { uiCommands } from "./uiCommands";
import { codingCommands } from "./codingCommand";
import { mathCommands } from "./mathCommands";
import { userdataCommands } from "./userdataCommands";
import { utoolsCommands } from "./utoolsCommand";
import { screenCommands } from "./screenCommands";
import { audioCommands } from "./audioCommands";
import { imageCommands } from "./imageCommands";
import { windowsCommands } from "./windowsCommands";
import { statusCommands } from "./statusCommands";
import { macosCommands } from "./macosCommands";
import { scriptCommands } from "./scriptCommands";
import { browserCommands } from "./browserCommands";
import { videoCommands } from "./videoCommands";
import { aiCommands } from "./aiCommands";

// 节点面板和 AI 查询共用这份分类。新增普通节点只需在对应分类下声明
// value、label、config 等字段；关键词放在 keywords，便于中英文检索。
// 自定义组件还要在 cardComponents.js 注册加载器，保持默认参数和代码生成可脱离 UI 调用。
export const commandCategories = [
  fileCommands,
  networkCommands,
  systemCommands,
  audioCommands,
  imageCommands,
  videoCommands,
  utoolsCommands,
  windowsCommands,
  macosCommands,
  browserCommands,
  dataCommands,
  codingCommands,
  scriptCommands,
  uiCommands,
  simulateCommands,
  aiCommands,
  statusCommands,
  mathCommands,
  userdataCommands,
  screenCommands,
  notifyCommands,
  otherCommands,
];

// 菜单只调整展示。命令注册、旧编排加载和调用仍使用上面的原始定义。
export function menuCategories(platform) {
  const basic = { label: "基础", icon: "extension" };
  const linux = { label: "Linux 自动化", icon: "desktop_windows" };
  const platforms = { darwin: macosCommands, win32: windowsCommands, linux };
  const current = platforms[platform];
  const menu = new Map();
  function add(source, label = source.label) {
    menu.set(source, { ...source, label, commands: [] });
  }
  add(basic);
  add(uiCommands, "消息与交互");
  menu.get(uiCommands).icon = "forum";
  add(dataCommands);
  add(fileCommands);
  add(simulateCommands, "键盘与鼠标");
  add(browserCommands, "浏览器自动化");
  add(networkCommands, "网络请求");
  add(aiCommands, "AI");
  if (current) add(current, "系统自动化");
  add(systemCommands);
  add(statusCommands);
  add(utoolsCommands, "uTools");
  add(screenCommands, "屏幕与图像识别");
  add(scriptCommands, "脚本执行");
  add(codingCommands, "编码与加密");
  add(mathCommands);
  add(imageCommands, "图片处理");
  add(audioCommands, "音频处理");
  add(videoCommands, "视频处理");
  for (const source of Object.values(platforms)) {
    if (source !== current) add(source);
  }

  const destinations = new Map([
    [otherCommands, basic],
    [notifyCommands, uiCommands],
    [userdataCommands, utoolsCommands],
  ]);
  const moved = new Map([
    ["quickcomposer.invoke", basic],
    ["quickcomposer.system.path.normalize", fileCommands],
    ["quickcomposer.system.os.focusX11Window", linux],
    ["ubrowser", browserCommands],
    ["quickcomposer.simulate.findImage", screenCommands],
    ["quickcomposer.simulate.screenColorPick", screenCommands],
    ["quickcomposer.simulate.captureScreen", screenCommands],
  ]);
  for (const source of commandCategories) {
    for (const def of source.commands) {
      const target = moved.get(def.value) || destinations.get(source) || source;
      const group = menu.get(target);
      const item = { ...def };
      if (source === notifyCommands) {
        item.section = "消息与确认";
        item.label = "系统通知";
        item.icon = "notifications";
      }
      if (source === userdataCommands) item.section = "用户数据";
      if (source === screenCommands) item.section = "显示器与坐标";
      if (source === browserCommands) item.section = "CDP · " + def.section;
      if (def.value === "ubrowser") {
        item.label = "uBrowser 控制";
        item.section = "uBrowser";
      }
      if (def.value === "quickcommand.asyncSleep") item.icon = "schedule";
      item.keywords = [
        def.keywords,
        source.label !== group.label && source.label,
        item.label !== def.label && def.label,
      ]
        .filter(Boolean)
        .join(" ");
      group.commands.push(item);
    }
  }
  menu.get(basic).commands.reverse();
  return Array.from(menu.values());
}
