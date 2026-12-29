/**
 * 快捷命令的数据结构说明，qc_get_environment 直接返回这段文本给 AI Agent
 */
module.exports = `# 快捷命令数据结构

一条命令就是一个 JSON 对象，字段如下：

{
  "program": "quickcommand",
  "cmd": "脚本内容",
  "features": {
    "code": "key_1a2b3c4d",
    "explain": "命令名称（uTools 搜索框里显示的名字，不能为空）",
    "cmds": ["触发关键词", { "type": "regex", "label": "名称", "match": "/^https?:\\\\/\\\\//i" }],
    "platform": ["win32", "darwin", "linux"],
    "mainPush": false,
    "icon": ""
  },
  "output": "text",
  "tags": ["日常"]
}

## program（执行方式）

- quickcommand：JavaScript，跑在插件沙箱里，可以用 quickcommand.* / utools.* / fs / require 等，通过 console.log 输出，输入优先读取 quickcommand.payload。异步脚本用返回 Promise 的表达式，例如 (async()=>{ ... })()
- quickcomposer：可视化编排，内容在 flows 数组里（见下文）
- html：HTML 页面，默认输出 html。Agent/MCP 运行时会在隐藏沙箱中静默执行并返回日志与报错，不弹出窗口。
- shell / applescript / cmd / powershell / python / javascript / ruby / php / c / csharp / lua / perl：对应语言的脚本文件
- custom：自定义解释器，额外需要 customOptions: { bin, argv, ext }

除了 quickcomposer，其它 program 都要求 cmd 是脚本正文，额外可选：
- scptarg：命令行参数
- charset: { scriptCode: "gbk", outputCode: "gbk" }（Windows 中文环境常见）

## features

- code：命令的唯一标识，由插件生成。创建时不用填（填了也会重新生成），更新时不要改这个字段。
- explain：必填，同时会作为匹配规则的 label
- cmds：省略或 [] 默认按名称触发，改名后跟随。指定自定义规则后只按规则触发，需要保留名称请显式加入。数组中，每个元素是「触发方式」：
  - 字符串：关键词，如 "翻译"
  - { type: "regex", match: "/^\\\\d+$/i" }：正则匹配主输入框或选中的文本
  - { type: "over" }：匹配任意文本（未被其它插件占用时）
  - { type: "files", fileType: "file"|"directory", extensions: ["png","jpg"], match: "/\\\\.png$/i" }
  - { type: "img" }：匹配剪贴板图片
  - { type: "window", match: { app: ["chrome.exe"], title: "/github/", class: ["..." ] } }：匹配当前活动窗口
  - 多种类型混用时会自动变成 "professional"
- platform：命令生效的系统，新建默认三个平台都生效，更新省略沿用原配置
- mainPush：为 true 时命令出现在 uTools 主输入框的推送列表里（输出类型会被限制）
- icon：新建命令时在 command 外层传 icon={"type":"icons8","keywords":["color picker","eyedropper"]}，按功能提炼 1～3 个通用英文短词组，按顺序搜索 Icons8 Color 首图。无关键词时使用命令名。不要发送私密内容。新建时遵守自动匹配开关，{"type":"default"} 跳过匹配。
- 自带 Logo 优先。外层 icon 可传 {"type":"file","value":"/tmp/logo.png"}，也支持 svg、url、base64，最终嵌入 PNG Data URL（上限 32KB），不保留路径。features.icon 仍支持内置相对路径或 PNG Data URL。普通更新保留图标，明确换图时再传 icon。iconStatus=generating 时用 qc_get_command 查看状态和最新 revision，failed 表示匹配失败并保留原图。

## output（输出方式）

- text（默认）：在 uTools 窗口显示
- html：按 HTML 渲染
- nothing：忽略输出且不关闭窗口
- ignore：忽略输出并隐藏窗口
- terminal：在终端显示
- clip：复制到剪贴板
- send：发送到当前活动窗口
- notice：发送系统通知

## tags

字符串数组，如 ["日常", "图片"]，留空则归入「未分类」。

## widget（桌面组件，可选）

仅 \`program: "html"\` 可用。配置后命令以独立无边框桌面组件窗口显示，随插件启动自动显示、禁用后隐藏（启用状态和窗口位置仅存本机，不同步）：
- 不注册 uTools 触发词：\`features.cmds\` 固定为 \`[]\`，\`output\` 固定为 \`"html"\`，\`features.mainPush\` 固定为 \`false\`
- \`width\`：整数 120～2400，默认 320
- \`height\`：整数 80～1600，默认 220
- \`alwaysOnTop\`：布尔值，\`true\` 置顶、\`false\` 普通窗口，默认 \`false\`（组件悬浮工具栏也可随时切换）
- \`transparent\`：布尔值，是否透明背景，默认 \`false\`
- 可用 API：\`quickcommand.runCode\`、平台脚本（\`runAppleScript\`/\`runPowerShell\`/\`runVbs\`/\`runInTerminal\`/\`kill\`）、\`userData\`、\`loadRemoteScript\`、剪贴板、\`htmlParse\`/\`markdownParse\`、\`downloadFile\`/\`uploadFile\`、\`askAI\`、\`asyncSleep\`、\`showMessageBox\`（系统通知）、\`showSystem*Box\` / \`showProcessBar\` 以及精简版 \`utools\`
- 不可用 API：主窗口弹窗（\`showInputBox\`/\`showButtonBox\`/\`showConfirmBox\`/\`showTextArea\`/\`showSelectList\`/\`updateSelectList\`/\`showWaitButton\`/\`closeWaitButton\`/\`listenKeydown\`/\`removeListener\`）、\`sleep\`、\`enterData\`/\`payload\`、\`require\`、\`quickcomposer\`
- 退出桌面组件模式时在更新中传 \`widget: null\`

示例：
{
  "program": "html",
  "cmd": "<div style='padding:12px'>Hello Widget</div>",
  "features": { "explain": "桌面示例" },
  "output": "html",
  "widget": { "width": 260, "height": 140, "alwaysOnTop": false, "transparent": false }
}

## flows（quickcomposer 专用）

可视化编排的内容，结构复杂且随版本变化，**不要凭空生成**。先用 read_canvas 读取指南并创建草稿，外部调用后续工具时带上 draftId。通过 query_nodes 查定义、edit_canvas 构建草稿、run_canvas 校验或试运行、qc_create_flow_command 保存。没有这些工具时从已有编排读取 flows。编排使用 program=quickcomposer 和 flows，脚本使用对应 program 和 cmd，不要混用。

## 示例一：JavaScript 脚本命令

{
  "program": "quickcommand",
  "cmd": "console.log(quickcomposer.data.string.reverse(quickcommand.payload || 'Hello'))",
  "features": { "explain": "反转字符串" },
  "output": "text",
  "tags": ["日常"]
}

## 示例二：Shell 命令

{
  "program": "shell",
  "cmd": "ls -la ~/Downloads | head -20",
  "features": {
    "explain": "列出下载目录",
    "cmds": [{ "type": "over", "label": "列出下载目录" }]
  },
  "output": "text",
  "tags": []
}

## 开发流程
脚本指南缺少的接口再批量查 qc_api。用 qc_run_command 传 command 和 validateOnly=true 校验，去掉 validateOnly 实跑，确认后 qc_create_command。调试时看 logs、output、error、durationMs。仅等待脚本返回的 Promise，超时不会中止脚本。不要将不可信输入直接插入 {{input}}。
更新前 qc_get_command，传回 revision 避免并发覆盖。qc_update_command 支持旧文本唯一替换或合并配置。qc_get_versions、qc_restore_version 共用编辑器的脚本版本历史，不恢复触发等配置。

## 返回值约定

所有工具都返回对象：成功是 { ok: true, ... }，失败是 { ok: false, error: "原因" }，写操作的参数不合法时额外返回 errors: [{ path: "features.cmds[0].type", got: "regexp", allow: ["key","regex","over","img","files","window","professional"] }]，照着 errors 改参数重试即可。

## 内置命令

插件自带一批 code 以 default_ 开头的默认命令，它们不落库、不参与 Qc 的读写，qc_list_commands 不会列出它们，也不能修改或删除。用户想调整内置命令时，用 qc_create_command 新建一条自己的即可。
`;
