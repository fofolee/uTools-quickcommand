/* eslint-env node */

/*
 * This file runs in a Node context (it's NOT transpiled by Babel), so use only
 * the ES6 features that are supported by your Node version. https://node.green/
 */

// Configuration for your app
// https://v2.quasar.dev/quasar-cli-webpack/quasar-config-js

const ESLintPlugin = require("eslint-webpack-plugin");
const MonacoEditorPlugin = require("monaco-editor-webpack-plugin");
const CopyPlugin = require("copy-webpack-plugin");
const path = require("path");

const { configure } = require("quasar/wrappers");

module.exports = configure(function (ctx) {
  require("./scripts/buildApiIndex.cjs")();
  return {
    // https://v2.quasar.dev/quasar-cli-webpack/supporting-ts
    supportTS: false,

    // https://v2.quasar.dev/quasar-cli-webpack/prefetch-feature
    // preFetch: true,

    // app boot file (/src/boot)
    // --> boot files are part of "main.js"
    // https://v2.quasar.dev/quasar-cli-webpack/boot-files
    boot: [],

    // https://v2.quasar.dev/quasar-cli-webpack/quasar-config-js#Property%3A-css
    css: [
      "app.css",
      "composer.css",
      "markdown.css",
      "monaco.css",
      "qinput.css",
    ],

    // https://github.com/quasarframework/quasar/tree/dev/extras
    extras: [
      // 'ionicons-v4',
      // 'mdi-v5',
      // 'fontawesome-v6',
      // 'eva-icons',
      // 'themify',
      // 'line-awesome',
      // 'roboto-font-latin-ext', // this or either 'roboto-font', NEVER both!

      "roboto-font", // optional, you are not bound to it
      "material-icons", // optional, you are not bound to it
    ],

    // Full list of options: https://v2.quasar.dev/quasar-cli-webpack/quasar-config-js#Property%3A-build
    build: {
      env: { BABEL_TYPES_8_BREAKING: false },
      vueRouterMode: "hash", // available values: 'hash', 'history'

      // 产物里的 development 入口指向 quasar dev 的 8080，uTools 开发者工具加载该目录时会优先连它，
      // 没启动 dev server 就是白屏，所以打包完直接去掉
      afterBuild: async ({ quasarConf }) => {
        const fs = require("fs");
        const pluginJson = path.join(quasarConf.build.distDir, "plugin.json");
        if (!fs.existsSync(pluginJson)) return;
        const pluginConfig = JSON.parse(fs.readFileSync(pluginJson, "utf8"));
        delete pluginConfig.development;
        // Ship the desktop entry directly, without the optional debug wrapper.
        const dir = quasarConf.build.distDir;
        fs.renameSync(path.join(dir, "main.js"), path.join(dir, "preload.js"));
        fs.writeFileSync(pluginJson, JSON.stringify(pluginConfig, null, 2));
      },

      // transpile: false,
      // publicPath: '/',

      // Add dependencies for transpiling with Babel (Array of string/regex)
      // (from node_modules, which are by default not transpiled).
      // Applies only if "transpile" is set to true.
      // transpileDependencies: [],

      // rtl: true, // https://quasar.dev/options/rtl-support
      // preloadChunks: true,
      // showProgress: false,
      // gzip: true,
      // analyze: true,

      // Options below are automatically set depending on the env, set them if you want to override
      // extractCSS: false,

      // https://v2.quasar.dev/quasar-cli-webpack/handling-webpack
      // "chain" is a webpack-chain object https://github.com/neutrinojs/webpack-chain

      chainWebpack(chain) {
        // Babel types also probes process.env itself in browser bundles.
        chain
          .plugin("babel-env")
          .use(require("webpack").DefinePlugin, [{ "process.env": "({})" }]);
        chain.plugin("eslint-webpack-plugin").use(ESLintPlugin, [
          {
            extensions: ["js", "vue"],
          },
        ]);
        chain.plugin("monaco-editor-webpack-plugin").use(MonacoEditorPlugin, [
          {
            languages: ["typescript", "javascript", "html", "json"],
          },
        ]);
        chain.plugin("copy-webpack-plugin").use(CopyPlugin, [
          {
            patterns: [
              {
                from: "./plugin/",
                to: ".",
                globOptions: {
                  followSymbolicLinks: false,
                  ignore: [
                    "**/*.map",
                    "**/*.gz",
                    ...(ctx.prod ? ["**/lib/webBridge/**", "**/plugin/preload.js"] : []),
                  ],
                },
                info: {
                  minimized: true,
                },
              },
            ],
          },
        ]);
        chain.resolve.alias.set(
          "plugins",
          path.join(__dirname, "./src/plugins")
        );
        chain.resolve.alias.set("js", path.join(__dirname, "./src/js"));
        chain.resolve.alias.set("css", path.join(__dirname, "./src/css"));
      },
      extendWebpack(cfg) {
        cfg.optimization.splitChunks = {
          chunks: "all",
          maxSize: 1 * 1000 * 1000,
          minSize: 200 * 1000,
          cacheGroups: {
            vendors: {
              test: /[\\/]node_modules[\\/]/,
              name: "vendors",
              chunks: "all",
            },
          },
        };
      },
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-webpack/quasar-config-js#Property%3A-devServer
    devServer: {
      server: {
        type: "http",
      },
      port: 8080,
      open: false, // opens browser window automatically
    },

    // https://v2.quasar.dev/quasar-cli-webpack/quasar-config-js#Property%3A-framework
    framework: {
      config: {},

      // iconSet: 'material-icons', // Quasar icon set
      // lang: 'en-US', // Quasar language pack

      // For special cases outside of where the auto-import strategy can have an impact
      // (like functional components as one of the examples),
      // you can manually specify Quasar components/directives to be available everywhere:
      //
      // components: [],
      // directives: [],

      // Quasar plugins
      plugins: ["Notify", "Dialog"],
    },

    // animations: 'all', // --- includes all animations
    // https://quasar.dev/options/animations
    animations: [],

    // https://v2.quasar.dev/quasar-cli-webpack/developing-ssr/configuring-ssr
    ssr: {
      pwa: false,

      // manualStoreHydration: true,
      // manualPostHydrationTrigger: true,

      prodPort: 3000, // The default port that the production server should use
      // (gets superseded if process.env.PORT is specified at runtime)

      maxAge: 1000 * 60 * 60 * 24 * 30,
      // Tell browser when a file from the server should expire from cache (in ms)

      chainWebpackWebserver(chain) {
        chain.plugin("eslint-webpack-plugin").use(ESLintPlugin, [
          {
            extensions: ["js"],
          },
        ]);
      },

      middlewares: [
        ctx.prod ? "compression" : "",
        "render", // keep this as last one
      ],
    },

    // https://v2.quasar.dev/quasar-cli-webpack/developing-pwa/configuring-pwa
    pwa: {
      workboxPluginMode: "GenerateSW", // 'GenerateSW' or 'InjectManifest'
      workboxOptions: {}, // only for GenerateSW

      // for the custom service worker ONLY (/src-pwa/custom-service-worker.[js|ts])
      // if using workbox in InjectManifest mode

      chainWebpackCustomSW(chain) {
        chain.plugin("eslint-webpack-plugin").use(ESLintPlugin, [
          {
            extensions: ["js"],
          },
        ]);
      },

      manifest: {
        name: `quickcommand`,
        short_name: `quickcommand`,
        description: `plugin for uTools`,
        display: "standalone",
        orientation: "portrait",
        background_color: "#ffffff",
        theme_color: "#027be3",
      },
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-webpack/developing-cordova-apps/configuring-cordova
    cordova: {
      // noIosLegacyBuildFlag: true, // uncomment only if you know what you are doing
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-webpack/developing-capacitor-apps/configuring-capacitor
    capacitor: {
      hideSplashscreen: true,
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-webpack/developing-electron-apps/configuring-electron
    electron: {
      bundler: "packager", // 'packager' or 'builder'

      packager: {
        // https://github.com/electron-userland/electron-packager/blob/master/docs/api.md#options
        // OS X / Mac App Store
        // appBundleId: '',
        // appCategoryType: '',
        // osxSign: '',
        // protocol: 'myapp://path',
        // Windows only
        // win32metadata: { ... }
      },

      builder: {
        // https://www.electron.build/configuration/configuration

        appId: "quickcommand",
      },

      // "chain" is a webpack-chain object https://github.com/neutrinojs/webpack-chain

      chainWebpackMain(chain) {
        chain.plugin("eslint-webpack-plugin").use(ESLintPlugin, [
          {
            extensions: ["js"],
          },
        ]);
      },

      chainWebpackPreload(chain) {
        chain.plugin("eslint-webpack-plugin").use(ESLintPlugin, [
          {
            extensions: ["js"],
          },
        ]);
      },
    },
  };
});
