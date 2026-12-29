// Runs in the selected uBrowser document. Must not close over plugin variables.
export function capturePage(session, origin, stop) {
  if (location.origin !== origin) return { outside: true };
  let state = window[session];
  if (!state && !stop) {
    const queue = [];
    const controller = new AbortController();
    const badge = document.createElement("div");
    badge.style.cssText =
      "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "● 停止录制";
    button.style.cssText =
      "border:0;border-radius:22px;padding:10px 18px;background:#b52437;color:white;font:600 14px system-ui;cursor:pointer;box-shadow:0 3px 12px #0003";
    badge.attachShadow({ mode: "closed" }).append(button);
    document.documentElement.append(badge);
    state = window[session] = { queue, controller, badge, stopped: false };
    button.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      state.stopped = true;
      controller.abort();
      button.textContent = "正在结束…";
    });
    function selector(el) {
      for (const attr of [
        "data-testid",
        "data-test",
        "id",
        "name",
        "aria-label",
      ]) {
        const value = el.getAttribute(attr);
        if (!value || value.length > 100 || /\d{6}/.test(value)) continue;
        const escaped = CSS.escape(value);
        const css =
          attr === "id"
            ? "#" + escaped
            : el.localName + "[" + attr + '="' + escaped + '"]';
        if (document.querySelectorAll(css).length === 1) return css;
      }
      const path = [];
      for (let e = el; e && e.parentElement; e = e.parentElement) {
        const siblings = Array.from(e.parentElement.children).filter(
          (s) => s.localName === e.localName
        );
        path.unshift(
          e.localName +
            (siblings.length > 1
              ? ":nth-of-type(" + (siblings.indexOf(e) + 1) + ")"
              : "")
        );
        if (document.querySelectorAll(path.join(" > ")).length === 1)
          return path.join(" > ");
      }
      return "";
    }
    function read(event) {
      if (event.target === badge || !event.isTrusted || queue.length >= 500)
        return;
      const el =
        event.target.closest(
          "input,textarea,select,button,a,label,[role=button]"
        ) || event.target;
      if (
        el.closest(
          '[type=password],[type=file],[type=hidden],[autocomplete^="cc-"],[autocomplete*=password],[autocomplete=one-time-code]'
        ) ||
        /passw|token|secret|otp|cvv|credit.card|验证码|密码/i.test(
          [el.name, el.id, el.placeholder].join(" ")
        )
      )
        return;
      const isCheck = el.matches("input[type=checkbox],input[type=radio]");
      const kind =
        event.type === "click" ? "click" : isCheck ? "check" : "value";
      if (
        kind === "click" &&
        (isCheck ||
          el.matches(
            "textarea,select,input:not([type=button]):not([type=submit])"
          ) ||
          el.control)
      )
        return;
      if (kind !== "click" && !el.matches("input,textarea,select")) return;
      const css = selector(el);
      if (!css) return;
      const step = { kind, selector: css, time: Date.now() };
      if (kind === "value") step.value = el.value;
      if (kind === "check") step.value = el.checked;
      const prev = queue[queue.length - 1];
      if (
        kind !== "click" &&
        prev &&
        prev.kind === kind &&
        prev.selector === css
      )
        queue.pop();
      queue.push(step);
    }
    // Only the document viewport can be replayed by uBrowser.scroll(x, y).
    document.addEventListener(
      "scroll",
      (event) => {
        if (
          !event.isTrusted ||
          event.target !== document ||
          queue.length >= 500
        )
          return;
        if (queue.at(-1)?.kind === "scroll") queue.pop();
        queue.push({
          kind: "scroll",
          x: Math.round(window.scrollX),
          y: Math.round(window.scrollY),
          time: Date.now(),
        });
      },
      { passive: true, signal: controller.signal }
    );
    for (const name of ["click", "input", "change"])
      document.addEventListener(name, read, {
        capture: true,
        signal: controller.signal,
      });
  }
  if (!state) return { events: [] };
  clearTimeout(state.timer);
  const events = state.queue.splice(0);
  function dispose() {
    state.controller.abort();
    state.badge.remove();
    delete window[session];
  }
  if (stop || state.stopped) dispose();
  else state.timer = setTimeout(dispose, 3000);
  return { events, stopped: state.stopped };
}

export function startBrowser(api, url, append, end) {
  const page = new URL(url);
  if (
    !["http:", "https:"].includes(page.protocol) ||
    page.username ||
    page.password
  )
    throw Error("请输入不含凭据的 HTTP 或 HTTPS 地址");
  const session = "__qc_" + crypto.randomUUID().replaceAll("-", "");
  let stopping = false;
  const before = new Set(api.getIdleUBrowsers().map((w) => w.id));
  async function record() {
    const opened = await api.ubrowser
      .goto(page.href)
      .evaluate(capturePage, session, page.origin, false)
      .run({ show: true });
    const initial = Array.isArray(opened) && opened.find((v) => v?.outside);
    if (initial) throw Error("页面跳转到了其他来源，未开始录制");
    const candidates = api
      .getIdleUBrowsers()
      .filter(
        (w) => !before.has(w.id) && new URL(w.url).origin === page.origin
      );
    const id =
      opened?.ubrowserId ?? (candidates.length === 1 ? candidates[0].id : null);
    if (id == null) throw Error("无法确认录制窗口，请检查网址或重定向");
    let failures = 0;
    while (true) {
      const last = stopping;
      let result;
      try {
        const data = await api.ubrowser
          .evaluate(capturePage, session, page.origin, last)
          .run(id);
        result = data.find((v) => Array.isArray(v?.events) || v?.outside);
        if (!result) throw Error("无法获取网页操作");
        failures = 0;
      } catch (e) {
        if (last) return;
        if (++failures > 5) {
          if (!api.getIdleUBrowsers().some((w) => w.id === id))
            throw Error(
              "录制窗口已关闭或不可用。已保留收到的操作，下次请先点击网页内的停止录制。"
            );
          throw e;
        }
      }
      if (result?.outside) throw Error("已跨域，录制停止");
      for (const e of result?.events || []) {
        if (e?.kind === "scroll") {
          if (Number.isSafeInteger(e.x) && Number.isSafeInteger(e.y))
            append({ kind: "scroll", x: e.x, y: e.y, time: Date.now() });
          continue;
        }
        if (
          !["click", "value", "check"].includes(e.kind) ||
          typeof e.selector !== "string" ||
          e.selector.length > 2048
        )
          continue;
        if (e.kind === "value" && typeof e.value !== "string") continue;
        if (e.kind === "check" && typeof e.value !== "boolean") continue;
        append({
          kind: e.kind,
          selector: e.selector,
          value: e.value,
          time: Number(e.time) || Date.now(),
        });
      }
      if (last || result?.stopped) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  record().then(
    () => end(""),
    (e) => end(e.message)
  );
  return () => {
    stopping = true;
  };
}
