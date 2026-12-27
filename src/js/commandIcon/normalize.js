import pictureCompress from "picture-compressor";

function safeSvg(text) {
  if (text.length > 512 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error("SVG 过大或包含外部声明");
  const root = new DOMParser().parseFromString(
    text,
    "image/svg+xml"
  ).documentElement;
  if (root.localName !== "svg" || root.querySelector("parsererror"))
    throw Error("SVG 格式无效");
  // 只在 Image 中解码，严禁将模型输出挂载为页面 DOM。
  const clean = window.DOMPurify.sanitize(
    new XMLSerializer().serializeToString(root),
    {
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ["style", "image", "foreignObject", "animate", "set", "use"],
      FORBID_ATTR: ["href", "xlink:href", "style"],
    }
  );
  if (!clean.startsWith("<svg") || /url\(\s*[^#\s]/i.test(clean))
    throw Error("不支持外部资源");
  const svg = new DOMParser().parseFromString(
    clean,
    "image/svg+xml"
  ).documentElement;
  if (!svg.querySelector("path,rect,circle,ellipse,polygon,polyline,line,text"))
    throw Error("SVG 缺少可绘制内容");
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  if (!svg.hasAttribute("viewBox"))
    svg.setAttribute(
      "viewBox",
      "0 0 " +
        (parseFloat(svg.getAttribute("width")) || 128) +
        " " +
        (parseFloat(svg.getAttribute("height")) || 128)
    );
  svg.setAttribute("width", "320");
  svg.setAttribute("height", "320");
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg))
  );
}

export async function normalizeIcon(value) {
  if (typeof value !== "string" || !value.trim()) throw Error("缺少图标内容");
  let img = value.trim();
  if (!/^(?:<|data:)/i.test(img)) img = await window.readIconSource(img);
  if (img.length > 24 * 1024 * 1024) throw Error("请使用 16 MB 以内的图片");
  if (/^data:image\/svg/i.test(img)) {
    const i = img.indexOf(",");
    img = /;base64/i.test(img.slice(0, i))
      ? new TextDecoder().decode(
          Uint8Array.from(atob(img.slice(i + 1)), (c) => c.charCodeAt(0))
        )
      : decodeURIComponent(img.slice(i + 1));
  }
  if (img.startsWith("<")) img = safeSvg(img);
  else if (
    !/^data:image\/(png|webp|jpeg|jpg|gif|bmp|x-icon|ico|vnd.microsoft.icon);base64,/i.test(
      img
    )
  )
    throw Error("不支持的图片格式");
  for (const width of [80, 68, 56]) {
    const result = await pictureCompress({
      img,
      width,
      height: width,
      type: "png",
      quality: 1,
    });
    if (result.img.length <= 32768) return result.img;
  }
  throw Error("压缩后的图标仍超过 32 KB");
}
