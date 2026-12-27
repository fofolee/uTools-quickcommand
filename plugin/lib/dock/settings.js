// 主窗口和独立的 preload 共用同一组控件，宿主只负责保存、同步状态。
const trialMinutes = 5;
const fields = [
  ["enabled", "开启悬浮栏"],
  ["autoStart", "随插件启动"],
  ["vertical", "排列方向", [[false, "横向"], [true, "纵向"]]],
  ["size", "图标大小", [[26, "小"], [34, "中"], [44, "大"]]],
  ["labels", "显示命令名称"],
  ["autoHide", "贴边自动隐藏"],
];

function validSetting(key, value) {
  return fields.some(([name, , options]) => name === key &&
    (options ? options.some(([v]) => v === value) : typeof value === "boolean"));
}

function mountSettings(container, change) {
  container.classList.add("dock-options");
  const updates = fields.map(([key, title, options]) => {
    const row = document.createElement(options ? "div" : "label");
    const caption = document.createElement("span");
    caption.textContent = title;
    row.append(caption);
    container.append(row);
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
  const hint = document.createElement("small");
  hint.textContent = "拖动手柄到屏幕边缘即可吸附。开启自动隐藏后，鼠标移回边缘即可展开。";
  container.append(hint);
  return (state) => updates.forEach((update) => update(state));
}

module.exports = { mountSettings, validSetting, trialMinutes };
