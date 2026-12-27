export const themes = [
  ["tide", "潮汐", "#007e88", "#9de6dc", "#a3cdff"],
  ["iris", "鸢尾", "#7453cf", "#c3b1ff", "#f4b5de"],
  ["citrus", "暖杏", "#b64e26", "#ffb49d", "#ffdb87"],
  ["grove", "松林", "#337854", "#91ceb2", "#d1e78d"],
].map(([id, name, accent, left, right]) => ({
  id, name, accent, left, right, glassEffect: 1,
}));

export function themeBackground(theme, dark, acrylic = false) {
  if (!theme) return "none";
  const shade = dark ? "40" : "99";
  const base = acrylic
    ? ""
    : `, linear-gradient(135deg, ${
        dark ? "#151820, #20202a" : "#fff, #f7f8fc"
      })`;
  return `radial-gradient(ellipse at 5% 78%, ${theme.left}${shade}, transparent 75%),
    radial-gradient(ellipse at 100% 95%, ${theme.right}${shade}, transparent 75%)${base}`;
}
