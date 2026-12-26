// 亚克力由宿主合成，插件只在支持该效果的主窗口让出背景。
export function supportsAcrylic(version, platform, windowsBuild, windowType) {
  return (
    parseInt(version, 10) >= 8 &&
    windowType === "main" &&
    (platform === "darwin" || (platform === "win32" && windowsBuild >= 22000))
  );
}
