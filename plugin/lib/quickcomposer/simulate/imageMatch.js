// NativeImage 的位图每像素四个字节。以最大通道差衡量相似度，避免大片
// 相同背景掩盖按钮文字、图标等局部差异。100% 时四个通道必须完全相等。
function distance(a, b) {
  if (a === b) return 0;
  return Math.max(
    Math.abs((a & 255) - (b & 255)),
    Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)),
    Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255)),
    Math.abs((a >>> 24) - (b >>> 24))
  );
}

function words({ data, width, height }) {
  if (!width || !height || data.length !== width * height * 4)
    throw Error("图片像素数据无效");
  return new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
}

async function matchImage(screen, template, area, threshold, signal) {
  const main = words(screen),
    sub = words(template);
  const stride = screen.width,
    { width, height } = template;
  const right = area.x + area.width - width,
    bottom = area.y + area.height - height;
  if (right < area.x || bottom < area.y) return null;
  // 先检查模板内颜色差异最大的两个采样点，纯色背景通常能立即排除。
  let anchor = 0,
    contrast = 0;
  for (let i = 1; i < sub.length; i++) {
    const diff = distance(sub[0], sub[i]);
    if (diff > contrast) {
      anchor = i;
      contrast = diff;
      if (diff === 255) break;
    }
  }
  const offset = Math.floor(anchor / width) * stride + (anchor % width);
  let limit = Math.floor((1 - threshold) * 255 + 1e-9),
    best = null;
  let last = Date.now();
  for (let y = area.y; y <= bottom; y++) {
    candidate: for (let x = area.x; x <= right; x++) {
      const start = y * stride + x;
      let error = distance(main[start + offset], sub[anchor]);
      if (error > limit) continue;
      error = Math.max(error, distance(main[start], sub[0]));
      if (error > limit) continue;
      for (let row = 0; row < height; row++) {
        const a = start + row * stride,
          b = row * width;
        // 原生逐行比较，只有允许容差且该行不同才检查具体通道。
        if (
          !screen.data.compare(
            template.data,
            b * 4,
            (b + width) * 4,
            a * 4,
            (a + width) * 4
          )
        )
          continue;
        if (!limit) continue candidate;
        for (let col = 0; col < width; col++) {
          error = Math.max(error, distance(main[a + col], sub[b + col]));
          if (error > limit) continue candidate;
        }
      }
      best = { x, y, width, height, confidence: 1 - error / 255 };
      if (error === 0) return best;
      limit = error - 1;
    }
    if (Date.now() - last >= 12) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      last = Date.now();
    }
  }
  return best;
}
module.exports = { matchImage };
