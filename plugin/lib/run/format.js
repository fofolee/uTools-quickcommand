const MAX_LOG_ENTRIES = 500;
const MAX_LOG_BYTES = 64 * 1024;
const MAX_ENTRY_CHARS = 8192;
const MAX_INPUT_PREVIEW = 500;

const VALID_LEVELS = new Set(["log", "info", "warn", "error", "debug", "system"]);

function truncateText(text, maxChars = MAX_ENTRY_CHARS) {
  const str = String(text ?? "");
  if (str.length <= maxChars) return str;
  return str.slice(0, maxChars) + `\n... (已截断，原长度 ${str.length} 字符)`;
}

function formatLogValue(value) {
  if (value instanceof Error) {
    return value.stack || value.message || String(value);
  }
  if (typeof value === "string") return value;
  if (value === undefined) return "undefined";
  if (value === null) return "null";
  if (typeof value === "symbol" || typeof value === "bigint") {
    return String(value);
  }
  if (typeof value === "object") {
    if (typeof value.stack === "string" && typeof value.message === "string") {
      return value.stack;
    }
    try {
      const seen = new WeakSet();
      return JSON.stringify(value, (key, val) => {
        if (typeof val === "bigint") return String(val);
        if (typeof val === "object" && val !== null) {
          if (seen.has(val)) return "[Circular]";
          seen.add(val);
        }
        return val;
      });
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function liteError(err) {
  if (!err) return "";
  if (typeof err === "string") return err.split("\n")[0].trim();
  const raw = err.error
    ? err.error.stack || err.error.message || String(err.error)
    : err.message || String(err);
  return String(raw)
    .split("\n")[0]
    .replace(/([ ] +at.+)|(.+\.js:\d+)/g, "")
    .trim();
}

function formatError(err) {
  if (!err) {
    return { message: "未知错误", stack: "", display: "未知错误" };
  }
  if (typeof err === "string") {
    return { message: err, stack: "", display: err };
  }
  const source = err.error instanceof Error ? err.error : err.error || err;
  const message =
    (typeof source === "string" ? source : source?.message || err.message) ||
    String(source);
  const stack = typeof source?.stack === "string" ? source.stack : "";
  const display = stack || message;
  return { message: String(message), stack, display };
}

function normalizeLogEntry({
  level = "log",
  stream = "console",
  args,
  text,
  ts = Date.now(),
} = {}) {
  const safeLevel = VALID_LEVELS.has(level) ? level : "log";
  let rawText = "";
  if (text !== undefined) {
    rawText = String(text);
  } else if (Array.isArray(args)) {
    rawText = args.map(formatLogValue).join(" ");
  } else if (args !== undefined) {
    rawText = formatLogValue(args);
  }
  return {
    ts: Number.isFinite(ts) ? ts : Date.now(),
    level: safeLevel,
    stream: stream || "console",
    text: truncateText(rawText, MAX_ENTRY_CHARS),
  };
}

function formatInputPreview(input) {
  if (input === undefined || input === null || input === "") return "";
  return truncateText(formatLogValue(input), MAX_INPUT_PREVIEW);
}

module.exports = {
  MAX_LOG_ENTRIES,
  MAX_LOG_BYTES,
  MAX_ENTRY_CHARS,
  MAX_INPUT_PREVIEW,
  truncateText,
  formatLogValue,
  liteError,
  formatError,
  normalizeLogEntry,
  formatInputPreview,
};
