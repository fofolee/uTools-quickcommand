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
