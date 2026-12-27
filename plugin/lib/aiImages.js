// 两个 Agent 只在当前轮携带图片，避免后续请求反复上传历史截图。
function userMessage(text, images, apiType) {
  const message = { role: "user", content: text };
  if (!images?.length) return message;
  if (
    !Array.isArray(images) ||
    images.length > 4 ||
    images.some(
      (url) =>
        typeof url !== "string" ||
        !/^data:image\/(png|jpeg|webp);base64,/.test(url)
    )
  )
    throw Error("请使用最多 4 张 PNG、JPEG 或 WebP 图片");
  if (apiType === "ollama")
    return { ...message, images: images.map((url) => url.split(",")[1]) };
  message.content = [
    { type: "text", text },
    ...images.map((url) => ({ type: "image_url", image_url: { url } })),
  ];
  return message;
}
module.exports = { userMessage };
