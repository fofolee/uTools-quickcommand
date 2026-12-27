const { WIDGET_BOUNDS } = require("./schema");

function clamp(value, min, max) {
  if (max < min) return Math.round(min);
  return Math.round(Math.max(min, Math.min(value, max)));
}

function clampSize(width, height, area) {
  const maxW = Math.min(WIDGET_BOUNDS.maxWidth, area.width);
  const maxH = Math.min(WIDGET_BOUNDS.maxHeight, area.height);
  const minW = Math.min(WIDGET_BOUNDS.minWidth, maxW);
  const minH = Math.min(WIDGET_BOUNDS.minHeight, maxH);
  return {
    width: clamp(width, minW, maxW),
    height: clamp(height, minH, maxH),
  };
}

function placeWidget(size, area, saved, index = 0) {
  const { width, height } = clampSize(size.width, size.height, area);
  const step = (index % 5) * 28;
  const defaultX = area.x + area.width - width - 36 - step;
  const defaultY = area.y + 48 + step;
  const rawX = Number.isFinite(saved?.x) ? saved.x : defaultX;
  const rawY = Number.isFinite(saved?.y) ? saved.y : defaultY;
  return {
    x: clamp(rawX, area.x, area.x + area.width - width),
    y: clamp(rawY, area.y, area.y + area.height - height),
    width,
    height,
  };
}

function fitDrag(size, area, point, offset) {
  const { width, height } = clampSize(size.width, size.height, area);
  return {
    x: clamp(point.x - offset.x, area.x, area.x + area.width - width),
    y: clamp(point.y - offset.y, area.y, area.y + area.height - height),
    width,
    height,
  };
}

function fitResize(startBounds, area, startPoint, point) {
  const maxW = Math.min(WIDGET_BOUNDS.maxWidth, area.x + area.width - startBounds.x);
  const maxH = Math.min(WIDGET_BOUNDS.maxHeight, area.y + area.height - startBounds.y);
  const minW = Math.min(WIDGET_BOUNDS.minWidth, maxW);
  const minH = Math.min(WIDGET_BOUNDS.minHeight, maxH);
  return {
    x: Math.round(startBounds.x),
    y: Math.round(startBounds.y),
    width: clamp(startBounds.width + (point.x - startPoint.x), minW, maxW),
    height: clamp(startBounds.height + (point.y - startPoint.y), minH, maxH),
  };
}

module.exports = {
  clampSize,
  placeWidget,
  fitDrag,
  fitResize,
};
