// 仅对已经换算为屏幕坐标的目标执行动作。
const methods = new Map([
  ["move", "simulateMouseMove"],
  ["click", "simulateMouseClick"],
  ["dblclick", "simulateMouseDoubleClick"],
  ["rightclick", "simulateMouseRightClick"],
]);

function targetAction(utools, action, x, y) {
  const method = methods.get(action);
  if (!method) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error("目标坐标无效");
  if (typeof utools?.[method] !== "function")
    throw Error("当前环境不支持此鼠标操作");
  return utools[method](x, y);
}

module.exports = { targetAction };
