const pluginName = "快捷命令";

export function createDockEntry(host) {
  let active = false;
  let pending;

  function redirect(keyword, ...args) {
    if (host.redirect([pluginName, keyword], ...args) === false)
      throw new Error("无法打开指令：" + keyword);
  }

  function enter(event, navigate) {
    active = true;
    // 只有编辑和定位需要接管主页跳转。
    if (pending && event.code === "configuration" && event.from === "redirect") {
      pending(true);
      return;
    }
    cancel();
    return navigate(event);
  }

  function cancel() {
    pending?.(false);
  }

  function leave() {
    active = false;
    cancel();
  }

  function resume() {
    if (active) return true;
    if (pending) return false;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending = null;
        reject(new Error("未能唤醒快捷命令，请重试"));
      }, 5000);
      pending = (ok) => {
        clearTimeout(timeout);
        pending = null;
        resolve(ok);
      };
      try {
        host.showMainWindow();
        if (pending) redirect(pluginName);
      } catch (error) {
        clearTimeout(timeout);
        pending = null;
        reject(error);
      }
    });
  }

  return { enter, leave, cancel, redirect, resume, isActive: () => active };
}
