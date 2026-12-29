// The same paths as the canvas field picker, without executing expressions.
function field(item, path) {
  if (!path) return item;
  const parts = path.match(
    /(?:^|\.)[\p{L}$_][\p{L}\d_$]*|\[(?:\d+|"(?:[^"\\]|\\.)*")\]/gu
  );
  if (!parts || parts.join("") !== path) throw Error("字段路径无效 " + path);
  for (const part of parts) {
    const key = part.startsWith("[")
      ? JSON.parse(part.slice(1, -1))
      : part.replace(/^\./, "");
    if (item == null || !Object.prototype.hasOwnProperty.call(item, key))
      return undefined;
    item = item[key];
  }
  return item;
}
function matches(item, { field: path, operator, value }) {
  const a = field(item, path);
  switch (operator) {
    case "===":
      return a === value;
    case "!==":
      return a !== value;
    case ">":
      return a > value;
    case "<":
      return a < value;
    case ">=":
      return a >= value;
    case "<=":
      return a <= value;
    case "includes":
      return a != null && String(a).includes(value);
    case "startsWith":
      return a != null && String(a).startsWith(value);
    case "endsWith":
      return a != null && String(a).endsWith(value);
    case "empty":
      return a == null || a.length === 0;
    case "present":
      return a != null && a.length !== 0;
    default:
      throw Error("请选择比较方式");
  }
}
function project(item, rows) {
  if (!rows.length) throw Error("请添加字段");
  if (rows.length === 1 && !rows[0].to) return field(item, rows[0].from);
  const names = new Set();
  return Object.fromEntries(
    rows.map(({ from, to }) => {
      if (!to || names.has(to)) throw Error("请填写不重复的新字段名");
      names.add(to);
      return [to, field(item, from)];
    })
  );
}
module.exports = { field, matches, project };
