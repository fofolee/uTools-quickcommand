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

function overlap(a, b, gap = 0) {
  const dx = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const dy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, dx + gap) * Math.max(0, dy + gap);
}

// Fill the right edge downwards, then start another column. Window edges
// supply candidate positions, including holes left by a closed widget.
function placeWidget(size, area, saved, occupied = []) {
  const { width, height } = clampSize(size.width, size.height, area);
  const right = area.x + area.width - width;
  const bottom = area.y + area.height - height;
  const origin = {
    x: clamp(saved?.x ?? right - 36, area.x, right),
    y: clamp(saved?.y ?? area.y + 48, area.y, bottom),
    width,
    height,
  };
  const blocks = occupied.filter((box) => overlap(area, box));
  if (blocks.every((box) => !overlap(origin, box, saved ? 0 : 12)))
    return origin;
  let best = origin;
  let least = Infinity;
  // Preserve a saved position if it fits. On tight screens relax spacing
  // before allowing any overlap. Never persist a temporary adjustment.
  for (const gap of saved ? [0] : [12, 0]) {
    const xs = new Set([origin.x, area.x, right]);
    const ys = new Set([origin.y, area.y, bottom]);
    for (const box of blocks) {
      xs.add(clamp(box.x - width - gap, area.x, right));
      xs.add(clamp(box.x + box.width + gap, area.x, right));
      ys.add(clamp(box.y + box.height + gap, area.y, bottom));
      ys.add(clamp(box.y - height - gap, area.y, bottom));
    }
    const nearest = (n) => (a, b) => Math.abs(a - n) - Math.abs(b - n);
    const rows = [...ys].sort(nearest(origin.y));
    for (const x of [...xs].sort(nearest(origin.x))) {
      for (const y of rows) {
        const candidate = { x, y, width, height };
        const covered = blocks.reduce(
          (sum, box) => sum + overlap(candidate, box, gap),
          0
        );
        if (!covered) return candidate;
        if (!gap && covered < least) {
          best = candidate;
          least = covered;
        }
      }
    }
  }
  return best;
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
  const maxW = Math.min(
    WIDGET_BOUNDS.maxWidth,
    area.x + area.width - startBounds.x
  );
  const maxH = Math.min(
    WIDGET_BOUNDS.maxHeight,
    area.y + area.height - startBounds.y
  );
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
