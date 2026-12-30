const axios = require("axios");
const http = require("http");
const https = require("https");
const { createRequire } = require("module");
const path = require("path");

// Resolve user modules relative to the plugin root in both development and builds.
const load = createRequire(path.join(__dirname, "../../preload.js"));

// Preserve the existing Node HTTP adapter used by historical commands.
const nodeAxios = axios.create({
  httpAgent: new http.Agent(),
  httpsAgent: new https.Agent({
    rejectUnauthorized: false,
  }),
});
nodeAxios.defaults.adapter = "http";

module.exports = (utools, quickcomposer) => ({
  ...require("../quickcommand/shortCodes"),
  fetch: window.fetch.bind(window),
  utools,
  electron: require("electron"),
  axios: nodeAxios,
  Audio,
  AbortController,
  AbortSignal,
  Buffer,
  require: load,
  fs: require("fs"),
  os: require("os"),
  path,
  child_process: require("child_process"),
  quickcomposer,
});
