// Runs in the selected uBrowser document. Must not close over plugin variables.
export function capturePage(session, origin, stop, follow) {
  if (location.href === "about:blank" || !document.documentElement)
    return { pending: true };
  if (
    location.origin !== origin &&
    !(follow && ["http:", "https:"].includes(location.protocol))
  )
    return { outside: true, actualOrigin: location.origin };
  let state = window[session];
  // 导航时旧文档会先于下一轮轮询销毁，只交接点击、滚动和手动输入占位，不写入表单值。
  const carried = [];
  if (!state) {
    try {
      const raw = sessionStorage.getItem(session);
      if (raw) {
        sessionStorage.removeItem(session);
        const saved = JSON.parse(raw);
        if (saved.expires > Date.now() && Array.isArray(saved.events))
          carried.push(
            ...saved.events
              .slice(0, 500)
              .filter((e) => ["click", "scroll", "manual"].includes(e?.kind))
          );
      }
    } catch {
      /* 页面可能禁用存储。 */
    }
  }
  if (!state && !stop) {
    const queue = [];
    const controller = new AbortController();
    const badge = document.createElement("div");
    badge.style.cssText =
      "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent =
      "● 停止录制" +
      (location.origin !== origin ? " · " + location.hostname : "");
    button.style.cssText =
      "border:0;border-radius:22px;padding:10px 18px;background:#b52437;color:white;font:600 14px system-ui;cursor:pointer;box-shadow:0 3px 12px #0003";
    badge.attachShadow({ mode: "closed" }).append(button);
    document.documentElement.append(badge);
    state = window[session] = { queue, controller, badge, stopped: false };
    window.addEventListener(
      "pagehide",
      () => {
        const events = queue.filter((e) =>
          ["click", "scroll", "manual"].includes(e.kind)
        );
        try {
          if (events.length)
            sessionStorage.setItem(
              session,
              JSON.stringify({ events, expires: Date.now() + 15000 })
            );
        } catch {
          // 禁用网页存储时仍要清理上一页的监听器。
        } finally {
          clearTimeout(state.timer);
          dispose();
        }
      },
      { signal: controller.signal }
    );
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
    const protectedFields = new WeakSet();
    function read(event) {
      if (event.target === badge || !event.isTrusted || queue.length >= 500)
        return;
      const el =
        event.target.closest(
          "input,textarea,select,button,a,label,[role=button]"
        ) || event.target;
      if (el.matches("input[type=file],input[type=hidden]")) return;
      if (
        protectedFields.has(el) ||
        el.closest(
          '[type=password],[autocomplete^="cc-"],[autocomplete*=password],[autocomplete=one-time-code]'
        ) ||
        /passw|token|secret|otp|cvv|credit.card|验证码|密码/i.test(
          [el.name, el.id, el.placeholder].join(" ")
        )
      ) {
        if (!el.matches("input,textarea")) return;
        protectedFields.add(el);
        if (event.type === "click") return;
        const css = selector(el);
        if (css)
          queue.push({ kind: "manual", selector: css, time: Date.now() });
        return;
      }
      if (
        event.type === "click" &&
        el.matches("a[href]") &&
        (el.target === "_blank" ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey)
      )
        button.textContent = "仅录制此窗口 · 新窗口未录制 · 停止录制";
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

    document.addEventListener(
      "scroll",
      (event) => {
        if (!event.isTrusted || queue.length >= 500) return;
        const el = event.target;
        const viewport = el === document || el === document.scrollingElement;
        if (!viewport && (!el?.matches || el.matches("textarea,input"))) return;
        const css = viewport ? undefined : selector(el);
        if (!viewport && !css) return;
        const prev = queue.at(-1);
        if (prev?.kind === "scroll" && prev.selector === css) queue.pop();
        queue.push({
          kind: "scroll",
          selector: css,
          x: Math.round(viewport ? window.scrollX : el.scrollLeft),
          y: Math.round(viewport ? window.scrollY : el.scrollTop),
          time: Date.now(),
        });
      },
      { capture: true, passive: true, signal: controller.signal }
    );
    for (const name of ["click", "input", "change"])
      window.addEventListener(name, read, {
        capture: true,
        signal: controller.signal,
      });
  }
  if (!state) return { events: carried };
  clearTimeout(state.timer);
  const events = carried.concat(state.queue.splice(0));
  function dispose() {
    state.controller.abort();
    state.badge.remove();
    delete window[session];
  }
  if (stop || state.stopped) dispose();
  else state.timer = setTimeout(dispose, 3000);
  return { events, stopped: state.stopped };
}

// 首次加载核对目标地址，开始后只跟随已确认的窗口。
function entryOrigin(page, url) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return null;
  }
  if (target.origin === page.origin) return page.origin;
  if (page.port || target.port || target.username || target.password)
    return null;
  if (
    target.protocol !== page.protocol &&
    !(page.protocol === "http:" && target.protocol === "https:")
  )
    return null;
  const host = page.hostname;
  return target.hostname === host ||
    target.hostname === "www." + host ||
    "www." + target.hostname === host
    ? target.origin
    : null;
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
  const nextPoll = () => new Promise((resolve) => setTimeout(resolve, 150));
  const before = new Set(api.getIdleUBrowsers().map((w) => w.id));
  async function record() {
    const opened = await api.ubrowser.goto(page.href).run({ show: true });
    if (stopping) return;
    // run 的最后一项是仍打开的实例。旧宿主没有返回实例时才查闲置窗口。
    const instance = Array.isArray(opened) ? opened.at(-1) : opened;
    let id = instance?.id ?? opened?.ubrowserId;
    const deadline = Date.now() + 15000;
    while (id == null) {
      const candidates = api
        .getIdleUBrowsers()
        .filter((w) => !before.has(w.id) && entryOrigin(page, w.url));
      if (candidates.length === 1) {
        id = candidates[0].id;
        break;
      }
      if (candidates.length > 1 || Date.now() >= deadline)
        throw Error("无法确认录制窗口，请检查网址或重定向");
      await nextPoll();
      if (stopping) return;
    }
    let origin = entryOrigin(page, instance?.url) || page.origin;
    let started = false;
    let failures = 0;
    while (true) {
      const last = stopping;
      if (!started && last) return;
      if (!started && Date.now() > deadline)
        throw Error("等待录制页面加载超时，请检查网址或网络");
      let result;
      try {
        const data = await api.ubrowser
          .evaluate(capturePage, session, origin, last, started)
          .run(id);
        result = data.find(
          (v) => Array.isArray(v?.events) || v?.outside || v?.pending
        );
        if (!result) throw Error("无法获取网页操作");
        if (!result.pending) failures = 0;
      } catch (e) {
        if (last) return;
        if (++failures > 5) {
          if (!api.getIdleUBrowsers().some((w) => w.id === id))
            throw Error(
              "录制窗口已关闭或不可用。已保留收到的操作，下次请先点击网页内的停止录制。"
            );
          if (!started || failures > 30) throw e;
        }
      }
      if (result?.outside) {
        if (started) throw Error("当前页面不支持录制，已停止");
        const target = entryOrigin(page, result.actualOrigin);
        if (!target || target === origin)
          throw Error(
            "网页未在预期来源打开，请确认最终网址后重新录制：" +
              (result.actualOrigin || "未知来源")
          );
        origin = target;
      }
      if (result?.pending && started && ++failures > 30)
        throw Error("录制页面不可用，已停止录制");
      if (result?.events) started = true;
      for (const e of result?.events || []) {
        if (e?.kind === "scroll") {
          if (
            Number.isSafeInteger(e.x) &&
            Number.isSafeInteger(e.y) &&
            (e.selector == null ||
              (typeof e.selector === "string" && e.selector.length <= 2048))
          )
            append({
              kind: "scroll",
              selector: e.selector,
              x: e.x,
              y: e.y,
              time: Number(e.time) || Date.now(),
            });
          continue;
        }
        if (e?.kind === "manual") {
          if (typeof e.selector === "string" && e.selector.length <= 2048)
            append({
              kind: "manual",
              selector: e.selector,
              time: Number(e.time) || Date.now(),
            });
          continue;
        }
        if (
          !["click", "value", "check"].includes(e?.kind) ||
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
      await nextPoll();
    }
  }
  record().then(
    () => end(""),
    (e) => {
      end(e.message);
      api.showNotification?.("网页录制已停止 · " + e.message);
    }
  );
  return () => {
    stopping = true;
  };
}
