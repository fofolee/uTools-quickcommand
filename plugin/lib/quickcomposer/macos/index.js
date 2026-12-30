const app = require("./app");
const system = require("./system");
const finder = require("./finder");
const browser = require("./browser");

module.exports = {
  app,
  system,
  finder,
  browser,
  tools: require("./tools"),
};
