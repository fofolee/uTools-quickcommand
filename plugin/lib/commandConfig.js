const {
  outputRestriction,
  resolveTriggers,
  getFeatureCode,
  platforms: PLATFORM_TYPES,
} = require("./commandRules");
const { isWidgetCommand, normalizeWidget } = require("./widget/schema");
const OUTPUT_TYPES = [
  "ignore",
  "nothing",
  "text",
  "html",
  "terminal",
  "clip",
  "send",
  "notice",
];
const HIDDEN_OUTPUTS = ["ignore", "terminal", "clip", "send", "notice"];
const MATCH_RULE_TYPES = ["regex", "over", "window", "files", "img"];
const MAIN_PUSH_RULE_TYPES = ["regex", "over"];
const PATCH_KEYS = ["match_rules", "output", "platforms", "main_push", "widget"];

const clone = (value) => JSON.parse(JSON.stringify(value));
const hasOwn = (object, key) =>
  Object.prototype.hasOwnProperty.call(object, key);

function createCommandContext(command = {}) {
  const features = command.features || {};
  const context = {
    name: features.explain || "",
    program: command.program || "",
    matchRules: clone(features.cmds || []),
    output: command.output || "",
    platforms: clone(features.platform || []),
    mainPush: Boolean(features.mainPush),
  };
  if (isWidgetCommand(command)) {
    context.widget = clone(command.widget);
  }
  return context;
}

function normalizeRegex(value, field) {
  if (value === undefined || value === null || value === "") return value;
  if (typeof value !== "string") {
    throw new Error(`${field} 必须是正则表达式字符串`);
  }
  const normalized = value.startsWith("/") ? value : `/${value}/`;
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash <= 0) throw new Error(`${field} 不是有效的正则表达式`);
  try {
    new RegExp(normalized.slice(1, lastSlash), normalized.slice(lastSlash + 1));
  } catch (error) {
    throw new Error(`${field} 不是有效的正则表达式：${error.message}`);
  }
  return normalized;
}

function normalizeLengthRange(rule, index) {
  ["minLength", "maxLength"].forEach((key) => {
    if (!hasOwn(rule, key) || rule[key] === "" || rule[key] == null) return;
    if (!Number.isInteger(rule[key]) || rule[key] < 0) {
      throw new Error(`第 ${index + 1} 条匹配规则的 ${key} 必须是非负整数`);
    }
  });
  if (
    Number.isInteger(rule.minLength) &&
    Number.isInteger(rule.maxLength) &&
    rule.minLength > rule.maxLength
  ) {
    throw new Error(`第 ${index + 1} 条匹配规则的最小长度不能大于最大长度`);
  }
}

function normalizeMatchRules(rules) {
  if (!Array.isArray(rules)) {
    throw new Error("匹配规则必须是数组");
  }
  return rules.map((sourceRule, index) => {
    if (typeof sourceRule === "string") {
      if (!sourceRule.trim()) {
        throw new Error(`第 ${index + 1} 条关键词不能为空`);
      }
      return sourceRule.trim();
    }
    if (
      !sourceRule ||
      typeof sourceRule !== "object" ||
      Array.isArray(sourceRule)
    ) {
      throw new Error(`第 ${index + 1} 条匹配规则格式无效`);
    }
    const rule = clone(sourceRule);
    if (!MATCH_RULE_TYPES.includes(rule.type)) {
      throw new Error(`不支持的匹配规则类型：${rule.type || "空"}`);
    }
    normalizeLengthRange(rule, index);
    if (rule.type === "regex") {
      if (typeof rule.match !== "string" || !rule.match.trim())
        throw new Error(`第 ${index + 1} 条规则需要正则表达式`);
      rule.match = normalizeRegex(rule.match, `第 ${index + 1} 条规则的 match`);
    } else if (rule.type === "over") {
      rule.exclude = normalizeRegex(
        rule.exclude,
        `第 ${index + 1} 条规则的 exclude`
      );
    } else if (rule.type === "files") {
      rule.match = normalizeRegex(rule.match, `第 ${index + 1} 条规则的 match`);
      if (
        rule.fileType !== undefined &&
        !["file", "directory"].includes(rule.fileType)
      ) {
        throw new Error(`第 ${index + 1} 条文件规则的 fileType 无效`);
      }
    } else if (rule.type === "window") {
      if (!rule.match || typeof rule.match !== "object") {
        throw new Error(`第 ${index + 1} 条窗口规则缺少 match 配置`);
      }
      if (!Array.isArray(rule.match.app)) {
        throw new Error(`第 ${index + 1} 条窗口规则的 app 必须是数组`);
      }
      rule.match.app = rule.match.app.map(String).filter(Boolean);
      rule.match.title = normalizeRegex(
        rule.match.title,
        `第 ${index + 1} 条窗口规则的 title`
      );
    }
    return rule;
  });
}

function normalizePlatforms(platforms) {
  if (!Array.isArray(platforms) || !platforms.length) {
    throw new Error("平台至少需要保留一个");
  }
  const uniquePlatforms = [...new Set(platforms)];
  const invalid = uniquePlatforms.findIndex(
    (platform) => !PLATFORM_TYPES.includes(platform)
  );
  if (invalid >= 0)
    throw new Error(`不支持的平台：${uniquePlatforms[invalid]}`);
  return uniquePlatforms;
}

function getAllowedOutputs(program, mainPush, isWidget = false) {
  return OUTPUT_TYPES.filter(
    (output) => !outputRestriction(program, mainPush, output, isWidget)
  );
}

function validateMainPushRules(rules) {
  const invalidRule = rules.find(
    (rule) =>
      typeof rule !== "string" && !MAIN_PUSH_RULE_TYPES.includes(rule.type)
  );
  if (invalidRule) {
    throw new Error("搜索面板推送只支持关键词、正则和所有文本匹配规则");
  }
}

function applyCommandConfigPatch(command, patch = {}) {
  if (!command || typeof command !== "object") {
    throw new Error("当前命令配置不存在");
  }
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new Error("命令配置补丁必须是对象");
  }
  const unknownKey = Object.keys(patch).find(
    (key) => !PATCH_KEYS.includes(key)
  );
  if (unknownKey) throw new Error(`不允许修改命令属性：${unknownKey}`);
  if (!Object.keys(patch).length) throw new Error("命令配置补丁不能为空");

  const before = createCommandContext(command);
  const nextCommand = clone(command);
  nextCommand.features ||= {};

  if (hasOwn(patch, "widget")) {
    if (patch.widget === null || patch.widget === false) {
      delete nextCommand.widget;
    } else {
      const merged =
        patch.widget === true
          ? { ...(nextCommand.widget || {}) }
          : { ...(nextCommand.widget || {}), ...patch.widget };
      if (!patch.widget || (typeof patch.widget !== "object" && patch.widget !== true) || Array.isArray(patch.widget)) {
        throw new Error("桌面组件配置必须是对象或 null");
      }
      nextCommand.widget = normalizeWidget(merged);
    }
  }
  if (hasOwn(patch, "match_rules")) {
    nextCommand.features.cmds = normalizeMatchRules(patch.match_rules);
  }
  if (hasOwn(patch, "platforms")) {
    nextCommand.features.platform = normalizePlatforms(patch.platforms);
  }
  if (hasOwn(patch, "main_push")) {
    if (typeof patch.main_push !== "boolean") {
      throw new Error("main_push 必须是布尔值");
    }
    nextCommand.features.mainPush = patch.main_push;
  }
  if (hasOwn(patch, "output")) {
    if (!OUTPUT_TYPES.includes(patch.output)) {
      throw new Error(`不支持的输出类型：${patch.output}`);
    }
    nextCommand.output = patch.output;
  }

  const isWidget = isWidgetCommand(nextCommand);
  if (isWidget) {
    if (nextCommand.program !== "html") {
      throw new Error("桌面组件仅支持 HTML 运行环境");
    }
    if (hasOwn(patch, "main_push") && patch.main_push === true) {
      throw new Error("桌面组件不支持搜索面板推送");
    }
    nextCommand.features.mainPush = false;
    if (hasOwn(patch, "match_rules") && patch.match_rules.length > 0) {
      throw new Error("桌面组件不通过关键词或匹配规则触发");
    }
    nextCommand.features.cmds = [];
    if (hasOwn(patch, "output") && patch.output !== "html") {
      throw new Error("桌面组件仅支持 HTML 输出");
    }
    nextCommand.output = "html";
  } else if (nextCommand.features.mainPush) {
    validateMainPushRules(nextCommand.features.cmds || []);
    if (hasOwn(patch, "output") && patch.output !== "text") {
      throw new Error("启用搜索面板推送时输出只能是纯文本");
    }
    nextCommand.output = "text";
  }

  const allowedOutputs = getAllowedOutputs(
    nextCommand.program,
    nextCommand.features.mainPush,
    isWidget
  );
  if (!allowedOutputs.includes(nextCommand.output)) {
    throw new Error(
      `当前脚本环境不支持输出类型 ${
        nextCommand.output
      }，可用值：${allowedOutputs.join("、")}`
    );
  }

  const after = createCommandContext(nextCommand);
  const changedFields = [
    ["matchRules", "匹配规则"],
    ["output", "输出"],
    ["platforms", "平台"],
    ["mainPush", "搜索面板推送"],
    ["widget", "桌面组件"],
  ]
    .filter(
      ([key]) => JSON.stringify(before[key]) !== JSON.stringify(after[key])
    )
    .map(([, label]) => label);

  return {
    command: nextCommand,
    before,
    after,
    changedFields,
    description: changedFields.length
      ? `已更新${changedFields.join("、")}（尚未保存）`
      : "命令配置无需修改",
  };
}

// 从编辑草稿统一生成用于持久化和 setFeature 的命令。新建时忽略外部传入的 code。
function finalizeCommand(draft, code) {
  const { features } = draft;
  if (!features?.explain?.trim()) throw new Error("名称不能为空");
  const isWidget = isWidgetCommand(draft);
  const patch = {
    match_rules: isWidget ? [] : features.cmds ?? [],
    platforms: features.platform ?? PLATFORM_TYPES,
    main_push: isWidget ? false : features.mainPush ?? false,
    output: isWidget
      ? "html"
      : draft.output ?? (draft.program === "html" ? "html" : "text"),
  };
  if (isWidget) patch.widget = draft.widget;
  const { command } = applyCommandConfigPatch(draft, patch);
  const triggers = resolveTriggers(command.features, isWidget);
  command.triggerByName = triggers.triggerByName;
  command.features.cmds = triggers.cmds;
  command.features.mainHide = isWidget
    ? false
    : HIDDEN_OUTPUTS.includes(command.output);
  command.features.code = code || getFeatureCode(triggers.cmds, isWidget);
  if (!isWidget) delete command.widget;
  return command;
}

module.exports = {
  finalizeCommand,
  HIDDEN_OUTPUTS,
  OUTPUT_TYPES,
  PLATFORM_TYPES,
  MATCH_RULE_TYPES,
  createCommandContext,
  applyCommandConfigPatch,
  getAllowedOutputs,
};
