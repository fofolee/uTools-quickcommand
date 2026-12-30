export const themes = [
  ["tide", "潮汐", "#007e88", "#9de6dc", "#a3cdff"],
  ["iris", "鸢尾", "#7453cf", "#c3b1ff", "#f4b5de"],
  ["citrus", "暖杏", "#b64e26", "#ffb49d", "#ffdb87"],
  ["grove", "松林", "#337854", "#91ceb2", "#d1e78d"],
  ["aurora", "极光", "#207494", "#68efc5", "#9984ff"],
  ["orbit", "深空", "#385ac5", "#7488eb", "#4163a2"],
  ["obsidian", "黑曜", "#52556a", "#9494aa", "#524f62"],
  ["nord", "北欧", "#426984", "#d2dedf", "#89aec8"],
  ["sakura", "樱花", "#b44778", "#ffb5c6", "#edceff"],
  ["sunset", "日落", "#bd4353", "#ff995e", "#d16ac1"],
  ["ink", "水墨", "#506361", "#758886", "#e1e5df"],
  ["neon", "霓虹", "#8542bc", "#5ad6ff", "#ff58c8"],
].map(([id, name, accent, left, right]) => ({
  id, name, accent, left, right, glassEffect: 1,
}));

export function themeBackground(theme, dark, acrylic = false) {
  if (!theme) return "none";
  const strength = (theme.opacity ?? 100) / 100;
  if (!strength) return "none";
  const alpha = n => Math.round(n * strength).toString(16).padStart(2, "0");
  const shade = alpha(dark ? 64 : 153);
  const fill = alpha(255);
  const base = acrylic
    ? ""
    : `, linear-gradient(135deg, ${
        dark ? `#151820${fill}, #20202a${fill}` : `#ffffff${fill}, #f7f8fc${fill}`
      })`;
  return `radial-gradient(ellipse at 5% 78%, ${theme.left}${shade}, transparent 75%),
    radial-gradient(ellipse at 100% 95%, ${theme.right}${shade}, transparent 75%)${base}`;
}
