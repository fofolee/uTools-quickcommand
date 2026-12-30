const quickcomposer = {
  get data() {
    return require("./data");
  },
  get simulate() {
    return require("./simulate");
  },
  get file() {
    return require("./file");
  },
  get system() {
    return require("./system");
  },
  get network() {
    return require("./network");
  },
  get coding() {
    return require("./coding");
  },
  get math() {
    return require("./math");
  },
  get audio() {
    return require("./audio");
  },
  get image() {
    return require("./image");
  },
  get windows() {
    return require("./windows");
  },
  get macos() {
    return require("./macos");
  },
  get status() {
    return require("./status");
  },
  get browser() {
    return require("./browser");
  },
  get video() {
    return require("./video");
  },
};

module.exports = quickcomposer;
