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
