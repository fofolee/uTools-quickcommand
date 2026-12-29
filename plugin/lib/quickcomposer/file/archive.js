const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const { pipeline } = require("stream/promises");
const os = require("os");

/**
 * 压缩文件和目录
 * @param {string} operation 操作类型 (compress/extract)
 * @param {string} format 归档格式 (zip/tar/gzip)
 * @param {string|Array<string>} source 源文件/文件夹路径
 * @param {string} destination 目标路径
 * @returns {Promise<void>}
 */
async function archive(
  operation = "compress",
  format = "zip",
  source,
  destination
) {
  // 处理参数
  const sources = Array.isArray(source) ? source : [source];
  const isWindows = os.platform() === "win32";

  // 验证必要参数
  if (
    !sources.length ||
    !sources.every((s) => typeof s === "string" && s.length > 0) ||
    typeof destination !== "string" ||
    !destination
  ) {
    throw new Error("源文件和目标路径不能为空");
  }

  if ([...sources, destination].some((file) => file.startsWith("-")))
    throw Error("以 - 开头的文件名请使用完整路径");
  if (format === "gzip" && ["compress", "extract"].includes(operation)) {
    if (sources.length !== 1) throw Error("GZIP格式只支持单个文件");
    const output = fs.createWriteStream(destination, { flags: "wx" });
    let created = false;
    output.once("open", () => {
      created = true;
    });
    try {
      await pipeline(
        fs.createReadStream(sources[0]),
        operation === "compress" ? zlib.createGzip() : zlib.createGunzip(),
        output
      );
    } catch (error) {
      if (created) await fs.promises.unlink(destination).catch(() => {});
      throw error;
    }
    return;
  }

  return new Promise((resolve, reject) => {
    let command, args;

    if (operation === "compress") {
      if (format === "zip") {
        if (isWindows) {
          // Windows使用PowerShell的Compress-Archive
          command = "powershell.exe";
          const sourceList = sources
            .map((s) => `'${s.replaceAll("'", "''")}'`)
            .join(",");
          args = [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `Compress-Archive -Path ${sourceList} -DestinationPath '${destination.replaceAll(
              "'",
              "''"
            )}' -Force`,
          ];
        } else {
          // Unix系统使用zip命令
          command = "zip";
          args = ["-r", destination, ...sources];
        }
      } else if (format === "tar") {
        if (isWindows) {
          reject(new Error("Windows系统不支持TAR格式"));
          return;
        }
        command = "tar";
        args = ["-czf", destination, ...sources];
      }
    } else if (operation === "extract") {
      if (format === "zip") {
        if (isWindows) {
          // Windows使用PowerShell的Expand-Archive
          command = "powershell.exe";
          args = [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `Expand-Archive -Path '${sources[0].replaceAll(
              "'",
              "''"
            )}' -DestinationPath '${destination.replaceAll("'", "''")}' -Force`,
          ];
        } else {
          // Unix系统使用unzip命令
          command = "unzip";
          args = ["-o", sources[0], "-d", destination];
        }
      } else if (format === "tar") {
        if (isWindows) {
          reject(new Error("Windows系统不支持TAR格式"));
          return;
        }
        command = "tar";
        args = ["-xzf", sources[0], "-C", destination];
      }
    }

    if (!command || !args) {
      reject(new Error(`不支持的操作或格式: ${operation} ${format}`));
      return;
    }

    const proc = spawn(command, args);

    proc.stdout.on("data", (data) => {
      console.log(`归档输出: ${data}`);
    });

    proc.stderr.on("data", (data) => {
      console.error(`归档错误: ${data}`);
    });

    proc.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`归档操作失败，退出码: ${code}`));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`执行归档命令失败: ${err.message}`));
    });
  });
}

module.exports = archive;
