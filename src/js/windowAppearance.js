// 亚克力由宿主合成，插件只在支持该效果的主窗口让出背景。
export function supportsAcrylic(version, platform, windowsBuild, windowType) {
  return (
    parseInt(version, 10) >= 8 &&
    windowType === "main" &&
    (platform === "darwin" || (platform === "win32" && windowsBuild >= 22000))
  );
}

// 0 同时关闭两层效果。独立窗口和自定义壁纸仍可使用面板模糊。
export function glassAppearance(member, supported, strength, wallpaper, theme) {
  const blur = member
    ? Math.max(0, Math.min(12, strength ?? (supported ? 6 : 0)))
    : 0;
  return { blur, acrylic: supported && blur > 0 && (!wallpaper || !!theme) };
}
