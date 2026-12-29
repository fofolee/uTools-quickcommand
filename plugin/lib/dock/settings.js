// 主窗口和独立的 preload 共用同一组控件，宿主只负责保存、同步状态。
const trialMinutes = 5;
const fields = [
  ["enabled", "开启悬浮栏"],
  ["autoStart", "随插件启动"],
  ["vertical", "排列方向", [[false, "横向"], [true, "纵向"]]],
  ["size", "图标大小", [[26, "小"], [34, "中"], [44, "大"]]],
  ["labels", "显示命令名称"],
  ["autoHide", "贴边自动隐藏", null, "拖动手柄到屏幕边缘即可吸附。开启自动隐藏后，鼠标移回边缘即可展开。"],
  ["matchApps", "匹配当前应用", null, "切换应用时自动显示匹配的窗口命令。"],
];

const icons = {
  enabled: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
  autoStart: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
  vertical: '<rect x="4" y="4" width="6" height="16" rx="1.5"/><rect x="14" y="4" width="6" height="7" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  size: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  labels: '<path d="M4 7V5h16v2M9 20h6M12 5v15"/>',
  autoHide: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  matchApps: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><circle cx="12" cy="14.5" r="2.2"/>',
};

function validSetting(key, value) {
  return fields.some(([name, , options]) => name === key &&
    (options ? options.some(([v]) => v === value) : typeof value === "boolean"));
}

function mountSettings(container, change) {
  container.classList.add("dock-options");
  let matchHint;
  const updates = fields.map(([key, title, options, description]) => {
    const row = document.createElement(options ? "div" : "label");
    const label = document.createElement("span");
    label.className = "option-title";
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.classList.add("option-icon");
    icon.innerHTML = icons[key];
    const caption = document.createElement("span");
    caption.textContent = title;
    label.append(icon, caption);
    row.append(label);
    container.append(row);
    if (description) {
      const hint = document.createElement("small");
      hint.textContent = description;
      container.append(hint);
      if (key === "matchApps") matchHint = hint;
    }
    if (!options) {
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.name = key;
      toggle.onchange = () => change(key, toggle.checked);
      row.append(toggle);
      return (state) => {
        toggle.checked = !!state[key];
        if (key === "enabled") {
          caption.textContent = state.trialMinutes
            ? `${title} · 试用 ${state.trialMinutes} 分钟`
            : title;
        } else if (key === "autoStart") {
          toggle.disabled = !!state.trialMinutes;
          caption.textContent = toggle.disabled ? `${title} · 会员专享` : title;
        }
      };
    }
    const group = document.createElement("div");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", title);
    row.append(group);
    const buttons = options.map(([value, text]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.onclick = () => change(key, value);
      group.append(button);
      return button;
    });
    return (state) => buttons.forEach((button, i) =>
      button.setAttribute("aria-pressed", state[key] === options[i][0]));
  });
  return (state) => {
    updates.forEach((update) => update(state));
    const hint = state.matchError || "切换应用时自动显示匹配的窗口命令。";
    matchHint.textContent = state.linux
      ? hint + " Linux 前台匹配需要 X11、支持 _NET_ACTIVE_WINDOW 的窗口管理器和 xprop。Wayland 仍可使用固定命令。Debian / Ubuntu 可运行 sudo apt install x11-utils"
      : hint;
  };
}

module.exports = { mountSettings, validSetting, trialMinutes };
