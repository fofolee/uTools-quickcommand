const { ipcRenderer } = require("electron");

ipcRenderer.once("qc-dock-init", (event, { items, dark }) => {
  const parent = event.senderId;
  const list = document.querySelector("main");
  document.body.classList.toggle("dark", dark);
  items.forEach(({ code, name, icon }, i) => {
    const button = document.createElement("button");
    const image = document.createElement("img");
    image.alt = "";
    image.src = /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(icon)
      ? icon : /^logo\/[\w.-]+$/.test(icon) ? "../../" + icon : "../../logo.png";
    button.title = name + (i < 9 ? ` (${i + 1})` : "");
    button.append(image, name);
    button.onclick = () => ipcRenderer.sendTo(parent, "qc-dock-run", code);
    list.append(button);
  });
  list.onwheel = (e) => { if (!e.deltaX) list.scrollLeft += e.deltaY; };
  document.querySelector("#close").onclick = () => window.close();
  document.onkeydown = (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") window.close();
    if (/^[1-9]$/.test(e.key)) list.children[Number(e.key) - 1]?.click();
  };
});
