const assert = require("node:assert/strict");
const { matchIcon, searchIcons } = require("../src/js/commandIcon/icons8");

module.exports = async function testIcons8() {
  const original = global.fetch;
  const queries = [];
  global.fetch = async (url) => {
    const params = new URL(url).searchParams;
    queries.push(Object.fromEntries(params));
    const term = params.get("term");
    return {
      ok: true,
      json: async () => ({
        icons:
          term === "missing" ? [] : [{ platform: "color", commonName: term }],
      }),
    };
  };
  try {
    const png = await matchIcon(
      "不上传命令名",
      ["missing", "Broken", "color picker", "ignored"],
      async (url) => {
        if (url.endsWith("/broken.png")) throw Error("无效图片");
        assert.equal(url, "https://img.icons8.com/color/2x/color%20picker.png");
        return "data:image/png;base64,AAAA";
      }
    );
    assert.match(png, /^data:image\/png/);
    assert.deepEqual(
      queries.map((q) => q.term),
      ["missing", "broken", "color picker"]
    );
    assert(
      queries.every(
        (q) => q.language === "en" && q.amount === "1" && q.platform === "color"
      )
    );
    await matchIcon("取色器", undefined, (url) => url);
    assert.equal(queries.at(-1).language, "zh");
    await assert.rejects(
      matchIcon("测试", ["missing"], () => {}),
      /未找到/
    );
    await searchIcons("测试", "color,fluent");
    assert.equal(queries.at(-1).amount, "300");
    assert.equal(queries.at(-1).platform, "color,fluent");
  } finally {
    global.fetch = original;
  }
  console.log("Icons8 首图、备选词、命令名兜底及手动搜索通过");
};
