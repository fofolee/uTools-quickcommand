// 使用目标运行时执行：electron tests/htmlResult.electron.js
const { app, BrowserWindow } = require("electron");
const { readFileSync } = require("fs");
const assert = require("assert");
const { parse } = require("@vue/compiler-sfc");

const read = (file) => readFileSync(require.resolve(file), "utf8");
const { descriptor } = parse(read("../src/components/HtmlResult.vue"));
const component = descriptor.script.content.replace(
  "export default",
  "const component ="
);

async function test(webSecurity, http = false) {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { webSecurity, backgroundThrottling: false },
  });
  if (!http) await win.loadFile(require.resolve("../src/index.template.html"));
  else {
    const server = require("http")
      .createServer((req, res) => res.end("<!DOCTYPE html><body></body>"))
      .listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    await win.loadURL("http://127.0.0.1:" + server.address().port + "/");
    server.close();
  }
  await win.webContents.executeJavaScript(read("vue/dist/vue.global.prod.js"));
  const result = await win.webContents.executeJavaScript(`(async () => {
    ${component}
    component.template = ${JSON.stringify(descriptor.template.content)};
    const notices = [];
    window.lodashM = { cloneDeep: value => ({ ...value }) };
    window.utools = { isDarkColors: () => true };
    window.quickcommand = {
      showMessageBox: text => notices.push(text),
      readClipboard: () => "模拟剪贴板",
      kill: (pid, signal, done) => done("模拟回调"),
      userData: { get: () => 42 }
    };
    const html = '<div style="position:absolute;height:180px">中文</div><script>' +
      'quickcommand.kill(123, "SIGTERM", msg => console.log(msg));' +
      'window.onload = () => console.log(quickcommand.readClipboard(), quickcommand.userData.get(), utools.isDarkColors(), typeof parent, typeof require);' +
      '</script>';
    const heights = [];
    const app = Vue.createApp(component, { html, onResize: h => heights.push(h) });
    const vm = app.mount(document.body);
    const frame = document.querySelector("iframe");
    await new Promise(resolve => setTimeout(resolve, 100));
    if (vm.restricted) {
      const state = { restricted: true, height: frame.height, preview: frame.srcdoc.includes("中文") };
      app.unmount();
      return state;
    }
    frame.contentWindow.document.body.style.height = "240px";
    await new Promise(resolve => setTimeout(resolve, 100));
    const state = { notices, heights, sandbox: frame.sandbox.value,
      color: frame.contentWindow.document.body.style.color, text: frame.contentWindow.document.body.innerText };
    app.unmount();
    return state;
  })()`);
  console.log(process.versions.electron, { webSecurity }, result);
  if (http && webSecurity) {
    assert.deepStrictEqual(result, {
      restricted: true,
      height: "300",
      preview: true,
    });
    return;
  }
  assert.strictEqual(result.sandbox, "allow-scripts allow-forms");
  assert.strictEqual(result.text, "中文");
  assert.strictEqual(result.color, "white");
  assert.deepStrictEqual(result.notices, [
    "模拟回调",
    "模拟剪贴板 42 true undefined undefined",
  ]);
  assert.deepStrictEqual(result.heights, [180, 260]);
}

app
  .whenReady()
  .then(async () => {
    await test(true);
    await test(false);
    await test(false, true);
    await test(true, true);
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
