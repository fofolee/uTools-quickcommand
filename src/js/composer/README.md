# 画布编排

桌面命令编辑器、独立编排页和 Web 调试页共用 `src/components/composer/CommandComposer.vue`。页面入口负责加载和保存命令，画布通过 `v-model` 和 `action` 事件传递数据。

| 位置 | 用途 |
| --- | --- |
| `src/components/composer/canvas/` | 节点库、画布、属性编辑、流程管理、代码导入与录制 |
| `src/components/composer/common/` | 参数输入和各领域编辑器复用的控件 |
| `src/css/composer.css` | 画布及弹出层共用的样式，作用域为 `.composer-canvas` |
| `canvas/` | Vue 文档状态、节点摘要和异步预览 |
| `core/` | 流程模型、布局、作用域、编译、脚本解析和历史数据升级 |
| `commands/`、`catalog.js` | 操作定义、分类、查找和创建节点 |
| `recording/` | 录制事件归并、生成步骤和识别脚本 |
| `runtime.js` | 执行入口，先升级历史流程，再编译 |

## 新增操作

1. 在 `plugin/lib/quickcomposer/` 对应分类实现并导出方法。新增分类时同步更新该目录的 `index.js`，公开 API 同步维护 `src/plugins/monaco/types/` 下的声明。
2. 在 `commands/` 对应分类添加定义。普通参数使用 `config`，子操作使用 `subCommands`。新增分类要加入 `commands/index.js`。录制与脚本导入统一通过 `catalog.lookup` 查询操作。
3. 需要专用编辑器时，在 `src/components/composer/` 的对应分类添加 Vue 组件，在 `cardComponents.js` 注册同名异步组件，并在操作定义中填写 `component`。更新模型时保留 `argvs`、`code`、`summary` 和适用的 `subCommand`。变量输入可复用 `common/VariableInput.vue`。
4. 涉及新控制结构时，同时核对 `core/document.js`、编译与脚本导入。输出引用通过固定 ID 关联。历史命令由 `core/legacy.js` 转换，避免更改已保存的字段含义。核心模块使用带文件扩展名的相对路径，便于 Node 测试及预览 Worker 直接加载。

运行 `npm test` 验证编译和往返。浏览器验收见 [Web 调试说明](../../../scripts/web/README.md)。

## AI 绘制

首页在第一次成功编辑时将编排快照写入当前对话的本机存储。下一轮调用 `read_canvas` 读取快照，创建成功或删除对话时清理。首页常规脚本请求不会携带快照。外部 MCP 使用独立的 `draftId`，不读写首页快照。

长脚本可用 `read_canvas({id, range: {query}})` 定位原文，再用 `patch_script` 传入节点 id、唯一 oldText 和替换内容 newText。每批修改仍在副本上完整编译。输入数组按数组传入，键值对按对象传入，`$parts` 仅用于拼接字符串。运行编排后 `recentNodes` 保留最近八个节点的位置与值类型，`lastNode` 表示最后进入的节点，异步错误需结合日志定位。

画布和首页助手共用 `js/ai/canvasAgent.js` 的工具。通过 `query_nodes` 搜索节点并按操作名查询参数，通过 `read_canvas` 获取结构或单个节点配置，再由 `edit_canvas` 在副本上应用一组修改。编译通过后才更新草稿。画布应用草稿会创建一个可撤销的快照。首页创建编排命令时使用 `qc_create_flow_command`，内部沿用命令校验和写入权限。

`aiCatalog.js` 读取画布节点库和表单定义。普通节点、子操作和预设跟随节点库更新。专用编辑器复用 `defaultArgvs` 和 `generateCode`，它们应当能在组件挂载前使用。采用 setup 的编辑器可以像 `UBrowserEditor.vue` 一样导出 `createForm`。离线浏览器测试 `tests/webCanvasAgent.cjs` 会逐项查询并编译，必填参数样例放在测试中。

## AI 问答的模型配置

- 编排节点只保存 `{ configId }` 或 `{}`。运行时按 ID 使用本地最新配置，空配置使用 AI 设置中的第一个模型。
- 加载、导入和保存编排时，旧内嵌配置与本机找不到的 ID 统一转成 `{}`，同步清理表单和执行代码。分享直接保留本机有效 ID，接收方无匹配时使用自己的默认模型。模型在运行前被删除时也会回退。
- 显式引用的上游变量和独立手写脚本仍可以提供完整的 API 配置。分享前请自行检查自定义代码、变量和图片。
- OpenAI 兼容服务通常填至版本路径，例如 `https://example.com/v1`。完整对话地址可写成 `https://example.com/custom/invoke?version=3#` 并手动填写模型 ID。末尾的 `#` 只控制 URL 拼接。

### AI 参数读写

- `query_nodes` 和 `read_canvas` 只向模型提供 JSON 值、`$ref`、`$parts`、`$expr` 和 `$omit`。表单内部的 `__varInputVal__` 由 `core/aiValues.js` 转换。引用字段用 `{"$ref":"实例","path":"port"}`，字符串选择器直接写 `"body"`。
- 普通节点在 `args` 中按顺序传参。字段的 `required`、数值范围、选项、嵌套控件等同时用于查询与校验。动态引用的值在运行时才能确定，接收端仍要检查参数。专用编辑器在 `argvs` 中提供表单值，代码由组件生成。
- 旧草稿恢复和 v2 编排载入时，在内存中拆解历史误写的变量包装，保留引用 ID 和路径。无法识别的包装应提示重新填写，不把字符串作为代码执行。
