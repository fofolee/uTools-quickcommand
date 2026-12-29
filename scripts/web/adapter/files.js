import fs from "fs";
import path from "path";
import axios from "axios";
import {
  resolveFileToBase64,
  getFileInfo,
  convertFilePathToUtoolsPayload,
} from "../../../plugin/lib/files/utils";

export function installFiles(api, quickcommand) {
  for (const dir of ["imports", "temp", "desktop", "downloads", "plugin"])
    fs.mkdirSync("/" + dir, { recursive: true });
  async function importFiles(files) {
    const paths = [];
    for (const file of files) {
      const dest = "/imports/" + path.basename(file.name);
      fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()));
      paths.push(dest);
    }
    return paths;
  }
  api.showOpenDialog = ({ properties = [] } = {}) => {
    const names = fs.readdirSync("/imports");
    const selected = prompt(
      "输入虚拟文件路径，多选用换行或逗号分隔。可在 Web 调试中导入文件。\n" +
        names.map((n) => "/imports/" + n).join("\n"),
      names.length ? "/imports/" + names[0] : ""
    );
    if (!selected) return;
    const files = selected
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => fs.existsSync(s));
    if (files.length)
      return properties.includes("multiSelections") ? files : files.slice(0, 1);
  };
  api.showSaveDialog = ({ defaultPath = "download.txt" } = {}) =>
    prompt("保存到虚拟文件系统", "/downloads/" + path.basename(defaultPath)) ||
    undefined;
  function saveFile(content, options) {
    if (typeof options === "string") {
      fs.writeFileSync(options, content);
      return true;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([content]));
    link.download = path.basename(options?.defaultPath || "download.txt");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return true;
  }
  quickcommand.downloadFile = async (url, file) => {
    const dest = typeof file === "string" ? file : api.showSaveDialog(file);
    if (!dest) return;
    const { data } = await axios.get(url, { responseType: "arraybuffer" });
    const bytes = Buffer.from(data);
    fs.writeFileSync(dest, bytes);
    return bytes;
  };
  quickcommand.uploadFile = async (url, file, name = "file", fields = {}) => {
    const form = new FormData();
    if (!(file instanceof File)) {
      const source =
        typeof file === "string" ? file : api.showOpenDialog(file)?.[0];
      if (!source) return;
      file = new File([fs.readFileSync(source)], path.basename(source));
    }
    form.append(name, file);
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    return (await axios.post(url, form)).data;
  };
  Object.assign(window, {
    resolveFileToBase64,
    getFileInfo,
    convertFilePathToUtoolsPayload,
    saveFile,
  });
  return {
    importFiles,
    download: (file) => saveFile(fs.readFileSync(file), { defaultPath: file }),
  };
}
