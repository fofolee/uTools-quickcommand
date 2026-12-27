function iconUrl({ platform, commonName }, size = 2) {
  return (
    "https://img.icons8.com/" +
    platform +
    "/" +
    size +
    "x/" +
    encodeURIComponent(commonName) +
    ".png"
  );
}

async function searchIcons(term, platform, signal, amount = 300) {
  const params = new URLSearchParams({
    term,
    amount,
    offset: 0,
    platform,
    language: /[\u4e00-\u9fa5]/.test(term) ? "zh" : "en",
  });
  const response = await fetch(
    "https://search.icons8.com/api/iconsets/v5/search?" + params,
    { signal }
  );
  if (!response.ok) throw Error("Icons8 搜索失败");
  return (await response.json()).icons;
}

// 自动匹配只取 Color 首图，关键词不会写入命令。
async function matchIcon(name, keywords, normalize) {
  const terms = Array.isArray(keywords)
    ? keywords
        .filter((term) => typeof term === "string")
        .map((term) => term.trim().toLowerCase())
        .filter((term) => /^[a-z0-9][a-z0-9 +.-]{0,47}$/.test(term))
    : [];
  const queries = terms.length
    ? [...new Set(terms)].slice(0, 3)
    : [name?.trim()];
  let error;
  for (const term of queries) {
    if (!term) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const [item] = await searchIcons(term, "color", controller.signal, 1);
      if (item?.platform === "color" && item.commonName)
        return await normalize(iconUrl(item));
    } catch (e) {
      error = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw error || Error("Icons8 未找到匹配的彩色图标");
}

module.exports = { searchIcons, iconUrl, matchIcon };
