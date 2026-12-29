// Rich clipboard entries can also advertise text. Prefer the original content.
function clipboardContent(files, image, text) {
  if (Array.isArray(files) && files[0]?.path) {
    const first = files[0];
    return {
      kind: first.isDirectory ? "directory" : "file",
      files,
      path: first.path,
    };
  }
  const data = image();
  if (typeof data === "string" && /^data:image\/[\w+.-]+;base64,.+/i.test(data))
    return { kind: "image", image: data };
  const content = text() || "";
  return { kind: content.trim() ? "text" : "empty", text: content };
}
module.exports = { clipboardContent };
