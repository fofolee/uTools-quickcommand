const { targetAction } = require("./targetAction");
const { nativeImage } = require("electron");
const { captureScreen } = require("./screenCapture");
const { matchImage } = require("./imageMatch");
const activity = require("../../run/asyncActivity");

function decode(url) {
  if (typeof url !== "string" || !url.startsWith("data:image/"))
    throw Error("请先选择目标图片");
  const image = nativeImage.createFromDataURL(url);
  if (image.isEmpty()) throw Error("图片无法解码，请使用 PNG 或 JPEG");
  return image;
}
function bitmap(image) {
  return { ...image.getSize(), data: image.getBitmap() };
}

// 屏幕坐标使用逻辑像素，只在查找时转换为截图的实际像素。
function searchArea(region, bounds, sx, sy) {
  const { x, y, width, height } = region ?? bounds;
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0
  )
    throw Error("请填写有效的查找区域，宽高必须大于零");
  const left = Math.max(x - bounds.x, 0),
    top = Math.max(y - bounds.y, 0);
  const right = Math.min(x - bounds.x + width, bounds.width);
  const bottom = Math.min(y - bounds.y + height, bounds.height);
  if (right <= left || bottom <= top) throw Error("查找区域不在主屏幕内");
  const px = Math.round(left * sx),
    py = Math.round(top * sy);
  return {
    x: px,
    y: py,
    width: Math.round(right * sx) - px,
    height: Math.round(bottom * sy) - py,
  };
}

async function findImage(subDataURL, options = {}) {
  const { threshold = 1, region, scale = 1, mouseAction } = options;
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1)
    throw Error("匹配度应大于 0 且不超过 1");
  if (!Number.isFinite(scale) || scale < 0.5 || scale > 2)
    throw Error("模板缩放范围为 50% 至 200%");
  const signal = activity.current()?.signal;
  signal?.throwIfAborted();
  const image = decode(subDataURL);
  const url = await captureScreen();
  signal?.throwIfAborted();
  if (!url) return null;
  const screen = bitmap(decode(url));
  const bounds = window.utools.getPrimaryDisplay().bounds;
  const sx = screen.width / bounds.width,
    sy = screen.height / bounds.height;
  if (Math.abs(sx / sy - 1) > 0.02)
    throw Error("截图比例与主屏幕不一致，请检查多屏设置");
  const area = searchArea(region, bounds, sx, sy);
  const size = image.getSize();
  const width = Math.max(1, Math.round(size.width * scale)),
    height = Math.max(1, Math.round(size.height * scale));
  if (width > screen.width || height > screen.height)
    throw Error("要查找图片尺寸大于屏幕");
  if (width > area.width || height > area.height) return null;
  const template = bitmap(
    scale === 1 ? image : image.resize({ width, height, quality: "best" })
  );
  const hit = await matchImage(screen, template, area, threshold, signal);
  signal?.throwIfAborted();
  if (!hit) return null;
  const position = {
    x: bounds.x + Math.floor(hit.x / sx),
    y: bounds.y + Math.floor(hit.y / sy),
    centerX: bounds.x + Math.floor((hit.x + hit.width / 2) / sx),
    centerY: bounds.y + Math.floor((hit.y + hit.height / 2) / sy),
    width: Math.max(1, Math.round(hit.width / sx)),
    height: Math.max(1, Math.round(hit.height / sy)),
    confidence: hit.confidence,
  };
  await targetAction(
    window.utools,
    mouseAction,
    position.centerX,
    position.centerY
  );
  return position;
}

module.exports = { findImage };
