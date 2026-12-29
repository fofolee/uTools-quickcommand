import { install } from "./adapter";
install()
  .then(() =>
    window.qcWeb.scratch ||
    location.pathname === "/canvas" ||
    new URLSearchParams(location.search).has("canvas")
      ? import("./mount")
      : import("./app")
  )
  .catch((e) => {
    document.getElementById("q-app").textContent =
      "Web 初始化失败，请检查开发版连接并刷新。" + e.message;
    console.error(e);
  });
