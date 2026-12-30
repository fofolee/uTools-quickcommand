const webpack = require("webpack");
const { VueLoaderPlugin } = require("vue-loader");
const Html = require("html-webpack-plugin");
const Monaco = require("monaco-editor-webpack-plugin");
const Server = require("webpack-dev-server");
const path = require("path");
const fs = require("fs");
const { session, origin } = require("../../plugin/lib/webBridge");
const proxy = process.argv.includes("--proxy");
const token = require("crypto")
  .randomBytes(proxy ? 48 : 32)
  .toString("hex");
const src = path.resolve(__dirname, "../../src");
require("../buildApiIndex.cjs")();
const compiler = webpack({
  mode: "development",
  devtool: false,
  entry: path.join(__dirname, "entry.js"),
  resolve: {
    extensions: [".js", ".vue", ".json"],
    modules: [
      "node_modules",
      path.resolve(__dirname, "../../plugin/node_modules"),
    ],
    fallback: {
      assert: require.resolve("assert/"),
      stream: require.resolve("stream-browserify"),
      buffer: require.resolve("buffer/"),
      url: require.resolve("url/"),
      util: require.resolve("util/"),
      events: require.resolve("events/"),
      os: require.resolve("os-browserify/browser"),
      path: require.resolve("path-browserify"),
      crypto: false,
    },
    alias: {
      electron: false,
      child_process: false,
      "../../../tests/dev-mcp.cjs$": path.join(__dirname, "shims/noDev.cjs"),
      fs: require.resolve("memfs"),
      "./processKill$": path.join(__dirname, "shims/noProcess.js"),
      "./zlib$": path.join(__dirname, "shims/compression.js"),
      pages: src + "/pages",
      src,
      js: src + "/js",
      components: src + "/components",
      css: src + "/css",
      plugins: src + "/plugins",
    },
  },
  module: {
    rules: [
      { test: /\.vue$/, loader: "vue-loader" },
      { test: /\.css$/, use: ["vue-style-loader", "css-loader"] },
      { test: /\.(ttf|woff2?|svg|png)$/, type: "asset/resource" },
    ],
  },
  plugins: [
    new VueLoaderPlugin(),
    new webpack.NormalModuleReplacementPlugin(
      /^(electron|\.\/foreground|\.\.\/host\/windowReady)$/,
      (resource) => {
        if (/[\\/]plugin[\\/]lib[\\/](dock|widget)$/.test(resource.context))
          resource.request = path.join(__dirname, "adapter/native.js");
      }
    ),
    new webpack.ProvidePlugin({
      Buffer: ["buffer", "Buffer"],
      process: require.resolve("process/browser"),
    }),
    new Html({
      templateContent:
        '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>快捷命令 · Web</title><div id="q-app"></div>',
    }),
    new Monaco({ languages: ["javascript", "json", "typescript", "html"] }),
    new webpack.DefinePlugin({
      "process.env": "({})",
      "process.platform": JSON.stringify(process.platform),
      __VUE_OPTIONS_API__: true,
      __VUE_PROD_DEVTOOLS__: false,
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    }),
  ],
  stats: "errors-warnings",
});
const server = new Server(
  {
    host: "127.0.0.1",
    port: 18912,
    headers: {
      "Content-Security-Policy": "frame-ancestors 'self'",
      "Referrer-Policy": "no-referrer",
    },
    setupMiddlewares(list) {
      list.unshift(require("./server/session.cjs")(origin, token));
      list.unshift((req, res, next) => {
        if (
          req.headers.host === "localhost:18912" &&
          req.method === "GET" &&
          req.headers["sec-fetch-dest"] === "document"
        ) {
          res.writeHead(302, { Location: origin + req.url }).end();
          return;
        }
        // Serve the standalone canvas with the same entry as the main UI.
        if (req.method === "GET" && req.url.split("?")[0] === "/canvas")
          req.url = "/index.html" + req.url.slice("/canvas".length);
        next();
      });
      return list;
    },
    static: [
      path.join(__dirname, "public"),
      ...["logo", "features", "platform"].map((name) => ({
        directory: path.resolve(__dirname, "../../plugin", name),
        publicPath: "/" + name,
        serveIndex: false,
      })),
    ],
    hot: false,
    client: false,
    webSocketServer: false,
    setupExitSignals: false,
  },
  compiler
);
async function main() {
  await server.start();
  if (
    fs.existsSync(session) &&
    Date.now() - fs.statSync(session).mtimeMs > 30000 &&
    /^[a-f0-9]{64}(?:[a-f0-9]{32})?$/.test(fs.readFileSync(session, "utf8"))
  )
    fs.unlinkSync(session);
  fs.writeFileSync(session, token, { mode: 0o600, flag: "wx" });
  function stop() {
    try {
      if (fs.readFileSync(session, "utf8") === token) fs.unlinkSync(session);
    } catch {}
    server.stop().finally(() => process.exit());
  }
  setInterval(() => {
    try {
      if (fs.readFileSync(session, "utf8") !== token) return stop();
      const now = new Date();
      fs.utimesSync(session, now, now);
    } catch {
      stop();
    }
  }, 5000).unref();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  setTimeout(stop, 2 * 3600 * 1000).unref();
  if (proxy)
    console.warn(
      "代理模式允许调用真实插件 API，包括写入和执行命令。仅供可信页面使用。"
    );
  console.log(
    "开发会话（两小时内有效），开发版插件运行时直接访问 " + origin + "/"
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
