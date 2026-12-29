import { stringifyVarInputVal, isVarInputVal } from "./varInputValManager.js";

const processString = (value) => {
  try {
    return JSON.stringify(value);
  } catch (error) {
    return `"${value}"`;
  }
};

/**
 * 处理单个值，返回格式化后的字符串
 */
const processValue = (value, parentPath = "") => {
  if (!value) return value;

  if (typeof value === "object") {
    return processObject(value, parentPath);
  }
  if (typeof value === "string") {
    return processString(value);
  }

  return value;
};

/**
 * 格式化带缩进的值
 */
const formatWithIndent = (value, indent, isLast = true) => {
  return `${indent}${value}${isLast ? "" : ","}`;
};

/**
 * 递归处理对象的值并格式化成字符串
 */
const processObject = (obj, parentPath = "") => {
  // 移除空值
  obj = removeEmptyValues(obj);

  if (isVarInputVal(obj)) {
    return stringifyVarInputVal(obj);
  }

  const indentLevel = parentPath.split(".").length;
  const indent = "  ".repeat(indentLevel + 1);
  const closingIndent = "  ".repeat(indentLevel);

  // 处理数组
  if (Array.isArray(obj)) {
    if (obj.length === 0) return "[]";

    const items = obj.map((item, index) =>
      formatWithIndent(
        processValue(item, parentPath + "  "),
        indent,
        index === obj.length - 1
      )
    );

    return `[\n${items.join("\n")}\n${closingIndent}]`;
  }

  // 处理对象
  const entries = Object.entries(obj);
  if (entries.length === 0) return "{}";

  const items = entries.map(([key, value], index) =>
    formatWithIndent(
      `"${key}": ${processValue(value, parentPath + "  ")}`,
      indent,
      index === entries.length - 1
    )
  );

  return `{\n${items.join("\n")}\n${closingIndent}}`;
};

/**
 * 递归移除对象中的空值
 */
const removeEmptyValues = (obj) => {
  const isEmptyValue = (value) => {
    const realValue = isVarInputVal(value) ? value.value : value;
    return window.lodashM.isNil(realValue) || realValue === "";
  };

  const processObjectValue = (value) => {
    if (typeof value === "object" && !isVarInputVal(value)) {
      return removeEmptyValues(value);
    }
    return value;
  };

  if (Array.isArray(obj)) {
    return obj.filter((value) => !isEmptyValue(value)).map(processObjectValue);
  }

  return window.lodashM.omitBy(
    obj,
    (value) =>
      isEmptyValue(value) ||
      (typeof value === "object" &&
        !isVarInputVal(value) &&
        window.lodashM.isEmpty(removeEmptyValues(value)))
  );
};

/**
 * 格式化对象为JSON字符串,根据值的类型决定是否添加引号
 * @param {Object} jsonObj 要格式化的对象
 * @returns {string} 格式化后的JSON字符串
 */
const stringifyObject = (jsonObj) => {
  if (isVarInputVal(jsonObj)) {
    return stringifyVarInputVal(jsonObj);
  }
  if (jsonObj instanceof Array) {
    return `[${jsonObj.map((item) => stringifyArgv(item)).join(",")}]`;
  }
  try {
    return processObject(jsonObj);
  } catch (e) {
    console.warn("Failed to stringify object:", e);
    return JSON.stringify(jsonObj, null, 2);
  }
};

/**
 * 格式化参数为字符串
 * @param {Object|string|number|boolean} argv 要格式化的参数
 * @returns {string} 格式化后的字符串
 */
export const stringifyArgv = (argv) => {
  // 普通字符串加上引号
  if (typeof argv === "string") {
    return processString(argv);
  }
  // null类型是Object，需要单独处理，返回原值
  if (argv === null) {
    return null;
  }
  // 对象通过stringifyObject处理
  if (typeof argv === "object") {
    return stringifyObject(argv);
  }
  // 其他类型返回原值
  return argv;
};
