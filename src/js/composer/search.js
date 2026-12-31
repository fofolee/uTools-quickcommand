// 只排列菜单副本。小类及其节点均按首次出现的顺序展示，未分组节点置顶。
export function paletteCommands(commands) {
  const ungrouped = [];
  const sections = new Map();
  for (const command of commands) {
    const key = command.section;
    if (!key) {
      ungrouped.push(command);
      continue;
    }
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(command);
  }
  return ungrouped.concat(...sections.values());
}

// 展开可直接插入的子操作和预设。父操作与第一个子操作可能共用 ID。
export function searchEntries(groups) {
  const entries = new Map();
  for (const group of groups) {
    for (const def of group.commands) {
      const add = (item, value = item.value) =>
        entries.set(value, {
          value,
          label:
            def.useParentDefinition && value === def.value
              ? def.label
              : item.label,
          icon: item.icon || def.icon || group.icon,
          category: group.label,
          parent: def.label,
          shortcutLabel:
            value === def.value
              ? def.label
              : item.label === "系统弹窗" || item.label === "插件内弹窗"
              ? def.label + " · " + item.label
              : item.label,
          keywords: [
            item.keywords,
            def.keywords,
            def.section,
            def.useParentDefinition && item.label,
          ]
            .filter(Boolean)
            .join(" "),
          description: item.hint || def.description,
        });
      add(def);
      if (!def.component) for (const sub of def.subCommands || []) add(sub);
      for (const preset of def.presets || [])
        add(preset, def.value + "::" + preset.key);
    }
  }
  return entries;
}

function normalize(text) {
  return text
    .toLowerCase()
    .replaceAll("剪切板", "剪贴板")
    .replaceAll("截屏", "截图")
    .replaceAll("图像", "图片")
    .replaceAll("相片", "图片")
    .replaceAll("macos", "mac");
}

export function searchEntriesByQuery(entries, query, pinyin) {
  const terms = [
    ...new Set(
      normalize(query.trim())
        .split(/[\s,，、;；]+/)
        .filter(Boolean)
    ),
  ];
  if (!terms.length) return [];
  const results = [];
  for (const entry of entries.values()) {
    const label = normalize(entry.label);
    const category = normalize(entry.category);
    const parent = normalize(entry.parent);
    const keywords = normalize(entry.keywords);
    const value = normalize(entry.value);
    const prefix = category.replace(/(操作|自动化|处理|控制|计算)$/, "");
    let score = 0;
    for (const raw of terms) {
      // “图片去白边”与“图片 去白边”都可以命中分类下的别名。
      const term =
        prefix &&
        raw.startsWith(prefix) &&
        raw !== prefix &&
        !label.includes(raw) &&
        !keywords.includes(raw) &&
        !category.includes(raw)
          ? raw.slice(prefix.length)
          : raw;
      if (label === term || value === term) score += 100;
      else if (label.startsWith(term)) score += 60;
      else if (label.includes(term)) score += 45;
      else if (keywords.includes(term)) score += 35;
      else if (parent === term) score += 40;
      else if (parent.includes(term)) score += 25;
      else if (value.includes(term)) score += 20;
      else if (category.includes(term)) score += 15;
      else if (/^[a-z]+$/.test(term) && pinyin?.match(entry.label, term))
        score += 10;
      else {
        score = 0;
        break;
      }
    }
    if (score) results.push({ ...entry, score });
  }
  return results.sort((a, b) => b.score - a.score);
}
