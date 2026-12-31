import { newVarInputVal } from "js/composer/varInputValManager";

const windowOutputStructure = {
  name: { label: "应用名称", suggestName: "appName" },
  displayedName: {
    label: "应用显示名称",
    suggestName: "appDisplayName",
  },
  path: { label: "应用路径", suggestName: "appPath" },
  version: { label: "应用版本", suggestName: "appVersion" },
  pid: { label: "应用进程ID", suggestName: "appPid" },
  backgroundOnly: {
    label: "是否后台运行",
    suggestName: "appBackgroundOnly",
  },
  visible: { label: "是否可见", suggestName: "appVisible" },
  frontmost: { label: "是否前台运行", suggestName: "appFrontmost" },
  window: {
    label: "窗口信息",
    name: { label: "窗口名称", suggestName: "windowName" },
    title: { label: "窗口标题", suggestName: "windowTitle" },
    index: { label: "窗口索引", suggestName: "windowIndex" },
    position: {
      label: "窗口位置",
      placeholder: "数组，分别为 x 坐标，y 坐标",
      suggestName: "windowPosition",
    },
    size: {
      label: "窗口大小",
      placeholder: "数组，分别为 宽度，高度",
      suggestName: "windowSize",
    },
    minimized: {
      label: "是否最小化",
      suggestName: "windowMinimized",
    },
    fullscreen: {
      label: "是否全屏",
      suggestName: "windowFullscreen",
    },
  },
};

function macTool(key, label, icon, keywords, description, output, ...config) {
  return {
    value: "quickcomposer.macos.tools." + key,
    label,
    icon,
    keywords,
    description,
    config,
    asyncMode: "await",
    outputs: { label: output, suggestName: key + "Result" },
  };
}
function appField() {
  return { ...textField("应用名称或 Bundle ID"), options: { macApp: true } };
}
function textField(label, property) {
  return {
    label,
    component: "VariableInput",
    ...(property && {
      options: {
        dialog: { type: "open", options: { properties: [property] } },
      },
    }),
  };
}

function windowFields() {
  return [appField(), textField("窗口标题（留空用活动窗口）")];
}
function indexField() {
  return {
    component: "NumberInput",
    label: "匹配序号",
    defaultValue: 1,
    min: 1,
    step: 1,
  };
}
export const macElementTypes = [
  { label: "网页区域", value: "AXWebArea" },
  { label: "标题", value: "AXHeading" },
  { label: "选项卡", value: "AXTabButton" },
  { label: "按钮", value: "AXButton" },
  { label: "复选框", value: "AXCheckBox" },
  { label: "单选按钮", value: "AXRadioButton" },
  { label: "链接", value: "AXLink" },
  { label: "弹出按钮", value: "AXPopUpButton" },
  { label: "文本", value: "AXStaticText" },
  { label: "输入框", value: "AXTextField" },
  { label: "多行输入框", value: "AXTextArea" },
  { label: "组合框", value: "AXComboBox" },

  { label: "列表行", value: "AXRow" },
  { label: "列表", value: "AXList" },
  { label: "表格", value: "AXTable" },
  { label: "单元格", value: "AXCell" },
  { label: "图像", value: "AXImage" },
  { label: "滑块", value: "AXSlider" },
  { label: "滚动区域", value: "AXScrollArea" },
  { label: "分组", value: "AXGroup" },
  { label: "工具栏", value: "AXToolbar" },
  { label: "窗口", value: "AXWindow" },
];
function elementFields() {
  return [
    ...windowFields(),
    {
      label: "控件类型",
      component: "QSelect",
      defaultValue: "AXTabButton",
      options: macElementTypes,
    },
    textField("控件名称"),
    indexField(),
  ];
}

export const macosCommands = {
  label: "Mac自动化",
  icon: "laptop_mac",
  defaultOpened: false,
  commands: [
    {
      value: "quickcomposer.macos.app.getFrontmost",
      label: "应用及窗口控制",
      icon: "apps",
      asyncMode: "await",
      subCommands: [
        {
          value: "quickcomposer.macos.app.getFrontmost",
          label: "获取前台应用",
          icon: "front_hand",
          outputs: {
            label: "前台应用信息",
            suggestName: "frontmostApp",
            structure: windowOutputStructure,
          },
        },
        {
          value: "quickcomposer.macos.app.getRunningApps",
          label: "获取活动应用",
          icon: "list",
          outputs: {
            label: "活动应用列表",
            suggestName: "runningApps",
          },
        },
        {
          value: "quickcomposer.macos.app.launch",
          label: "启动或激活应用",
          keywords: "打开软件 打开应用 启动程序 打开程序 激活应用",
          icon: "launch",
          config: [{ ...appField(), options: { macApp: "id" } }],
        },
        {
          value: "quickcomposer.macos.app.quit",
          label: "退出应用",
          icon: "close",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
        },
        {
          value: "quickcomposer.macos.app.hide",
          label: "隐藏应用",
          icon: "visibility_off",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
        },
        {
          value: "quickcomposer.macos.app.show",
          label: "显示应用",
          icon: "visibility",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
        },
        {
          value: "quickcomposer.macos.app.minimize",
          label: "最小化窗口",
          icon: "minimize",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
        },
        {
          value: "quickcomposer.macos.app.maximize",
          label: "最大化窗口",
          icon: "maximize",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
        },
        {
          value: "quickcomposer.macos.app.getWindows",
          label: "获取窗口信息",
          icon: "window",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
          outputs: {
            label: "窗口信息",
            suggestName: "windows",
            structure: [windowOutputStructure],
          },
        },
        {
          value: "quickcomposer.macos.app.getScriptDictionary",
          label: "获取应用脚本字典",
          icon: "code",
          config: [
            {
              label: "应用名称",
              component: "VariableInput",
              icon: "apps",
              width: 12,
              placeholder: "输入应用名称，如 Finder",
            },
          ],
          outputs: {
            label: "应用脚本字典",
            suggestName: "appScriptDictionary",
            structure: {
              commands: {
                label: "命令列表",
                suggestName: "appCommands",
                placeholder: "数组",
              },
              properties: {
                label: "属性列表",
                suggestName: "appProperties",
                placeholder: "数组",
              },
              summary: {
                label: "概要信息",
                totalCommands: {
                  label: "命令总数",
                  suggestName: "appTotalCommands",
                },
                totalProperties: {
                  label: "属性总数",
                  suggestName: "appTotalProperties",
                },
                hasScriptingSupport: {
                  label: "是否支持脚本",
                  suggestName: "appHasScriptingSupport",
                },
              },
            },
          },
        },
      ],
    },
    {
      value: "quickcomposer.macos.system.setVolume",
      label: "系统管理",
      icon: "settings",
      asyncMode: "await",
      subCommands: [
        {
          value: "quickcomposer.macos.system.setVolume",
          label: "系统音量",
          icon: "volume_up",
          config: [
            {
              label: "音量",
              component: "NumberInput",
              icon: "volume_up",
              min: 0,
              max: 100,
              step: 10,
              defaultValue: 50,
              width: 12,
            },
          ],
        },
        {
          value: "quickcomposer.macos.system.lockScreen",
          label: "锁定屏幕",
          icon: "lock",
        },
        {
          value: "quickcomposer.macos.system.sleep",
          label: "进入睡眠",
          icon: "bedtime",
        },
        {
          value: "quickcomposer.macos.system.setDockPosition",
          label: "设置Dock位置",
          icon: "dock",
          config: [
            {
              label: "位置",
              component: "ButtonGroup",
              defaultValue: "bottom",
              width: 12,
              options: [
                {
                  label: "底部",
                  value: "bottom",
                },
                {
                  label: "左侧",
                  value: "left",
                },
                {
                  label: "右侧",
                  value: "right",
                },
              ],
            },
          ],
        },
        {
          value: "quickcomposer.macos.system.setDockSize",
          label: "设置Dock大小",
          icon: "dock",
          config: [
            {
              label: "大小",
              component: "NumberInput",
              icon: "dock",
              min: 16,
              max: 128,
              defaultValue: 48,
              width: 12,
            },
          ],
        },
        {
          value: "quickcomposer.macos.system.toggleDockAutohide",
          label: "Dock自动隐藏",
          icon: "dock",
          config: [
            {
              label: "启用",
              component: "CheckButton",
              defaultValue: false,
              icon: "dock",
              width: 12,
            },
          ],
        },
        {
          value: "quickcomposer.macos.system.toggleMenuBarAutohide",
          label: "菜单栏自动隐藏",
          icon: "menu",
          config: [
            {
              label: "启用",
              component: "CheckButton",
              defaultValue: false,
              icon: "menu",
              width: 12,
            },
          ],
        },
        {
          value: "quickcomposer.macos.system.toggleDarkMode",
          label: "深色模式",
          icon: "dark_mode",
          config: [
            {
              label: "启用",
              component: "CheckButton",
              defaultValue: true,
              icon: "dark_mode",
              width: 12,
            },
          ],
        },
      ],
    },
    {
      value: "quickcomposer.macos.finder.getSelection",
      label: "访达管理",
      icon: "folder",
      asyncMode: "await",
      subCommands: [
        {
          value: "quickcomposer.macos.finder.getSelection",
          label: "获取选中项",
          icon: "select_all",
          outputs: {
            label: "选中项",
            suggestName: "selectedItems",
            structure: [
              {
                name: { label: "名称", suggestName: "firstItemName" },
                path: { label: "路径", suggestName: "firstItemPath" },
                kind: { label: "类型", suggestName: "firstItemKind" },
                size: { label: "大小", suggestName: "firstItemSize" },
                created: {
                  label: "创建时间",
                  suggestName: "firstItemCreatedTime",
                },
                modified: {
                  label: "修改时间",
                  suggestName: "firstItemModifiedTime",
                },
              },
            ],
          },
        },
        {
          value: "quickcomposer.macos.finder.getCurrentFolder",
          label: "获取打开的文件夹信息",
          icon: "folder_open",
          outputs: {
            label: "打开的文件夹信息",
            suggestName: "currentFolder",
            structure: {
              name: { label: "名称", suggestName: "currentFolderName" },
              path: { label: "路径", suggestName: "currentFolderPath" },
              kind: { label: "类型", suggestName: "currentFolderKind" },
              created: {
                label: "创建时间",
                suggestName: "currentFolderCreatedTime",
              },
              modified: {
                label: "修改时间",
                suggestName: "currentFolderModifiedTime",
              },
            },
          },
        },
        {
          value: "quickcomposer.macos.finder.setShowHiddenFiles",
          label: "显示隐藏文件",
          icon: "visibility",
          config: [
            {
              label: "显示",
              component: "CheckButton",
              width: 12,
              defaultValue: false,
            },
          ],
        },
        {
          value: "quickcomposer.macos.finder.getWindows",
          label: "获取窗口列表",
          icon: "window",
          outputs: {
            label: "窗口列表",
            suggestName: "finderWindows",
            structure: [
              {
                name: { label: "名称", suggestName: "firstFinderWindowName" },
                index: { label: "索引", suggestName: "firstFinderWindowIndex" },
                bounds: {
                  label: "边界",
                  suggestName: "firstFinderWindowBounds",
                },
                target: { label: "路径", suggestName: "firstFinderWindowPath" },
              },
            ],
          },
        },
        {
          value: "quickcomposer.macos.finder.activateWindow",
          label: "激活窗口",
          icon: "open_in_new",
          config: [
            {
              label: "窗口索引",
              component: "VariableInput",
              icon: "window",
              disableToggleType: true,
              defaultValue: newVarInputVal("var", "1"),
              width: 12,
            },
          ],
        },
      ],
    },
    macTool(
      "listMenus",
      "读取应用菜单",
      "menu",
      "菜单栏 子菜单 列出菜单",
      "需辅助功能权限。先启动应用。路径留空列出顶层菜单，填「显示」列出它的子项。",
      "菜单名称列表",
      appField(),
      textField("上级菜单路径（可选）")
    ),
    macTool(
      "clickMenu",
      "点击应用菜单",
      "touch_app",
      "点击菜单 点击菜单项 菜单栏 子菜单 执行菜单",
      "需辅助功能权限。先启动应用，按显示名称逐级填写，例如「显示 > 科学」。支持多级子菜单。",
      "已点击的菜单路径",
      appField(),
      textField("菜单路径")
    ),
    macTool(
      "listElements",
      "枚举窗口元素",
      "account_tree",
      "控件 输入框 元素树",
      "可选择类型列出整个窗口的匹配元素。保留原树中的 id、父级编号和匹配序号，不读取输入值。",
      "窗口控件",
      ...windowFields(),
      {
        component: "QSelect",
        label: "枚举元素类型",
        defaultValue: "all",
        options: [
          { label: "全部元素", value: "all" },
          { label: "全部可填输入框", value: "input" },
          ...macElementTypes,
        ],
      }
    ),
    macTool(
      "clickText",
      "点击窗口文字",
      "text_fields",
      "OCR 识别文字 点击文字",
      "控件没有名称时，可用本机文字识别点击活动窗口里的文字。按从上到下、从左到右计数，需要屏幕录制和辅助功能权限。",
      "已点击的文字",
      appField(),
      textField("目标文字"),
      indexField()
    ),
    macTool(
      "listButtons",
      "读取窗口按钮",
      "view_list",
      "列出按钮 读取控件",
      "需辅助功能权限。读取指定应用活动窗口中的原生按钮名称。",
      "按钮名称列表",
      appField()
    ),
    macTool(
      "pressButton",
      "点击窗口按钮",
      "smart_button",
      "点击按钮 点击控件 按名称点击",
      "需辅助功能权限。激活应用后等待最多 5 秒，同名按钮有多个时停止。",
      "已点击的按钮名称",
      appField(),
      textField("按钮名称"),
      {
        label: "同名浮窗已聚焦时跳过点击",
        component: "CheckButton",
        defaultValue: false,
      }
    ),
    macTool(
      "waitElement",
      "等待窗口元素",
      "hourglass_empty",
      "等待控件 查找元素 等待选项卡",
      "按控件名称精确匹配。可填写浮窗标题，最多等待 5 秒。",
      "匹配元素名称",
      ...elementFields()
    ),
    macTool(
      "clickElement",
      "点击窗口元素",
      "ads_click",
      "点击控件 点击选项卡 标签页 复选框 链接",
      "按名称匹配，序号从 1 开始。没有系统点击动作时会核对位置并移动鼠标点击。",
      "已点击的元素名称",
      ...elementFields(),
      {
        label: "模拟鼠标点击（系统点击无效时开启）",
        component: "CheckButton",
        defaultValue: false,
      },
      {
        label: "仅移动鼠标到元素位置（不点击，优先于模拟点击）",
        component: "CheckButton",
        defaultValue: false,
      }
    ),
    macTool(
      "fillInput",
      "填写窗口输入框",
      "keyboard",
      "输入文本 搜索框 填写文本 设置值 写入文本",
      "按名称定位输入框或组合框，替换原内容后核对。仅用于普通文本。",
      "写入成功",
      ...windowFields(),
      textField("输入框名称"),
      textField("输入内容"),
      indexField()
    ),
    macTool(
      "clickRow",
      "点击列表行",
      "format_list_numbered",
      "点击搜索结果 选中列表项 第一条 第一个结果",
      "按名称包含的文字筛选列表行，再按显示顺序选取。无系统点击动作时会移动鼠标。返回名称、序号及可识别的网址。",
      "列表行信息",
      ...windowFields(),
      textField("行名称包含（可选）"),
      indexField()
    ),
    macTool(
      "readPage",
      "读取浏览器页面信息",
      "web",
      "Edge Chrome 获取页面信息 网址 标题 网页内容 获取当前标签页",
      "读取本机 Edge 或 Chrome 活动标签页的标题、网址、标签 ID 和页面标题层级。可引用「点击列表行」的输出，最多等待目标网址 20 秒。",
      "页面信息",
      appField(),
      textField("预期网址或列表行信息（可选）")
    ),
    macTool(
      "spotlight",
      "Spotlight 搜索文件",
      "search",
      "聚焦 查找文件 文件搜索",
      "按文件名搜索已索引的项目，目录留空时搜索全局。",
      "路径列表",
      textField("文件名关键词"),
      textField("搜索目录（可选）", "openDirectory")
    ),
  ],
};
