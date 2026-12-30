const image = require("./image");
const png2icon = require("./png2icon");

module.exports = {
  ...image,
  ...require("./sharp"),
  ...png2icon,
};
