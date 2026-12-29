import { install } from "./adapter";
install()
  .then(() => import("./mount"))
  .catch((e) => {
    document.getElementById("app").textContent =
      "Web 画布初始化失败，请检查开发版连接并刷新。" + e.message;
  });
