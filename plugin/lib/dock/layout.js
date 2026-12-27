// All geometry is in screen DIP, including secondary displays with negative origins.
function dimensions({ items, size, vertical, labels }, editing) {
  if (editing) return { width: 324, height: 412 };
  const length = Math.min(7, Math.max(items.length, 1));
  const slot = labels ? size + 48 : size + 20;
  const cross = size + (labels ? 42 : 22);
  const tools = 8 + 29 + 4 + 34; // 内边距、拖动手柄、间隔和工具组
  const minSpan = 3 * 22;
  return vertical
    ? { width: Math.max(slot, minSpan) + 8, height: length * cross + tools }
    : { width: length * slot + tools, height: Math.max(cross, minSpan) + 8 };
}

function fit(size, area, saved = {}, snap = false) {
  const width = Math.min(area.width, size.width);
  const height = Math.min(area.height, size.height);
  const right = area.x + area.width - width;
  const bottom = area.y + area.height - height;
  let x = Math.round(saved.x ?? (area.x + right) / 2);
  let y = Math.round(saved.y ?? bottom - 36);
  let edge = saved.edge;
  if (snap) {
    const nearest = [
      ["left", x - area.x],
      ["right", right - x],
      ["top", y - area.y],
      ["bottom", bottom - y],
    ].sort((a, b) => a[1] - b[1])[0];
    edge = nearest[1] <= 14 ? nearest[0] : null;
  }
  x = edge === "right" ? right : edge === "left" ? area.x : Math.max(area.x, Math.min(x, right));
  y = edge === "bottom" ? bottom : edge === "top" ? area.y : Math.max(area.y, Math.min(y, bottom));
  return { x, y, width, height, edge };
}

const strip = 2;
function bounds({ x, y, width, height, edge }, hidden) {
  if (hidden && edge) {
    if (edge === "right") x += width - strip;
    if (edge === "bottom") y += height - strip;
    if (edge === "left" || edge === "right") width = strip;
    else height = strip;
  }
  return { x, y, width, height };
}
module.exports = { dimensions, fit, bounds };
