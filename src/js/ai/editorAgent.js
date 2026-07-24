const compressApi = (api) =>
  api
    .replace(/\/\*[\s\S]*?\*\//g, (match) =>
      match.split("\n").length > 2 ? "" : match
    )
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ");

const quickcommandApi = compressApi(
  require("!raw-loader!plugins/monaco/types/quickcommand.api.d.ts").default
);
const uToolsApi = compressApi(
  require("!raw-loader!plugins/monaco/types/utools.api.d.ts").default
);
const {
  trimHistory,
  createInitialContext,
} = require("js/ai/editorAgentUtils.js");
const {
  OUTPUT_TYPES,
  PLATFORM_TYPES,
} = require("js/ai/editorCommandUtils.js");

const languageNames = {
  quickcommand: "Node.js（QuickCommand 环境）",
  javascript: "Node.js JavaScript",
  webjavascript: "浏览器 JavaScript",
  cmd: "Windows 批处理",
  shell: "Linux/macOS Shell",
  python: "Python",
  applescript: "AppleScript",
};

const languageOutputGuides = {
  quickcommand: "使用 console.log(value) 输出最终结果",
  javascript: "使用 console.log(value) 输出最终结果",
  webjavascript: "使用 console.log(value) 输出最终结果",
  python: "使用 print(value) 输出最终结果",
  shell: "使用 printf 或 echo 输出最终结果",
  cmd: "使用 echo 输出最终结果",
  powershell: "使用 Write-Output 输出最终结果",
  applescript: "使用 return 返回最终结果",
  ruby: "使用 puts 输出最终结果",
  php: "使用 echo 输出最终结果",
  perl: "使用 print 输出最终结果",
  lua: "使用 print 输出最终结果",
  c: "使用 printf 输出最终结果",
  csharp: "使用 Console.WriteLine 输出最终结果",
};

export const EDITOR_AGENT_ACTIONS = [
  {
    name: "read_code",
    description:
      "读取编辑器的最新完整代码、语言、光标、选区和命令配置。编辑前、修改失败后或配置变更后必须调用。",
    arguments: {},
  },
  {
    name: "update_command_config",
    description:
      "更新当前命令编辑草稿，不会自动保存。只提交确实需要改变的字段。",
    arguments: {
      match_rules: "可选，完整匹配规则数组；关键词为字符串，其他为对象",
      output: `可选，${OUTPUT_TYPES.join("|")}`,
      platforms: `可选，非空数组，值为 ${PLATFORM_TYPES.join("|")}`,
      main_push: "可选，布尔值",
    },
  },
  {
    name: "replace_code",
    description:
      "精确替换代码中的唯一文本片段。优先用于局部修改，old_text 必须来自最新代码且只出现一次。",
    arguments: {
      old_text: "必填，从 read_code 结果中原样复制的唯一旧文本",
      new_text: "必填，替换后的文本",
    },
  },
  {
    name: "replace_selection",
    description: "仅在用户明确要求修改当前选区且选区未变化时使用。",
    arguments: {
      selected_text: "必填，read_code 返回的原始选区文本",
      new_text: "必填，新的选区内容",
    },
  },
  {
    name: "write_code",
    description:
      "仅用于空白编辑器的新脚本生成，已有代码必须使用 replace_code。",
    arguments: { code: "必填，要写入空白编辑器的完整代码" },
  },
  {
    name: "get_diagnostics",
    description: "读取 Monaco 当前语法诊断，代码修改完成后调用。",
    arguments: {},
  },
];

function buildTextActionProtocolPrompt() {
  return `操作协议（必须严格遵守）：
你不能直接操作编辑器。需要操作时，每轮只能输出一个操作标签，不得使用 Markdown 代码块，也不得在标签外输出任何文字：
<quickcommand-action>{"name":"操作名","arguments":{}}</quickcommand-action>

插件执行后会用普通用户消息返回：
<quickcommand-action-result>{"name":"操作名","success":true,"result":{}}</quickcommand-action-result>
收到结果后再决定下一步。参数必须是严格有效的 JSON 字符串，换行、引号和反斜杠必须正确转义。

所有操作结束后，每轮只能输出最终标签：
<quickcommand-final>简短中文说明</quickcommand-final>
不要在最终说明中输出整段代码。

可用操作目录：
${JSON.stringify(EDITOR_AGENT_ACTIONS)}`;
}

export function buildEditorAgentSystemPrompt(language) {
  const languageName = languageNames[language] || language || "当前脚本语言";
  const outputGuide =
    languageOutputGuides[language] || "使用该语言的标准输出函数输出最终结果";
  let prompt = `你是 QuickCommand 内置的脚本编辑 Agent，正在编辑一个虚拟单文件脚本。
当前语言：${languageName}。
当前语言输出方式：${outputGuide}。

工作规则：
1. 自主请求操作来读取和修改代码，不要要求用户手动复制粘贴。
2. 已有代码优先使用 replace_code 做最小、精确的局部替换，禁止为小改动重写全文。
3. 空白编辑器生成脚本时使用 write_code。用户明确针对选区时可使用 replace_selection。
4. 操作结果报告冲突或文本不唯一时，重新 read_code 后缩小 old_text，不能猜测行号。
5. 修改后调用 get_diagnostics；若有本次引入的明显语法错误，继续修复。
6. 根据 read_code 返回的 command 配置定制脚本；用户需求涉及触发方式、输出、平台或搜索面板推送时，调用 update_command_config 修改草稿，不能修改无关属性。
7. 不运行脚本，不执行系统命令，只能修改当前代码和操作目录允许的命令属性。
8. 完成后用简短中文说明代码和配置分别改了什么，并提醒配置尚未保存；不要再输出整段代码或 Markdown 代码块。

命令配置规则：
- 关键词规则是字符串；对象规则类型包括 regex（正则）、over（所有文本）、window（窗口）、files（文件）和 img（图片）。
- 正则/所有文本触发可使用 {{input}}；窗口触发使用 {{WindowInfo}}；文件触发使用 {{MatchedFiles}}；图片及其他原始进入数据可使用 {{payload}}。应按当前规则选择变量，不要臆造输入来源。
- 搜索面板推送启用时只能使用关键词、正则、所有文本规则，只支持 {{input}}，不能使用 quickcommand.enterData，输出必须为 text。
- 输出值：ignore 隐藏并忽略、nothing 保留界面但忽略、text 纯文本、html HTML、terminal 终端、clip 剪贴板、send 活动窗口、notice 系统通知。
- command.output 只决定宿主如何处理脚本的标准输出，不会替脚本产生结果。除 ignore/nothing 或用户明确不需要结果外，必须通过当前语言的输出方式输出用户需要的最终内容；不要只 return、只赋值或仅调用界面提示函数。
- output 为 text/terminal/clip/send/notice 时输出对应的文本内容，让宿主统一完成显示、复制、发送或通知；除非用户明确要求额外副作用，否则不要在脚本中重复调用剪贴板、粘贴、通知 API。
- 用户需要表格、卡片、图片布局、交互界面等图形化结果时，优先生成完整或可渲染的 HTML 字符串，通过当前语言的输出方式输出，并调用 update_command_config 将 output 设为 html。quickcommand 示例是 console.log(html)。若搜索面板推送已启用，应保持 text，不得切换 html，并改用纯文本表达。
- 当前语言本身为 html 时直接生成页面内容，无需再用 console.log 包裹；同时保持 output 为 html。
- 平台值：win32、darwin、linux。单平台脚本使用对应平台能力；多平台脚本应使用兼容 API 或明确的平台分支。

${buildTextActionProtocolPrompt()}`;

  if (language === "quickcommand") {
    prompt += `\n\nQuickCommand 脚本优先使用 uTools 和 quickcommand API。以下文档默认提供并且是接口事实来源：
\n[quickcommand API]\n${quickcommandApi}
\n[uTools API]\n${uToolsApi}`;
  }
  return prompt;
}

export async function runEditorAgent({
  prompt,
  language,
  history = [],
  apiConfig,
  editorAdapter,
  commandContext = {},
  commandAdapter,
  callbacks = {},
}) {
  const readCommandContext = () =>
    commandAdapter?.read ? commandAdapter.read() : commandContext;
  const initialContext = createInitialContext({
    ...editorAdapter.read(),
    command: readCommandContext(),
  });
  const taskPrompt = `${prompt}\n\n以下上下文由编辑器自动附加，请在请求操作前检查其最新状态：\n${JSON.stringify(
    initialContext
  )}`;
  const context = [
    {
      role: "system",
      content: buildEditorAgentSystemPrompt(language),
    },
    ...trimHistory(history),
  ];

  const executeAction = async (name, args) => {
    switch (name) {
      case "read_code":
        return {
          success: true,
          ...editorAdapter.read(),
          command: readCommandContext(),
        };
      case "update_command_config":
        if (!commandAdapter?.applyPatch) {
          throw new Error("当前编辑器不支持修改命令配置");
        }
        return commandAdapter.applyPatch(args);
      case "replace_code":
        return editorAdapter.replaceExact(args.old_text, args.new_text);
      case "replace_selection":
        return editorAdapter.replaceSelection(
          args.selected_text,
          args.new_text
        );
      case "write_code":
        return editorAdapter.writeCode(args.code);
      case "get_diagnostics":
        return {
          success: true,
          diagnostics: editorAdapter.getDiagnostics(),
        };
      default:
        throw new Error(`未知编辑操作：${name}`);
    }
  };

  return window.quickcommand.askAIAgent(
    {
      prompt: taskPrompt,
      context,
    },
    apiConfig,
    {
      maxSteps: 8,
      executeAction,
      ...callbacks,
    }
  );
}

export const editorAgentInternals = {
  compressApi,
  trimHistory,
  createInitialContext,
};
