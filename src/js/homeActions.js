import { create, operations, primitives } from "./composer/catalog";
import { flow } from "./composer/core/document";
import { searchEntries, searchEntriesByQuery } from "./composer/search";
const nodes = searchEntries([
  {
    label: "基础",
    commands: primitives.filter(
      (p) => !["@continue", "@break"].includes(p.value)
    ),
  },
  ...operations,
]);
export function homeItems(commands) {
  return [
    ...Object.values(commands).map((command) => ({
      key: "cmd:" + command.features.code,
      command,
      label: command.features.explain,
      keywords:
        command.features.cmds?.filter((c) => typeof c === "string").join(" ") ||
        "",
    })),
    ...Array.from(nodes.values(), (n) => ({
      ...n,
      key: "node:" + n.value,
    })),
  ];
}
export function homeSearch(items, query) {
  const term = query.trim().toLowerCase();
  const found = items.filter(
    (x) =>
      x.command &&
      (!term ||
        x.label.toLowerCase().includes(term) ||
        x.keywords.toLowerCase().includes(term) ||
        window.pinyinMatch.match(x.label, term))
  );
  const matches = new Map(
    searchEntriesByQuery(nodes, term, window.pinyinMatch).map((n) => [
      n.value,
      n.score,
    ])
  );
  return found
    .sort(
      (a, b) =>
        Number(b.label.toLowerCase() === term) -
          Number(a.label.toLowerCase() === term) ||
        Number(b.label.toLowerCase().startsWith(term)) -
          Number(a.label.toLowerCase().startsWith(term))
    )
    .concat(
      items
        .filter((x) => matches.has(x.value))
        .sort((a, b) => matches.get(b.value) - matches.get(a.value))
    );
}
export function homeFlow(item) {
  const main = flow(),
    flows = [main];
  if (item.build) {
    const { nodes, child } = item.build(flows);
    main.nodes = nodes;
    if (child) flows.push(child);
  } else main.nodes = [create(item.value, flows)];
  return { flows };
}

export function resultLines(opt, query, enabled) {
  const context = opt.command
    ? ["命令", enabled ? "定位卡片" : "已停用，查看卡片"]
    : ["编排节点", opt.category, opt.parent !== opt.label && opt.parent];
  const term = query.toLowerCase();
  const terms = term.split(/[\s,，、;；]+/).filter(Boolean);
  const extra = (opt.keywords + " " + (opt.value || ""))
    .split(/\s+/)
    .find((word) =>
      terms.some(
        (t) =>
          word.toLowerCase().includes(t) &&
          ![opt.label, ...context].some((x) => x && x.toLowerCase().includes(t))
      )
    );
  if (extra) context.splice(1, 0, extra);
  const rows = [opt.label, context.filter(Boolean).join(" · ")].map((line) => {
    const hit = new Set();
    for (const t of terms) {
      const lower = line.toLowerCase();
      for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + t.length))
        for (let j = i; j < i + t.length; j++) hit.add(j);
    }
    if (!hit.size) {
      const range = window.pinyinMatch.match(line, term);
      if (range) for (let i = range[0]; i <= range[1]; i++) hit.add(i);
    }
    const parts = [];
    for (let i = 0; i < line.length; i++) {
      if (parts.at(-1)?.hit !== hit.has(i))
        parts.push({ text: "", hit: hit.has(i) });
      parts.at(-1).text += line[i];
    }
    return parts;
  });
  if (!rows.flat().some((x) => x.hit))
    rows[1].unshift({ text: query, hit: true }, { text: " · " });
  return rows;
}

export function goShareCenter() {
  window.utools.shellOpenExternal("https://qc.qaz.ink/");
}
