// 本地路径、供应商临时链接只用来取图，不写入命令。
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const limit = 16 * 1024 * 1024;

module.exports = async function readIconSource(source) {
  let bytes;
  if (/^https?:\/\//i.test(source)) {
    const url = new URL(source);
    if (url.username || url.password) throw Error("图片链接不能包含凭据");
    const result = await axios.get(url.href, {
      responseType: "arraybuffer",
      timeout: 20000,
      maxContentLength: limit,
      maxRedirects: 4,
    });
    bytes = Buffer.from(result.data);
  } else {
    if (
      !path.isAbsolute(source) ||
      !/\.(png|jpe?g|webp|bmp|ico|gif|svg)$/i.test(source)
    )
      throw Error("请选择本地图片的绝对路径");
    const stat = await fs.promises.stat(source);
    if (!stat.isFile() || stat.size > limit)
      throw Error("请选择 16 MB 以内的图片");
    bytes = await fs.promises.readFile(source);
  }
  // 拒绝把普通文件内容作为图片交给调用方。
  const magic = bytes.subarray(0, 12).toString("hex");
  const type = Object.entries({
    "89504e470d0a1a0a": "png",
    ffd8ff: "jpeg",
    47494638: "gif",
    "424d": "bmp",
    "00000100": "x-icon",
    52494646: "webp",
  }).find(([prefix]) => magic.startsWith(prefix))?.[1];
  if (
    !type &&
    !/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(
      bytes.subarray(0, 8192).toString()
    )
  )
    throw Error("内容不是支持的图像格式");
  return (
    "data:image/" + (type || "svg+xml") + ";base64," + bytes.toString("base64")
  );
};
