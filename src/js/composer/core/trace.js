// Only the transient editor run carries this symbol. No samples in flows or code.
export const editorRun = Symbol("composer run");
const secret =
  /password|token|secret|api[_-]?key|authorization|cookie|密码|密钥/i;

// Copy plain data without executing getters. Truncated samples are preview-only.
export function sample(value, label = "") {
  let remaining = 2048,
    chars = 65536;
  function omit(reason) {
    return "〈" + reason + "〉";
  }
  function visit(v, key, depth) {
    if (secret.test(key)) return omit("已隐藏");
    if (--remaining < 0 || depth > 10) return omit("已截断");
    if (typeof v === "string") {
      if (
        /["'](?:password|(?:api[_-]?)?token|secret|api[_-]?key|authorization|cookie)["']\s*:/i.test(
          v
        )
      )
        return omit("已隐藏");
      chars -= v.length;
      if (chars < 0 || /^data:.*;base64,/.test(v)) return omit("大段内容");
    }
    if (v == null || ["string", "boolean", "number"].includes(typeof v))
      return v;
    if (typeof v !== "object") return omit("特殊类型");
    const array = Array.isArray(v);
    if (
      !array &&
      Object.getPrototypeOf(v) !== Object.prototype &&
      Object.getPrototypeOf(v) !== null
    )
      return omit("特殊对象");
    const out = array ? [] : {};
    if (array && v.length > 2048) return omit("大型列表");
    for (const k of Object.keys(v)) {
      chars -= k.length;
      if (chars < 0) return omit("已截断");
      const d = Object.getOwnPropertyDescriptor(v, k);
      Object.defineProperty(out, k, {
        value:
          d && "value" in d ? visit(d.value, k, depth + 1) : omit("动态属性"),
        enumerable: true,
        configurable: true,
        writable: true,
      });
      if (remaining < 0 || chars < 0) break;
    }
    if (array) out.length = v.length;
    return out;
  }
  try {
    return visit(value, label, 0);
  } catch {
    return "〈无法预览〉";
  }
}
export function preview(v) {
  const s = typeof v === "string" ? v : JSON.stringify(v) ?? "未返回";
  return s.length > 90 ? s.slice(0, 90) + "…" : s;
}

// 不读取异常堆栈、命令参数或对象上的自定义 getter。
export function errorPreview(error) {
  try {
    const message =
      typeof error === "string"
        ? error
        : Object.getOwnPropertyDescriptor(error, "message")?.value;
    if (typeof message === "string" && message) {
      if (secret.test(message)) return "〈已隐藏〉";
      return message.slice(0, 4096);
    }
  } catch {
    // 部分宿主异常不可跨上下文读取。
  }
  return "节点运行失败，未返回错误信息";
}
