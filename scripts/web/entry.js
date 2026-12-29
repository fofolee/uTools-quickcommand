import { install } from "./adapter";
install()
  .then(() =>
    window.qcWeb.scratch ||
    location.pathname === "/canvas" ||
    new URLSearchParams(location.search).has("canvas")
      ? import("./ui/mount")
      : import("./ui/app")
  )
  .catch((e) => {
    const root = document.getElementById("q-app");
    root.innerHTML = `<main style="font:16px/1.7 system-ui;max-width:520px;margin:15vh auto;padding:24px;color:#253a3c"><h2>快捷命令 · 开发版未连接</h2><p></p><button style="font:inherit;color:white;background:#007b74;border:0;padding:6px 20px;border-radius:6px;cursor:pointer">重新连接</button>　<a href="/?offline" style="color:#007b74">仅使用本地数据</a></main>`;
    root.querySelector("p").textContent = e.message;
    root.querySelector("button").onclick = () => location.reload();
  });
