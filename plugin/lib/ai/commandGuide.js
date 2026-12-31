// 脚本、编排与 MCP 共用配置语义。只读变量元数据，不执行替换函数。
const variables = require("../command/specialVars");

const triggers = `## 触发方式与输入（features.cmds）
先确定数据来源，再同时配置触发规则和代码。用户只说“输入”且不同交互会改变用法时，先问清是匹配文本还是打开后填写。交付前逐条检查每个入口实际提供的数据。
- 新建普通命令省略或传 [] 默认按名称触发，改名后跟随。指定自定义规则后只按规则触发，需要保留名称请显式加入。数组中，每个元素是「触发方式」：
  - 字符串：关键词，如 "翻译"
  - { type: "regex", match: "/^\\\\d+$/i" }：正则匹配主输入框或选中的文本
  - { type: "over" }：匹配任意文本（未被其它插件占用时）
  - { type: "files", fileType: "file"|"directory", extensions: ["png","jpg"], match: "/\\\\.png$/i" }
  - { type: "img" }：匹配剪贴板图片
  - { type: "window", match: { app: ["chrome.exe"], title: "/github/", class: ["..." ] } }：匹配当前活动窗口
- 按名称或字符串关键词触发（type=text）时 payload 就是命令名或命中的关键词本身。它不包含待处理文本，也不会自动提供关键词后面的参数。无需输入的命令可用默认名称触发。
- 处理任意选中或粘贴文本，用 [{"type":"over"}]。限定格式或前缀用 [{"type":"regex","match":"/^翻译 +.+/"}]，payload 是完整匹配文本，脚本自行去掉前缀。不要只配置关键词或留空再把 payload 当正文。
- files 提供文件对象数组，img 提供图片 Data URL，window 提供窗口对象。混合规则按实际触发类型分支，关键词分支不能沿用文本或文件逻辑。

## output（输出方式）

- text（默认）：在 uTools 窗口显示
- html：按 HTML 渲染
- nothing：忽略输出且不关闭窗口
- ignore：忽略输出并隐藏窗口
- terminal：在终端显示
- clip：复制到剪贴板
- send：发送到当前活动窗口
- notice：发送系统通知
- terminal 仅供外部解释器使用。output 决定如何处理标准输出，脚本仍须输出结果。clip、send、notice 由宿主执行一次，不要在脚本里重复操作。

## 搜索面板推送（features.mainPush）
- 仅当用户要在搜索面板直接预览结果时开启。只支持关键词、regex、over，output 必须为 text。处理输入文本仍需 regex 或 over。
- 输入变化可能重复执行，限时 5 秒。快速、只读、无弹窗，选中结果由宿主复制。仅替换 {{input}}，不展开其他特殊变量。QuickCommand 可读取本次 quickcommand.payload，推送的 enterData.type 固定为 text，不能据此判断原规则。`;

const catalog = Object.values(variables).map(({ label, desc, onlyCmdTypes }) =>
  "- " + label + (onlyCmdTypes ? "（仅 " + onlyCmdTypes.join("/") + "）" : "") + " " + desc
).join("\n");

const script = `${triggers}

## 脚本输入与特殊变量
- 普通 QuickCommand 直接读取 quickcommand.payload（即 quickcommand.enterData.payload），用 quickcommand.enterData.type 判断来源。{{payload}} 是相同数据的文本替换，{{type}} 对应触发类型。{{input}} 仅用于 regex/over 的匹配文本，不会弹出输入框。MCP 试跑传入的 input 是模拟值，校验或试跑成功不能证明真实触发会提供相同输入。
- 若用户希望先按名称或关键词打开再输入，保留该入口，普通交互脚本用 {{subinput:请输入}} 或 QuickCommand 的 await quickcommand.showInputBox(["请输入"]) 收集。明确要求处理剪贴板时才读剪贴板。
- 以下为普通交互运行的源码占位符，执行前替换为文本。编辑器虽隐藏双花括号，写入源码仍须保留。对象整体转成 JSON 文本，可按字段取值。{{usr:变量名}} 引用已配置的用户变量。不要将不可信数据直接拼进可执行代码或 shell 命令。定时、组件、推送和 MCP 试跑不能假定有普通触发和完整替换。
${catalog}`;

module.exports = { script, triggers };
