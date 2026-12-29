// 行号从 1 开始，代码原文不加行号，便于直接精确替换。
function readRange(
  code,
  { query = "", startLine, count = 100, column = 1 } = {}
) {
  const lines = code.split("\n");
  if (
    typeof query !== "string" ||
    ![count, column, startLine ?? 1].every((n) => Number.isInteger(n) && n > 0)
  )
    throw Error("query 必须是文本，行列和行数必须是正整数");
  const matches = [];
  if (query) {
    for (let i = 0; i < lines.length && matches.length < 30; i++)
      if (lines[i].includes(query)) matches.push(i + 1);
    if (!matches.length) return { code: "", totalLines: lines.length, matches };
  }
  let start = startLine ?? (query ? Math.max(1, matches[0] - 4) : 1);
  if (query && !startLine) {
    const hit = matches[0],
      offset = lines[hit - 1].indexOf(query);
    if (lines.slice(start - 1, hit - 1).join("\n").length + offset >= 7000) {
      start = hit;
      column = Math.max(1, offset - 500);
    }
  }
  if (start > lines.length || column > lines[start - 1].length + 1)
    throw Error("行列超出范围");
  const part = lines
    .slice(start - 1, start - 1 + Math.min(count, 250))
    .join("\n")
    .slice(column - 1);
  const chunk = part.slice(0, 8000);
  const rows = chunk.split("\n");
  const end = start + rows.length - 1;
  const next =
    chunk.length < part.length
      ? {
          startLine: end,
          column: rows.at(-1).length + (end === start ? column : 1),
        }
      : end < lines.length
      ? { startLine: end + 1 }
      : undefined;
  return {
    code: chunk,
    startLine: start,
    column,
    totalLines: lines.length,
    next,
    ...(query ? { matches } : {}),
  };
}

module.exports = { readRange };
