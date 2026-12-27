const groups = [
  {
    key: "theme",
    label: "风格",
    options: [
      {
        label: "Fluent",
        prompt:
          "采用微软 Fluent Design 彩色应用图标风格，流畅圆润的体块与柔和转角，用同色系明暗渐变和叠层表现光照与深度。",
      },
      {
        label: "Material",
        prompt:
          "采用经典 Google Material Design 产品图标风格，网格几何、克制圆角、饱和纯色色块，用纸片叠层与利落切面表现层次，不使用渐变。",
      },
    ],
  },
  {
    key: "composition",
    label: "构图",
    options: [
      {
        label: "单主体",
        prompt: "只用一个完整、醒目的主体表达功能，轮廓简练，不添加辅助图案。",
      },
      {
        label: "双元素",
        prompt:
          "用一个主体和一个辅助意象融合成一个标志，主次分明，避免并排堆叠或零散装饰。",
      },
    ],
  },
];

function designCombinations(selection = {}) {
  return groups.reduce(
    (designs, { key, options }) => {
      const selected = selection[key] ?? [options[0].label];
      return designs.flatMap((design) =>
        options
          .filter(({ label }) => selected.includes(label))
          .map(({ label }) => ({ ...design, [key]: label }))
      );
    },
    [{}]
  );
}

function iconPrompt(name, style = "", design = {}) {
  if (!name?.trim()) throw Error("请先填写命令名称");
  const direction = groups
    .map(
      ({ key, options }) =>
        (options.find(({ label }) => label === design[key]) || options[0])
          .prompt
    )
    .join("");
  return `为软件命令「${name.trim()}」设计一枚原创彩色应用图标。${direction}根据功能选择最有辨识度的意象和协调的主色与强调色，保持品牌轮廓，在深浅背景下以36px显示仍清晰。正方形透明画布，主体居中约占85%。不要额外底板、文字标签、水印、写实材质或投影。只输出一个独立图标。${style.trim()}`;
}

module.exports = { groups, designCombinations, iconPrompt };
