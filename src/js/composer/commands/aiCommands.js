import { targetActions } from "../targetActions.js";

export const aiCommands = {
  label: "AI操作",
  icon: "smart_toy",
  defaultOpened: false,
  commands: [
    {
      value: "quickcommand.askAI",
      label: "AI问答",
      asyncMode: "await",
      icon: "chat",
      component: "AskAIEditor",
      outputs: {
        label: "结果对象",
        suggestName: "aiResponse",
        structure: {
          success: {
            label: "是否成功",
            suggestName: "isAiResponseSuccess",
          },
          result: {
            label: "响应内容",
            suggestName: "aiResponseContent",
          },
          error: {
            label: "错误信息",
            suggestName: "aiResponseError",
          },
        },
      },
    },
    {
      value: "quickcommand.classifyAI",
      label: "AI 分类",
      icon: "account_tree",
      keywords: "智能分类 意图识别 分支 路由",
      description:
        "按输入内容选择一个分类分支。sections 中 label 是类别名称，match 是分类描述文本，最后一个其他分支不设 match。",
    },
    {
      value: "quickcommand.locateAI",
      label: "AI 屏幕元素定位",
      icon: "center_focus_strong",
      keywords: "视觉识别 截图 坐标 找图 按钮",
      description:
        "视觉模型定位。screen 主屏幕，window 当前窗口，region 指定区域，image 传入图片。找到后可选鼠标操作，传入图片时仅定位。",
      asyncMode: "await",
      config: [
        { label: "目标元素", component: "VariableInput", required: true },
        {
          label: "定位范围",
          component: "QSelect",
          defaultValue: "screen",
          options: [
            { label: "主屏幕", value: "screen" },
            { label: "当前窗口", value: "window" },
            { label: "指定区域", value: "region" },
            { label: "传入图片", value: "image" },
          ],
        },
        {
          label: "区域 {x,y,width,height} 或图片 Data URL",
          component: "VariableInput",
          defaultValue: "",
        },
        { label: "模型配置 ID", component: "QInput", defaultValue: "" },
        {
          label: "找到后",
          component: "QSelect",
          defaultValue: "none",
          options: targetActions,
        },
      ],
      outputs: {
        label: "定位结果",
        suggestName: "location",
        structure: {
          found: { label: "是否找到", suggestName: "found" },
          x: { label: "中心 X", suggestName: "centerX" },
          y: { label: "中心 Y", suggestName: "centerY" },
          rect: { label: "元素区域", suggestName: "rect" },
        },
      },
    },
  ],
};
