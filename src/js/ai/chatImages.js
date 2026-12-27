import { ref } from "vue";

async function prepare(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type))
    throw Error("请选择 PNG、JPEG 或 WebP 图片");
  if (file.size > 16 * 1024 * 1024) throw Error("单张图片不能超过 16 MB");
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * size));
    canvas.height = Math.max(1, Math.round(bitmap.height * size));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    bitmap.close();
  }
}

export function useChatImages(props) {
  const images = ref([]),
    busy = ref(false),
    error = ref("");
  let version = 0;
  function reset() {
    version++;
    images.value = [];
    error.value = "";
    busy.value = false;
  }
  async function add(files) {
    if (busy.value || props.streamingResponse || !files?.length) return;
    const task = version;
    error.value = "";
    if (files.length + images.value.length > 4) {
      error.value = "每次最多发送 4 张图片";
      return;
    }
    busy.value = true;
    try {
      for (const file of files) {
        const url = await prepare(file);
        if (task !== version) return;
        images.value.push(url);
      }
    } catch (e) {
      if (task === version)
        error.value = e.name === "Error" ? e.message : "图片读取失败";
    } finally {
      if (task === version) busy.value = false;
    }
  }
  function paste(event) {
    const files = [...event.clipboardData.files].filter((f) =>
      f.type.startsWith("image/")
    );
    if (!files.length) return;
    event.preventDefault();
    add(files);
  }
  async function submit(emit) {
    if (busy.value) return;
    if (props.streamingResponse) return emit("submit");
    if (!images.value.length) return emit("submit");
    const api = props.selectedApi;
    if (!api?.model) return emit("submit", images.value);
    if (api.apiType === "utools") {
      const task = version;
      busy.value = true;
      try {
        const models = await window.utools.allAiModels();
        if (task !== version || api.model !== props.selectedApi?.model) return;
        if (!models.find((m) => m.id === api.model)?.vision) {
          error.value = "请切换到带有图片标识的 uTools AI 模型";
          return;
        }
      } catch {
        if (task === version) error.value = "无法获取模型能力，请稍后重试";
        return;
      } finally {
        if (task === version) busy.value = false;
      }
    }
    emit("submit", images.value.slice());
  }
  return { images, busy, error, reset, add, paste, submit };
}
