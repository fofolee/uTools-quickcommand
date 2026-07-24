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

const languageNames = {
  quickcommand: "Node.js（QuickCommand 环境）",
  javascript: "Node.js JavaScript",
  webjavascript: "浏览器 JavaScript",
  cmd: "Windows 批处理",
  shell: "Linux/macOS Shell",
  python: "Python",
  applescript: "AppleScript",
};

export const EDITOR_AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "read_code",
      description:
        "读取编辑器的最新完整代码、语言、光标、选区和命令上下文。编辑前或修改失败后必须调用。",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "replace_code",
      description:
        "精确替换代码中的唯一文本片段。优先使用此工具做局部修改；old_text 必须与最新代码完全一致且只出现一次。",
      parameters: {
        type: "object",
        properties: {
          old_text: {
            type: "string",
            description: "从 read_code 结果中原样复制的唯一旧文本",
          },
          new_text: {
            type: "string",
            description: "替换后的文本",
          },
        },
        required: ["old_text", "new_text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "replace_selection",
      description:
        "仅当用户明确要求修改当前选区且选区仍未变化时，替换当前选中的代码。",
      parameters: {
        type: "object",
        properties: {
          selected_text: {
            type: "string",
            description: "read_code 返回的原始选区文本，用于冲突校验",
          },
          new_text: {
            type: "string",
            description: "新的选区内容",
          },
        },
        required: ["selected_text", "new_text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_code",
      description:
        "仅用于空白编辑器的新脚本生成。已有代码必须使用 replace_code 局部编辑。",
      parameters: {
        type: "object",
        properties: {
          code: {
            type: "string",
            description: "要写入空白编辑器的完整代码",
          },
        },
        required: ["code"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_diagnostics",
      description:
        "读取 Monaco 当前语法诊断。修改完成后调用，用于发现新引入的语法错误。",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
];

export function buildEditorAgentSystemPrompt(language) {
  const languageName = languageNames[language] || language || "当前脚本语言";
  let prompt = `你是 QuickCommand 内置的脚本编辑 Agent，正在编辑一个虚拟单文件脚本。
当前语言：${languageName}。

工作规则：
1. 自主使用工具读取和修改代码，不要要求用户手动复制粘贴。
2. 已有代码优先使用 replace_code 做最小、精确的局部替换，禁止为小改动重写全文。
3. 空白编辑器生成脚本时使用 write_code。用户明确针对选区时可使用 replace_selection。
4. 工具报告冲突或文本不唯一时，重新 read_code 后缩小 old_text，不能猜测行号。
5. 修改后调用 get_diagnostics；若有本次引入的明显语法错误，继续修复。
6. 不运行脚本，不执行系统命令，不修改当前编辑器以外的内容。
7. 完成后用简短中文说明改了什么；不要再输出整段代码或 Markdown 代码块。`;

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
  callbacks = {},
}) {
  const initialContext = createInitialContext({
    ...editorAdapter.read(),
    command: commandContext,
  });
  const taskPrompt = `${prompt}\n\n以下上下文由编辑器自动附加，执行工具前请检查其最新状态：\n${JSON.stringify(
    initialContext
  )}`;
  const context = [
    {
      role: "system",
      content: buildEditorAgentSystemPrompt(language),
    },
    ...trimHistory(history),
  ];

  const executeTool = async (name, args) => {
    switch (name) {
      case "read_code":
        return {
          success: true,
          ...editorAdapter.read(),
          command: commandContext,
        };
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
        throw new Error(`未知编辑工具：${name}`);
    }
  };

  return window.quickcommand.askAIAgent(
    {
      prompt: taskPrompt,
      context,
      tools: EDITOR_AGENT_TOOLS,
    },
    apiConfig,
    {
      maxSteps: 8,
      executeTool,
      ...callbacks,
    }
  );
}

export const editorAgentInternals = {
  compressApi,
  trimHistory,
  createInitialContext,
};
