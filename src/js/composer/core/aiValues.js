// AI 工具只交换 JSON、引用和显式表达式。表单包装仅在编辑器内部使用。
export const publicValue = (v) => convert(v, false);
export const unwrap = (v) => convert(v, true);

function convert(v, fromModel) {
  if (!v || typeof v !== "object") return v;
  const child = (x) => convert(x, fromModel);
  if (Array.isArray(v)) return v.map(child);
  if (Object.hasOwn(v, "__varInputVal__")) {
    if (
      v.__varInputVal__ !== true ||
      (!Object.hasOwn(v, "value") && !v.binding) ||
      Object.keys(v).some(
        (k) => !["value", "binding", "isString", "__varInputVal__"].includes(k)
      )
    )
      throw Error("变量包装无效，请直接传值或 $ref");
    if (v.binding) return child(describeValue(v.binding));
    if (v.isString !== false || typeof v.value !== "string")
      return child(v.value);
    if (!v.value.trim()) return { $omit: true };
    let parsed;
    try {
      parsed = JSON.parse(v.value);
    } catch {
      // 只允许本机表单还原已有表达式。不能把模型传来的字符串隐式提升为代码。
      if (fromModel) throw Error("变量请使用 $ref，表达式请显式使用 $expr");
      return { $expr: v.value };
    }
    return child(parsed);
  }
  if (fromModel) {
    const keys = ["$ref", "$expr", "$parts", "$omit"].filter((k) =>
      Object.hasOwn(v, k)
    );
    if (keys.length > 1) throw Error("不能同时使用多种变量格式");
    if (keys.length) {
      const key = keys[0];
      const allowed =
        key === "$ref" ? [key, "path", "safe", "fallback"] : [key];
      if (Object.keys(v).some((k) => !allowed.includes(k)))
        throw Error(key + " 含未知字段");
      if (
        key === "$ref" &&
        (typeof v.$ref !== "string" ||
          !v.$ref.trim() ||
          (v.path != null && typeof v.path !== "string") ||
          (v.safe != null && typeof v.safe !== "boolean"))
      )
        throw Error("引用需要有效的 $ref 和字段路径");
      if (key === "$expr" && (typeof v.$expr !== "string" || !v.$expr.trim()))
        throw Error("$expr 需要非空表达式");
      if (key === "$parts" && !Array.isArray(v.$parts))
        throw Error("$parts 需要数组");
      if (key === "$omit" && v.$omit !== true) throw Error("$omit 只能为 true");
    }
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, child(x)]));
}

export function validateField(field, v, path) {
  if (
    field.required &&
    (v == null || v.$omit === true || (typeof v === "string" && !v.trim()))
  )
    throw Error(path + " 为必填项");
  if (v?.$ref || v?.$expr !== undefined || v?.$omit === true) return;
  const { component, options, min, max } = field;
  function fail(reason) {
    throw Error(path + " " + reason);
  }
  if (
    field.valueType === "port" &&
    (!Number.isInteger(v) || v < 1 || v > 65535)
  )
    fail("应为 1 到 65535 的整数端口或上游引用");
  if (component === "NumberInput") {
    if (!Number.isFinite(v)) fail("应为数字");
    if (min != null && v < min) fail("不能小于 " + min);
    if (max != null && v > max) fail("不能大于 " + max);
  }
  if (component === "CheckButton" && typeof v !== "boolean") fail("应为布尔值");
  if (component === "ArrayEditor" && !Array.isArray(v)) fail("应为数组");
  if (
    ["QInput", "CodeEditor"].includes(component) &&
    typeof v !== "string" &&
    !v?.$parts
  )
    fail("应为文本");
  if (
    component === "ArrayEditor" &&
    field.columns &&
    !Array.isArray(field.columns)
  ) {
    v.forEach((item, i) =>
      validateField(
        { component: "OptionEditor", options: field.columns },
        item,
        path + "[" + i + "]"
      )
    );
  }
  if (component === "OptionEditor" || component === "DictEditor") {
    if (!v || typeof v !== "object" || Array.isArray(v) || v.$parts)
      fail("应为对象");
    for (const [key, child] of Object.entries(v)) {
      if (
        component === "OptionEditor" &&
        !Object.hasOwn(options || {}, key) &&
        !Object.hasOwn(field.defaultValue || {}, key)
      )
        fail("未知选项 " + key);
      if (child === null && field.defaultValue?.[key] === null) continue;
      if (Object.hasOwn(options || {}, key))
        validateField(options[key], child, path + "." + key);
    }
  }
  if (
    ["QSelect", "ButtonGroup", "CheckGroup"].includes(component) &&
    Array.isArray(options) &&
    !field.useInput
  ) {
    const multi = field.multiple || component === "CheckGroup";
    if (multi && !Array.isArray(v)) fail("应为选项数组");
    for (const item of multi ? v : [v]) {
      if (item?.$ref || item?.$expr !== undefined) continue;
      if (
        !options.some(
          (o) => (o && typeof o === "object" ? o.value : o) === item
        )
      )
        fail("选项无效：" + item);
    }
  }
}
// read_canvas 的参数可以直接用于 edit_canvas，避免把模板和引用写成普通对象。
export function describeValue(v) {
  if (!v) return v;
  switch (v.type) {
    case "literal":
      return v.value;
    case "reference":
      return {
        $ref: v.source,
        ...(v.path ? { path: v.path } : {}),
        safe: v.safe,
        fallback: v.fallback,
      };
    case "template":
      return {
        $parts: v.parts.map((p) =>
          typeof p === "string" ? p : describeValue(p)
        ),
      };
    case "expression":
      return v.value.trim() ? { $expr: v.value } : { $omit: true };
    case "array":
      return v.value.map(describeValue);
    case "object":
      return Object.fromEntries(
        Object.entries(v.value).map(([k, x]) => [k, describeValue(x)])
      );
    case "omit":
      return { $omit: true };
    default:
      return v;
  }
}
