const { ipcRenderer } = require("electron");
const { commandIcon, mountPanel } = require("./panel");
let panel, pickingFiles = false;
const el = (id) => document.getElementById(id);
let parentId, state, timer, dragging, offset;
const send = (action, value) => ipcRenderer.sendTo(parentId, "qc-dock", action, value);

function renderBar() {
  const list = document.querySelector("main");
  const buttons = state.items.map(({ code, name, icon, disabled, fileDialog, dynamic }, i) => {
    const button = document.createElement("button");
    button.title =
      name + (disabled ? " · 当前不可用" : i < 9 ? " (" + (i + 1) + ")" : "") + " · 右键管理命令";
    if (dynamic) {
      button.className = "dynamic";
      button.title += " · 匹配当前应用";
    }
    button.setAttribute("aria-label", name);
    button.setAttribute("aria-disabled", !!disabled);
    button.append(commandIcon(icon, "../../"), state.labels ? name : "");
    button.onclick = () => {
      if (disabled || pickingFiles) return;
      if (!fileDialog) return send("run", { code });
      // 主插件在后台时无法弹出文件对话框，直接由当前 Dock 托管。
      pickingFiles = true;
      clearTimeout(timer);
      try {
        const paths = utools.showOpenDialog(fileDialog);
        if (paths?.length) send("run", { code, paths });
      } catch (error) {
        utools.showNotification(error.message);
      } finally {
        pickingFiles = false;
        scheduleHide();
      }
    };
    button.oncontextmenu = (e) => {
      e.preventDefault();
      send("context", code);
    };
    if (dynamic) return button;
    button.draggable = true;
    button.ondragstart = (e) => {
      clearTimeout(timer);
      dragging = code;
      e.dataTransfer.setData("text/plain", name);
      e.dataTransfer.effectAllowed = "move";
    };
    button.ondragover = (e) => {
      if (!dragging) return;
      e.preventDefault();
      button.classList.add("target");
    };
    button.ondragleave = () => button.classList.remove("target");
    button.ondrop = (e) => {
      e.preventDefault();
      button.classList.remove("target");
      if (dragging && dragging !== code) send("move", { from: dragging, to: code });
      dragging = null;
    };
    button.ondragend = () => {
      dragging = null;
      scheduleHide();
    };
    return button;
  });
  if (!buttons.length) {
    const empty = document.createElement("small");
    empty.textContent = state.matchError ? "匹配不可用" : "暂无匹配";
    empty.title = state.matchError || "切换应用或添加固定命令";
    buttons.push(empty);
  }
  const scroll = [list.scrollLeft, list.scrollTop];
  list.replaceChildren(...buttons);
  list.scrollTo(...scroll);
  list.onwheel = (e) => {
    if (state.vertical && !e.deltaX) list.scrollLeft += e.deltaY;
  };
}

function finish() {
  if (state.menu) return send("context", null);
  if (!state.editing || (!state.items.length && !state.canMatch)) send("close");
  else send("edit", false);
}

function scheduleHide() {
  clearTimeout(timer);
  if (
    !pickingFiles &&
    !state.menu &&
    !state.editing &&
    !state.hidden &&
    state.autoHide &&
    state.edge &&
    !offset &&
    !dragging
  ) {
    timer = setTimeout(() => {
      if (!document.body.matches(":hover")) send("hide", true);
    }, 600);
  }
}

function bind() {
  el("dismiss").onclick = () => send("context", null);
  window.addEventListener("blur", () => {
    if (state?.menu) send("context", null);
  });
  for (const option of el("context").querySelectorAll("[data-action]"))
    option.onclick = () => send("command", option.dataset.action);
  el("close").onclick = el("done").onclick = finish;
  panel = mountPanel(el("panel"), send, "../../");
  el("add").onclick = el("settings").onclick = (e) => {
    panel.select(e.currentTarget.id === "settings");
    send("edit", true);
  };
  document.onkeydown = (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") finish();
    if (!state.menu && !state.editing && /^[1-9]$/.test(e.key))
      document.querySelector("main").children[Number(e.key) - 1]?.click();
  };
  const grip = el("grip");
  grip.onpointerdown = (e) => {
    if (e.button !== 0) return;
    grip.setPointerCapture(e.pointerId);
    offset = { x: e.clientX, y: e.clientY };
  };
  grip.onpointermove = () => {
    if (offset) send("drag", offset);
  };
  grip.onlostpointercapture = () => {
    if (offset) send("drop", offset);
    offset = null;
  };
  document.onmouseenter = () => {
    clearTimeout(timer);
    if (state.hidden) send("hide", false);
  };
  document.onmouseleave = scheduleHide;
  window.addEventListener("pagehide", () => send("dispose"));
  el("handle").onclick = () => send("hide", false);
}

ipcRenderer.on("qc-dock-state", (event, next) => {
  if (parentId && parentId !== event.senderId) return;
  if (!state) {
    parentId = event.senderId;
    bind();
  }
  const entering = next.editing && !state?.editing;
  if (entering && !next.items.length) panel.select(false);
  state = next;
  document.body.classList.toggle("dark", state.dark);
  document.body.classList.toggle("vertical", state.vertical);
  document.body.classList.toggle("icons", !state.labels);
  document.body.classList.toggle("collapsed", state.hidden);
  document.body.style.setProperty("--size", state.size + "px");
  el("bar").hidden = state.editing || !!state.menu;
  el("context").hidden = !state.menu;
  el("editor").hidden = !state.editing;
  scheduleHide();
  if (state.menu) {
    const target = state.items.find(item => item.code === state.menu);
    el("target").textContent = target.name;
    document.querySelector('[data-action="remove"]').hidden = !!target.dynamic;
    return;
  }
  if (!state.editing) return renderBar();
  panel.update(state);
  el("done").textContent = state.items.length || state.canMatch ? "完成" : "关闭";
  if (entering && document.hasFocus()) panel.focus();
});
