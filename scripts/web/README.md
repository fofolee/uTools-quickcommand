# Web 画布调试

使用 Node 22 和本机 Chrome。首次安装依赖可用 `npm run setup`。保留开发版所用的 `npm run dev`（8080），另开终端执行 `npm run dev:web`。打开当前项目的 uTools 开发版「快捷命令」，从右上角菜单选「分离为独立窗口」，让它在后台运行。首次引入或修改 preload 后需要关闭并重新打开开发版。

打开终端给出的完整地址。页面顶部的 `uTools … · detach` 表示启动时已连上分离窗口。普通地址 http://127.0.0.1:18912/ 在新会话里也能独立编辑和运行纯 JS。连接失败时检查开发版与端口，刷新页面。修改 Web 入口后手动刷新。

- 默认只在浏览器本地保存一个调试草稿。页面复用 Editor、命令管理与编译器，浏览器直接执行用户点运行的代码，**只使用可信的测试输入**。这里没有插件沙箱，不能执行不可信命令。
- 运行 `npm run test:web` 会新开无头 Chrome，使用当前会话专属的 uTools dbStorage 临时键，最后删除并核对。若临时键已有内容则停止，避免覆盖。不要并发运行。可设置环境变量 `QC_SCREENSHOTS` 指定截图目录。页面上的保存测试覆盖命令序列化、插件临时读写和刷新恢复，不注册触发词，也不改正式命令库。
- 服务绑定 127.0.0.1。插件仅在开发版且本地调试会话有效时提供 18913 端口的 POST /rpc，检查 Host、Origin、随机令牌和方法列表。令牌只用于本机，勿转发终端输出。Ctrl+C 停止，最长运行两小时。若异常退出，心跳超过 30 秒便失效。会话文件位于用户主目录的 .quickcommand-web-session。
- 复用适配层时，先 `await install()`（adapter.js），再动态导入依赖宿主全局变量的模块。同步平台信息来自启动快照，字符串处理复用插件纯函数。异步操作通过 HTTP 转发。可以在页面控制台试用以下调用。

```js
await qcWeb.call("utools.getAppVersion")
await qcWeb.call("quickcommand.markdownParse", "**测试**")
await qcWeb.call("quickcomposer.data.string.trim", " 示例 ")
await quickcommand.asyncSleep(100)
await utools.ubrowser.goto("http://127.0.0.1:18912/fixture.html")
  .wait("#city").value("#city", "苏州").check("#agree", true)
  .click("#add").click("#submit").run()
```

网页调试只允许随附的本地订单页，支持按元素 ID 等待、填值、勾选和点击，最后读取 #result。没有开放远程执行脚本、任意 URL、文件系统、剪贴板或桌面操作。扩展能力时，在 plugin/lib/webBridge.js 的 methods 里逐项声明处理器、校验参数，并在 adapter.js 补充相应调用。不要将客户端传来的字符串当作任意对象路径执行。
