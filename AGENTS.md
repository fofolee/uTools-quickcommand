# Git 提交规范

本仓库的每次提交都使用 `type(scope): 中文描述` 格式，包括用户只说“commit”或“提交当前修改”时。

- `type` 用小写英文表示改动类型，如 `feat`（新功能）、`fix`（修复）、`perf`（性能优化）、`style`（样式）、`refactor`（重构）、`test`（测试）、`docs`（文档）。
- `scope` 必填，用小写英文标明主要影响模块，优先沿用仓库已有命名，如 `composer`、`recorder`、`runtime`、`ai`、`home`、`ui`。
- 使用半角括号和半角冒号，冒号后留一个空格。用简洁中文说明具体改动，可保留 API 名称等英文术语。
- 提交前核对待提交内容与标题是否一致，提交后用 `git log -1 --format=%s` 确认标题格式。

示例

```text
fix(runtime): 修复异步命令提前结束导致的输出丢失
feat(recorder): 支持录制 macOS 窗口控件操作
```
