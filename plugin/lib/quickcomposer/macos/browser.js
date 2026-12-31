const { invoke } = require("../../swift");
const browserAction = (action, browser = "Microsoft Edge", value) =>
  invoke("browser." + action, { app: browser, value });
module.exports = {
  getUrl: (browser) => browserAction("getUrl", browser),
  setUrl: (browser, url) => browserAction("setUrl", browser, url),
  getTabs: (browser) => browserAction("getTabs", browser),
  activateTab: (browser, index) => browserAction("activateTab", browser, index),
  // 执行脚本
  executeScript: async function (
    browser = "Microsoft Edge",
    script,
    args = {}
  ) {
    try {
      // 构建参数列表
      const argNames = Object.keys(args);
      const argValues = Object.values(args).map((v) => JSON.stringify(v));

      script = `
        (function(${argNames.join(", ")}) {
          ${script}
        })(${argValues.join(", ")})
      `;
      let result = await browserAction("executeScript", browser, script);
      result = result?.trim() || "";
      if (result === "missing value") {
        // 脚本没有返回值
        return;
      } else if (result === "##execute_script_success##") {
        // 模拟操作执行成功
        return true;
      } else if (result === "##execute_script_failed##") {
        // 模拟操作执行失败
        return false;
      }

      return result;
    } catch (error) {
      quickcommand.showSystemMessageBox("执行失败", error.toString());
      throw error;
    }
  },

  // 点击元素
  clickElement: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      if (element) {
        element.click();
        return '##execute_script_success##';
      } else {
        return '##execute_script_failed##';
      }
    `;
    return await this.executeScript(browser, script);
  },

  // 输入文本
  inputText: async function (browser = "Microsoft Edge", selector, text) {
    const script = `
      const element = document.querySelector('${selector}');
      if (element) {
        element.value = '${text}';
        element.dispatchEvent(new Event('input'));
        element.dispatchEvent(new Event('change'));
        return '##execute_script_success##';
      } else {
        return '##execute_script_failed##';
      }
    `;
    return await this.executeScript(browser, script);
  },

  // 获取文本
  getText: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      return element ? element.textContent : '';
    `;
    return await this.executeScript(browser, script);
  },

  // 获取HTML
  getHtml: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      return element ? element.innerHTML : '';
    `;
    return await this.executeScript(browser, script);
  },

  // 隐藏元素
  hideElement: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      if (element) {
        element.style.display = 'none';
        return '##execute_script_success##';
      } else {
        return '##execute_script_failed##';
      }
    `;
    return await this.executeScript(browser, script);
  },

  // 显示元素
  showElement: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      if (element) {
        element.style.display = '';
        return '##execute_script_success##';
      } else {
        return '##execute_script_failed##';
      }
    `;
    return await this.executeScript(browser, script);
  },

  // 注入CSS
  injectCSS: async function (browser = "Microsoft Edge", css) {
    const script = `
      const style = document.createElement('style');
      style.textContent = \`${css}\`;
      document.head.appendChild(style);
      return '##execute_script_success##';
    `;
    return await this.executeScript(browser, script);
  },

  // 设置Cookie
  setCookie: async function (
    browser = "Microsoft Edge",
    cookies,
    options = {}
  ) {
    const cookieStatements = cookies
      .map((cookie) => {
        let cookieString = `${cookie.name}=${cookie.value}`;
        if (options.expires) {
          const expiresDate = new Date(
            Date.now() + options.expires * 60 * 60 * 1000
          );
          cookieString += `;expires=${expiresDate.toUTCString()}`;
        }
        if (options.path) cookieString += `;path=${options.path}`;
        if (options.domain) cookieString += `;domain=${options.domain}`;
        if (options.secure) cookieString += ";secure";
        return `document.cookie = ${JSON.stringify(cookieString)};`;
      })
      .join("\n");

    const script = `
      ${cookieStatements}
      return '##execute_script_success##';
    `;

    return await this.executeScript(browser, script);
  },

  // 获取Cookie
  getCookie: async function (browser = "Microsoft Edge", name) {
    const script = `
      const value = document.cookie
        .split('; ')
        .find(row => row.startsWith('${name}='))
        ?.split('=')[1];
      return value || '';
    `;
    return await this.executeScript(browser, script);
  },

  // 删除Cookie
  deleteCookie: async function (
    browser = "Microsoft Edge",
    name,
    path = "/",
    domain = ""
  ) {
    const script = `
      document.cookie = '${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT' +
        (${domain ? `'; domain=${domain}'` : "''"}) +
        (${path ? `'; path=${path}'` : "''"});
      return '##execute_script_success##';
    `;
    return await this.executeScript(browser, script);
  },

  // 滚动到指定位置
  scrollTo: async function (browser = "Microsoft Edge", x, y) {
    const script = `
      window.scrollTo(${x}, ${y});
      return '##execute_script_success##';
    `;
    return await this.executeScript(browser, script);
  },

  // 滚动到元素位置
  scrollToElement: async function (browser = "Microsoft Edge", selector) {
    const script = `
      const element = document.querySelector('${selector}');
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return '##execute_script_success##';
      } else {
        return '##execute_script_failed##';
      }
    `;
    return await this.executeScript(browser, script);
  },

  // 获取滚动位置
  getScrollPosition: async function (browser = "Microsoft Edge") {
    const script = `
      return JSON.stringify({
        x: window.pageXOffset || document.documentElement.scrollLeft,
        y: window.pageYOffset || document.documentElement.scrollTop
      });
    `;
    return await this.executeScript(browser, script);
  },

  // 获取页面尺寸
  getPageSize: async function (browser = "Microsoft Edge") {
    const script = `
      return JSON.stringify({
        width: Math.max(
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth
        ),
        height: Math.max(
          document.documentElement.scrollHeight,
          document.documentElement.clientHeight
        )
      });
    `;
    return await this.executeScript(browser, script);
  },

  // 等待元素出现
  waitForElement: async function (
    browser = "Microsoft Edge",
    selector,
    timeout = 5000
  ) {
    const startTime = Date.now();

    // 检查元素是否存在的函数
    const checkScript = `
      const element = document.querySelector('${selector}');
      return element ? '##execute_script_success##' : '##execute_script_failed##';
    `;

    // 轮询检查元素
    while (Date.now() - startTime < timeout) {
      const result = await this.executeScript(browser, checkScript);
      if (result === true) {
        return true;
      }
      // 等待100ms再次检查
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return false;
  },
};
