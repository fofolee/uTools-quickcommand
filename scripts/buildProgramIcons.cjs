// node scripts/buildProgramIcons.cjs
// 语言图标统一在 64 × 64 网格绘制，生成 PNG 以兼容已保存的命令和 uTools。
const { chromium } = require("playwright-core");
const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const programs = require("../plugin/lib/run/programs");

const fill = (d, color = "white") => `<path d="${d}" fill="${color}"/>`;
const line = (d, width = 4, color = "white") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const dot = (x, y, r, color = "white") =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const gradient = (id, colors, x = 0, y = 1) =>
  `<linearGradient id="${id}" x2="${x}" y2="${y}">${colors
    .map(
      (c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`
    )
    .join("")}</linearGradient>`;
const tile =
  "M32 0C46 0 53 0 58.5 5.5S64 18 64 32 64 53 58.5 58.5 46 64 32 64 11 64 5.5 58.5 0 46 0 32 0 11 5.5 5.5 18 0 32 0Z";

function badge(top, bottom, mark, defs = "") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 64 64">
    <defs>${gradient(
      "base",
      [top, bottom],
      0.25
    )}${defs}<clipPath id="tile">${fill(tile)}</clipPath></defs>
    <g clip-path="url(#tile)">${fill(tile, "url(#base)")}${mark}${line(
    tile,
    1.25,
    "#11285818"
  )}</g>
  </svg>`;
}

// 主标的浅色变体。保留相同的环、闪电、两条延伸到边缘的弧线。
const brand = badge(
  "#ffffff",
  "#e6f0ff",
  fill(
    "M-2 48Q15 55 33 49C46 45 54 51 56 65H54C50 54 43 55 35 59Q15 68-2 58Z",
    "url(#wave)"
  ) +
    fill(
      "M0 48Q18 55 33 49C46 45 54 51 56 65C52 52 45 50 34 55Q13 61 0 55Z",
      "url(#fold)"
    ) +
    line(
      "M50.5 31A17.5 17.5 0 1 1 15.5 31A17.5 17.5 0 1 1 50.5 31",
      6,
      "url(#halo)"
    ) +
    fill(
      "M-2 40C4 46 13 46 18 41L28 31H25L51 8C54 5 59 9 56 13L36 31.5H40L19 49C15 53 4 52-2 49Z",
      "url(#flash)"
    ) +
    fill(
      "M15 51L35 31.5H40L19 49Q17 51 15 51M25 31L51 8L30 31Z",
      "url(#edge)"
    ) +
    fill("M17 43L28 31H33Z", "#36cfff"),
  gradient("edge", ["#1fc4fa", "#0751d7", "#0538a7"], 0) +
    gradient("wave", ["#0cb0ff", "#1635ce"], 1, 0.3) +
    gradient("fold", ["#1c49d7", "#169bff"], 1, 0.25) +
    gradient("halo", ["#27d5ed", "#1076ec", "#172fbb"], 0.25) +
    gradient("flash", ["#4ee7ff", "#00a8ff", "#2acbfa"], -0.1)
);

const snake =
  fill(
    "M18 25v-5q0-9 14-9t14 9v5q0 6-6 6H26q-9 0-9 9v1q-7 0-7-10t7-10h15v-2H18Z"
  ) + dot(25, 16, 1.9, "#236ab1");
const ruby = "M10 27l10-12h24l10 12-22 23Z";
const marks = {
  quickcommand: brand,
  python: badge(
    "#438fce",
    "#20529c",
    snake +
      `<g transform="rotate(180 32 32)">${snake.replace(
        'fill="white"',
        'fill="#ffda54"'
      )}</g>`
  ),
  c: badge("#579fe9", "#2353b2", line("M45 21a16.5 16.5 0 1 0 0 22", 8)),
  csharp: badge(
    "#a474e4",
    "#5932ae",
    line("M30 21a13.7 13.7 0 1 0 0 22", 6) +
      line("M42 22l-3 20M51 22l-3 20M36 28h19M35 36h19", 3.6)
  ),
  javascript: badge(
    "#ffe265",
    "#f6b721",
    line(
      "M26 18v20c0 11-12 12-14 4M51 22c-2-7-16-6-16 2 0 9 16 6 16 15 0 9-14 10-18 3",
      5.6,
      "#272532"
    )
  ),
  html: badge(
    "#ff9355",
    "#e24419",
    fill("M12 11h40l-4 37-16 5-16-5Z") +
      fill(
        "M20 18h25l-.5 5H26l.5 5h17.4l-1.5 15L32 46l-10.5-3-.7-8h5.5l.4 4 5.3 1.5 5.4-1.5.6-6H21.5Z",
        "#f06024"
      )
  ),
  shell: badge("#20b598", "#08675f", line("M15 20l13 12-13 12M32 44h16", 5.2)),
  cmd: badge(
    "#50617b",
    "#202d45",
    line("M21 24C8 17 7 46 21 39M34 20l7 23M46 25l8 7-8 7", 4) +
      dot(27, 27, 2.2) +
      dot(27, 37, 2.2)
  ),
  powershell: badge(
    "#529bfb",
    "#214bbd",
    fill("M17 15h37l-7 34H10Z") + line("M26 23l9 9-13 9M35 41h6", 4, "#2662d0")
  ),
  ruby: badge(
    "#ff706e",
    "#c21940",
    fill(ruby, "#ffffff24") +
      line(ruby + "M10 27h44M20 15l12 35 12-35M24 27l8-12 8 12", 3.1)
  ),
  lua: badge(
    "#5366d7",
    "#242679",
    dot(29, 35, 17) + dot(36, 28, 4.7, "#3544ab") + dot(49, 14, 5.2)
  ),
  php: badge(
    "#949ad7",
    "#5257a0",
    line(
      "M9 44l4-19h6q5 0 4 6t-7 6h-5M27 37l4-19m-2 7h6q5 0 4 5l-1.5 7M42 44l4-19h6q5 0 4 6t-7 6h-5",
      3.8
    )
  ),
  go: badge(
    "#31cde0",
    "#0087af",
    line("M9 25h8M6 31h8M9 37h6", 2.6) +
      line(
        "M35 25a10 10 0 1 0-1 15l1-7h-6M55 32c2-12-12-13-14-1s12 14 14 1Z",
        4.3
      )
  ),
  applescript: badge(
    "#7b9ec0",
    "#405e81",
    fill(
      "M47 31q-9 7 0 13c-4 10-7 8-11 7s-6 2-9 0c-7-5-11-21-1-22 5-1 6 2 10 0 4-2 7-1 10 2ZM32 26q0-9 9-10-1 9-9 10Z"
    ) + line("M14 23q0-12 11-12h18q9 0 9 10h-6M14 23v20q0 8-6 8h11", 3)
  ),
  perl: badge(
    "#737fb1",
    "#37416e",
    fill(
      "M10 22q0-4 7-4c7 0 3 13 8 13 4 0 4-10 9-10 4 0 4 4 6 4 2 0 3-4 6-3q7 2 7 12l3 6-4-2-2 11h-4l-1-11-11 1-4 10h-4l1-12q-8 0-10-12h-5q-4 0-4-3Z"
    ) + dot(16, 21, 1, "#515785")
  ),
  custom: badge(
    "#8279ce",
    "#484193",
    line(
      "M22 14q-7 0-7 7v4q0 6-6 7 6 1 6 7v4q0 7 7 7M42 14q7 0 7 7v4q0 6 6 7-6 1-6 7v4q0 7-7 7",
      4.5
    ) +
      dot(24, 32, 2.4) +
      dot(32, 32, 2.4) +
      dot(40, 32, 2.4)
  ),
};

// 默认命令仍然内嵌 PNG，这样复制、分享命令时不会丢失图标。
const defaults = {
  default_VSSnippet: badge(
    "#39a8fa",
    "#3156c6",
    line(
      "M24 13q-7 0-7 8v4q0 6-7 7 7 1 7 7v4q0 8 7 8M40 13q7 0 7 8v4q0 6 7 7-7 1-7 7v4q0 8-7 8",
      4.6
    ) + line("M27 26h11M27 33h8M27 40h5", 3.2, "#b3f5ff")
  ),
  default_findGui: badge(
    "#ffbf48",
    "#ee7421",
    fill("M7 21q0-6 6-6h12l6 6h19q6 0 6 6v16q0 6-6 6H13q-6 0-6-6Z", "#ffdf91") +
      fill("M7 25h49v18q0 6-6 6H13q-6 0-6-6Z") +
      line("M41 35a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM39 41l8 8", 4.8, "#ae4b19")
  ),
  default_shellRunner: badge(
    "#344f69",
    "#18223c",
    line("M14 19l13 13-13 13", 5.5) + line("M33 45h15", 5.5, "#5cf3b0")
  ),
  default_textManipulation: badge(
    "#30c9bd",
    "#087b94",
    line("M12 22v-6h30v6M27 16v32M19 48h16", 5) +
      line("M40 32h13M46.5 32v16", 4.5, "#bcfff3")
  ),
  default_textReplacer: badge(
    "#b088fc",
    "#6542c5",
    line("M11 24h40L40 13", 5.5) + line("M53 40H13l11 11", 5.5, "#e4d4ff")
  ),
  default_urlToQrCode: badge(
    "#46566f",
    "#1b263e",
    line("M14 14h13v13H14ZM37 14h13v13H37ZM14 37h13v13H14Z", 5) +
      fill(
        "M35 35h7v7h-7ZM46 35h7v14h-7ZM35 46h7v7h-7ZM42 49h11v4H42Z",
        "#63e9ed"
      )
  ),
  default_windowsTerminal: badge(
    "#2679df",
    "#18369a",
    fill("M9 15h46v34H9Z", "#101b38") +
      fill("M9 19q0-5 5-5h36q5 0 5 5v5H9Z", "#9edaff") +
      fill("M15 18h14q3 0 3 3v4H12v-4q0-3 3-3Z", "#101b38") +
      line("M19 30l7 6-7 6M33 42h10", 3.8)
  ),
};

async function build() {
  for (const key of Object.keys(programs))
    if (!marks[key]) throw Error("缺少语言图标 " + key);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    for (const [name, svg] of Object.entries({ ...marks, ...defaults })) {
      const embedded = Object.hasOwn(defaults, name);
      const png = await page.evaluate(
        async ({ source, size }) => {
          const img = new Image();
          img.src =
            "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = size;
          canvas.getContext("2d").drawImage(img, 0, 0, size, size);
          return canvas.toDataURL().split(",")[1];
        },
        { source: svg, size: embedded ? 96 : 192 }
      );
      if (embedded) {
        const file = path.join(__dirname, "../src/json", name + ".json");
        const source = await readFile(file, "utf8");
        const { features } = JSON.parse(source);
        if (
          features.code !== name ||
          !features.icon.startsWith("data:image/png;base64,")
        )
          throw Error("默认命令图标格式不符 " + name);
        await writeFile(
          file,
          source.replace(features.icon, "data:image/png;base64," + png)
        );
        continue;
      }
      await writeFile(
        path.join(__dirname, "../plugin/logo", name + ".png"),
        Buffer.from(png, "base64")
      );
    }
  } finally {
    await browser.close();
  }
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
