export const otherCommands = {
  label: "其他功能",
  icon: "more_horiz",
  defaultOpened: false,
  commands: [
    {
      value: "quickcomposer.pressRecordedControl",
      label: "点击录制控件",
      asyncMode: "await",
      neverHasOutput: true,
      config: [
        { component: "VariableInput", label: "应用标识" },
        { component: "VariableInput", label: "控件标识" },
      ],
    },
    {
      value: "quickcomposer.focusRecordedWindow",
      label: "切换录制窗口",
      asyncMode: "await",
      neverHasOutput: true,
      config: [
        { component: "VariableInput", label: "应用标识" },
        { component: "VariableInput", label: "窗口 ID" },
      ],
    },
    {
      value: "quickcommand.asyncSleep",
      label: "添加延时",
      asyncMode: "await",
      config: [
        {
          label: "延迟的毫秒数",
          component: "NumberInput",
          min: 0,
          step: 100,
          icon: "schedule",
          defaultValue: 500,
        },
      ],
    },
  ],
};
