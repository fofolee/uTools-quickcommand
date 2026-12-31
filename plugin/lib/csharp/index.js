const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const iconv = require("iconv-lite");
const child_process = require("child_process");
const { getQuickcommandDataDir } = require("../files/paths");
const { cachedExecutable } = require("../files/nativeCache");

let currentChild = null;

const getAssemblyPath = (assembly) => {
  const { version } = getCscPath();
  const is64bit = process.arch === "x64";

  const paths = [
    // v4.0 路径
    path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      "assembly",
      "GAC_MSIL",
      assembly,
      "v4.0_4.0.0.0__31bf3856ad364e35",
      assembly + ".dll"
    ),
    path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      is64bit ? "Framework64" : "Framework",
      "v4.0.30319",
      assembly + ".dll"
    ),
    path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      is64bit ? "Framework64" : "Framework",
      "v4.0.30319",
      "WPF",
      assembly + ".dll"
    ),

    // v3.0/v3.5 路径
    ...[process.env["ProgramFiles(x86)"], process.env.ProgramFiles]
      .filter(Boolean)
      .map((dir) =>
        path.join(
          dir,
          "Reference Assemblies",
          "Microsoft",
          "Framework",
          "v3.0",
          assembly + ".dll"
        )
      ),
    path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      is64bit ? "Framework64" : "Framework",
      "v3.0",
      "WPF",
      assembly + ".dll"
    ),
    path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      is64bit ? "Framework64" : "Framework",
      "v2.0.50727",
      assembly + ".dll"
    ),
    path.join(
      process.env.WINDIR,
      "assembly",
      "GAC_MSIL",
      assembly,
      "3.0.0.0__31bf3856ad364e35",
      assembly + ".dll"
    ),
  ];

  // 根据csc版本筛选合适的路径
  const filteredPaths = paths.filter((p) => {
    if (version === "v4.0") return !p.includes("v2.0.50727");
    return !p.includes("v4.0"); // v3.5 的 WinForms 和 Drawing 来自 CLR 2.0
  });

  for (const p of filteredPaths) {
    if (fs.existsSync(p)) return p;
  }
  return null;
};

const features = [
  "recorder",
  "window",
  "automation",
  "sendmessage",
  "monitor",
  "process",
  "registry",
  "service",
  "software",
  "utils",
  "explorer",
  "dialog",
];

function getFeatureReferences(feature) {
  if (feature === "window")
    return ["System.Windows.Forms.dll", "System.Web.Extensions.dll"];
  if (feature !== "automation" && feature !== "recorder") return [];
  const references = [
    "UIAutomationClient",
    "System.Windows.Forms",
    "UIAutomationTypes",
    "WindowsBase",
    "System.Drawing",
  ].map((name) => {
    const file = getAssemblyPath(name);
    if (!file) throw Error("找不到" + name + ".dll");
    return file;
  });
  return [...references, "System.Web.Extensions.dll"];
}

function artifact(feature) {
  if (!features.includes(feature)) throw Error("未知的 C# 功能");
  const name = feature + ".cs";
  const source = fs.readFileSync(path.join(__dirname, name));
  const hash = crypto
    .createHash("sha256")
    .update(process.arch)
    .update(name)
    .update(source)
    .digest("hex")
    .slice(0, 24);
  const dir = getQuickcommandDataDir("csharp");
  return { source, name, file: path.join(dir, feature + "-" + hash + ".exe") };
}

function inspect() {
  let compiler = false;
  try {
    compiler = getCscPath().version;
  } catch {}
  const status = {};
  for (const feature of features) {
    if (feature === "dialog") continue;
    const row = (status[feature] = { cached: false, issue: "" });
    try {
      row.cached = fs.existsSync(artifact(feature).file);
      if (!row.cached && compiler) getFeatureReferences(feature);
    } catch (e) {
      row.issue =
        e.code === "ENOENT"
          ? "缺少 " + feature + ".cs，请重新安装快捷命令"
          : e.message;
    }
  }
  return { compiler, features: status };
}

async function getCsharpFeatureExe(feature) {
  const { file, source, name } = artifact(feature);
  const pattern = new RegExp("^" + feature + "-[a-f0-9]{24}[.]exe$");
  return cachedExecutable(file, pattern, async (tmp, timeout) => {
    const compiler = getCscPath();
    const references = getFeatureReferences(feature);
    const output = feature + ".exe";
    await fs.promises.writeFile(path.join(tmp, name), source);
    const args = [
      "/nologo",
      ...references.map((ref) => "/reference:" + ref),
      "/out:" + output,
      name,
    ];
    await new Promise((resolve, reject) => {
      child_process.execFile(
        compiler.path,
        args,
        { cwd: tmp, windowsHide: true, encoding: null, timeout },
        (err, stdout, stderr) => {
          if (!err) return resolve();
          const detail = stderr?.length ? stderr : stdout;
          reject(
            Error(
              "C# 编译失败：" +
                (detail?.length
                  ? iconv.decode(detail, "gbk").trim()
                  : err.message)
            )
          );
        }
      );
    });
    return path.join(tmp, output);
  });
}

const getCscPath = () => {
  const is64bit = process.arch === "x64";
  let cscPath = path.join(
    process.env.WINDIR,
    "Microsoft.NET",
    is64bit ? "Framework64" : "Framework",
    "v4.0.30319",
    "csc.exe"
  );
  let version = "v4.0";

  if (!fs.existsSync(cscPath)) {
    cscPath = path.join(
      process.env.WINDIR,
      "Microsoft.NET",
      is64bit ? "Framework64" : "Framework",
      "v3.5",
      "csc.exe"
    );
    version = "v3.5";
  }
  if (!fs.existsSync(cscPath)) {
    throw new Error("未安装.NET Framework");
  }
  return { path: cscPath, version };
};

/**
 * 运行C#插件
 * @param {string} feature - 插件名称
 * @param {string[]} args - 参数
 * @param {object} options - 选项
 * @param {boolean} options.killPrevious - 是否终止上一次调用
 * @returns {Promise<string>} - 返回结果
 */
const runCsharpFeature = async (feature, args = [], options = {}) => {
  return new Promise(async (reslove, reject) => {
    const { killPrevious = true } = options;
    try {
      if (killPrevious && currentChild) {
        currentChild.kill();
      }
      const featureExePath = await getCsharpFeatureExe(feature);
      console.log(featureExePath, args.join(" "));
      currentChild = child_process.spawn(featureExePath, args, {
        encoding: null,
      });

      let stdoutData = Buffer.from([]);
      let stderrData = Buffer.from([]);

      currentChild.stdout.on("data", (data) => {
        stdoutData = Buffer.concat([stdoutData, data]);
      });

      currentChild.stderr.on("data", (data) => {
        stderrData = Buffer.concat([stderrData, data]);
      });

      currentChild.on("error", (err) => {
        reject(err.toString());
      });

      currentChild.on("close", (code) => {
        if (code !== 0 || stderrData.length > 0) {
          reject(
            iconv.decode(stderrData.length ? stderrData : stdoutData, "gbk")
          );
        } else {
          reslove(iconv.decode(stdoutData, "gbk"));
        }
      });
    } catch (error) {
      return reject(error.toString());
    }
  });
};

module.exports = { runCsharpFeature, getCsharpFeatureExe, inspect };
