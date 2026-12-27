const { mountSettings } = require("./settings");

function commandIcon(icon, base = "") {
  const image = document.createElement("img");
  image.alt = "";
  image.draggable = false;
  image.src = /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(icon)
    ? icon
    : /^logo\/[\w.-]+$/.test(icon)
    ? base + icon
    : base + "logo.png";
  image.loading = "lazy";
  return image;
}

// 两个窗口使用相同的标签页和命令列表，只有图标的相对路径不同。
function mountPanel(container, change, base = "") {
  container.classList.add("dock-panel");
  container.innerHTML = `
    <nav>
      <button class="commands">固定命令</button>
      <button class="appearance">外观与停靠</button>
    </nav>
    <section class="picker">
      <input class="search" type="search" placeholder="搜索可运行的命令" aria-label="搜索命令">
      <div class="results"></div>
      <small>在悬浮栏拖动图标排序，右键管理命令</small>
    </section>
    <section class="options" hidden></section>
  `;
  const find = (name) => container.querySelector("." + name);
  const search = find("search");
  const picker = find("picker");
  const options = find("options");
  const updateSettings = mountSettings(options, change);
  const list = find("results");
  let state;

  function results() {
    if (!state || picker.hidden) return;
    const query = search.value.trim().toLowerCase();
    const pins = new Set(state.items.map((item) => item.code));
    const rows = [...state.items, ...state.catalog.filter((item) => !pins.has(item.code))];
    const scroll = list.scrollTop;
    list.replaceChildren();
    for (const { name, code, icon, disabled } of rows) {
      if (!name.toLowerCase().includes(query)) continue;
      const row = document.createElement("button");
      const title = document.createElement("span");
      title.textContent = name + (disabled ? " · 当前不可用" : "");
      const mark = document.createElement("b");
      mark.textContent = pins.has(code) ? "✓" : "＋";
      row.setAttribute("aria-pressed", pins.has(code));
      row.append(commandIcon(icon, base), title, mark);
      row.onclick = () => change("pin", code);
      list.append(row);
    }
    if (!list.childElementCount) list.textContent = "没有匹配的可运行命令";
    list.scrollTop = scroll;
  }

  function select(appearance) {
    options.hidden = !appearance;
    picker.hidden = appearance;
    find("commands").setAttribute("aria-pressed", !appearance);
    find("appearance").setAttribute("aria-pressed", appearance);
    if (!appearance) results();
  }
  function focus() {
    if (!picker.hidden) search.focus();
  }
  find("commands").onclick = () => { select(false); focus(); };
  find("appearance").onclick = () => select(true);
  search.oninput = results;
  select(false);
  return {
    select(appearance) {
      search.value = "";
      select(appearance);
    },
    focus,
    update(next) {
      state = next;
      updateSettings(state);
      results();
    },
  };
}

module.exports = { mountPanel, commandIcon };
