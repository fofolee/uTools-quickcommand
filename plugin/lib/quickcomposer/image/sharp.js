const fs = require("fs").promises;
const path = require("path");

function integer(value, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max || value === "")
    throw Error(`请输入 ${min} 到 ${max} 之间的整数`);
  return n;
}

// 所有操作统一按显示方向处理，默认移除 EXIF 等元数据。
function check(input, output) {
  if (typeof utools === "undefined" || typeof utools.sharp !== "function")
    throw Error("此图片操作需要 uTools 8.0 或更高版本的 Sharp 支持");
  if (!input || !output) throw Error("请选择输入图片和输出文件");
  const ext = path.extname(output).slice(1).toLowerCase();
  const format = ext === "jpg" ? "jpeg" : ext;
  if (!["png", "jpeg", "webp", "avif"].includes(format))
    throw Error("输出文件扩展名需为 jpg、jpeg、png、webp 或 avif");
  return format;
}
async function source(input) {
  const image = utools.sharp(input);
  if ((await image.metadata()).pages > 1)
    throw Error("仅支持静态图片，请先提取单帧");
  return image.rotate();
}
async function render(input, output, transform, quality = 85, background) {
  const format = check(input, output);
  const result = await transform(await source(input));
  if (format === "jpeg" || background !== undefined)
    result.flatten({ background: background ?? "#ffffff" });
  const options = format === "png" ? { compressionLevel: 9 } : { quality };
  const bytes = await result.toFormat(format, options).toBuffer();
  return save(output, bytes);
}
async function save(output, bytes) {
  try {
    await fs.writeFile(output, bytes, { flag: "wx" });
  } catch (e) {
    if (e.code === "EEXIST") throw Error("输出文件已存在，请选择新文件名");
    throw e;
  }
  return output;
}

// 先试原尺寸，最低质量仍超限时再缩小，始终以编码后的实际字节数为准。
async function fitSize(input, output, kb = 200) {
  const format = check(input, output);
  if (!["jpeg", "webp"].includes(format))
    throw Error("限大小压缩请选择 JPG 或 WebP");
  const limit = integer(kb, 1, 102400) * 1024;
  const base = await source(input);
  if (format === "jpeg") base.flatten({ background: "#ffffff" });
  const { width, height } = await base.metadata();
  let edge = Math.max(width, height);
  for (let pass = 0; pass < 8; pass++) {
    const frame = base.clone();
    if (pass)
      frame.resize(edge, edge, { fit: "inside", withoutEnlargement: true });
    const encode = (quality) =>
      frame.clone().toFormat(format, { quality }).toBuffer();
    let low = 35,
      high = 95;
    const best = await encode(high);
    if (best.length <= limit) return save(output, best);
    let bytes = await encode(low);
    if (bytes.length > limit) {
      if (edge <= 1) break;
      edge = Math.max(
        1,
        Math.floor(edge * Math.sqrt(limit / bytes.length) * 0.95)
      );
      continue;
    }
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      const candidate = await encode(mid);
      if (candidate.length <= limit) {
        low = mid;
        bytes = candidate;
      } else high = mid;
    }
    return save(output, bytes);
  }
  throw Error("无法压缩到指定大小，请调高上限");
}

async function stitch(files, output, direction = "vertical", gap = 0) {
  const format = check(files, output);
  if (!Array.isArray(files) || files.length < 2 || files.length > 50)
    throw Error("请按拼接顺序选择 2 到 50 张图片，或引用路径数组");
  if (!["vertical", "horizontal"].includes(direction))
    throw Error("无效的拼接方向");
  gap = integer(gap, 0, 2000);
  const vertical = direction === "vertical";
  const layers = [];
  let width = 0,
    height = 0;
  for (const file of files) {
    const image = await source(file);
    const meta = await image.metadata();
    const swap = meta.orientation >= 5 && meta.orientation <= 8;
    const w = swap ? meta.height : meta.width,
      h = swap ? meta.width : meta.height;
    const left = vertical ? 0 : width + (width ? gap : 0);
    const top = vertical ? height + (height ? gap : 0) : 0;
    width = Math.max(width, left + w);
    height = Math.max(height, top + h);
    if (width * height > 80000000) throw Error("拼接尺寸过大，请先缩小图片");
    layers.push({ input: await image.png().toBuffer(), left, top });
  }
  const canvas = utools.sharp({
    create: { width, height, channels: 3, background: "#ffffff" },
  });
  return save(
    output,
    await canvas.composite(layers).toFormat(format).toBuffer()
  );
}
module.exports = {
  fitSize,
  stitch,
  redact: (input, output, x, y, w, h) =>
    render(input, output, async (image) => {
      const left = integer(x, 0, 32768),
        top = integer(y, 0, 32768);
      const width = integer(w, 1, 32768),
        height = integer(h, 1, 32768);
      const meta = await image.metadata();
      const swap = meta.orientation >= 5 && meta.orientation <= 8;
      if (
        left + width > (swap ? meta.height : meta.width) ||
        top + height > (swap ? meta.width : meta.height)
      )
        throw Error("遮挡区域超出图片边界");
      return image.composite([
        {
          input: {
            create: { width, height, channels: 3, background: "#000000" },
          },
          left,
          top,
        },
      ]);
    }),
  compress: (input, output, quality = 85) =>
    render(input, output, (image) => image, integer(quality, 1, 100)),
  trim: (input, output, threshold = 10) =>
    render(input, output, (image) =>
      image.trim({ threshold: integer(threshold, 0, 255) })
    ),
  fillBackground: (input, output, background = "#ffffff") =>
    render(input, output, (image) => image, 85, background),
  thumbnail: (input, output, width = 320, height = 320) =>
    render(input, output, (image) =>
      image.resize(integer(width, 1, 16384), integer(height, 1, 16384), {
        fit: "cover",
        position: "centre",
      })
    ),
  filter: (input, output, effect = "greyscale") =>
    render(input, output, (image) => {
      switch (effect) {
        case "greyscale":
          return image.greyscale();
        case "blur":
          return image.blur(5);
        case "sharpen":
          return image.sharpen();
        case "negate":
          return image.negate({ alpha: false });
        case "normalise":
          return image.normalise();
        default:
          throw Error("不支持的图片滤镜");
      }
    }),
};
