module.exports = `## widget（桌面组件，可选）

仅 \`program: "html"\` 可用。配置后命令以独立无边框桌面组件窗口显示，随插件启动自动显示、禁用后隐藏（启用状态和窗口位置仅存本机，不同步）：
- 不注册 uTools 触发词：\`features.cmds\` 固定为 \`[]\`，\`output\` 固定为 \`"html"\`，\`features.mainPush\` 固定为 \`false\`
- \`width\`：整数 120～2400，默认 320
- \`height\`：整数 80～1600，默认 220
- \`alwaysOnTop\`：布尔值，\`true\` 置顶、\`false\` 普通窗口，默认 \`false\`（组件悬浮工具栏也可随时切换）
- \`transparent\`：布尔值，是否透明背景，默认 \`false\`
- 退出桌面组件模式时在更新中传 \`widget: null\``;
