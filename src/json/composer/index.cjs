// Quasar 和 Node 测试共用同一份清单，数组顺序即画布展示顺序。
module.exports = {
  basics: [
    require("./grades.json"),
    require("./products.json"),
    require("./mouse.json"),
  ],
  browser: [
    require("./form.json"),
    require("./bilibili.json"),
    require("./books.json"),
  ],
  system: [
    require("./wechat.json"),
    require("./finder.json"),
    require("./windows.json"),
    require("./linux.json"),
    require("./info.json"),
  ],
};
