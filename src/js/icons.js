// 全局 Quasar 图标。组件直接用 <q-icon name="edit" /> 或 <q-btn icon="edit" />。
// 新图形只在这里注册，通用操作沿用 Material 名称，业务入口使用 qc_ 名称。24 × 24，随文字颜色和字号缩放。
// Quasar SVG 语法：路径@@样式@@变换，多条路径用 && 分隔。
const stroke =
  "stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round";
const line = (d, transform = "") =>
  d + "@@fill:none;" + stroke + (transform ? "@@" + transform : "");
const solid = (d) => d + "@@fill:currentColor";
const layers = (...paths) => paths.join("&&");
const ring = "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0Z";
const bin =
  "M3.5 6h17M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6M5.5 6l.9 13a2 2 0 0 0 2 2h7.2a2 2 0 0 0 2-2l.9-13";
const trash = bin + "M10 10v7m4-7v7";
export const botFrame =
  "M12 5.5V3M9 5.5h6q6.5 0 6.5 6.5T15 18.5h-4L6.5 21v-3.2Q2.5 16.6 2.5 12q0-6.5 6.5-6.5Z";
export const botFace =
  "M10.5 3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M8 11a1.15 1.15 0 0 1 2.3 0v2A1.15 1.15 0 0 1 8 13ZM13.7 11a1.15 1.15 0 0 1 2.3 0v2a1.15 1.15 0 0 1-2.3 0Z";
const robot = layers(line(botFrame), solid(botFace));
const pinHead =
  "M8.5 3h7a1.5 1.5 0 0 1 .3 3l.6 4q3 1.5 3 4a.8.8 0 0 1-.8.8H5.4a.8.8 0 0 1-.8-.8q0-2.5 3-4l.6-4a1.5 1.5 0 0 1 .3-3Z";
const tilt = "rotate(40 12 12)";
const pin = line(pinHead + "M12 15v6.5", tilt);
export const playPath =
  "M6 6.2C6 4 7.6 3 9.5 4.1l10 5.9c1.8 1.1 1.8 2.9 0 4l-10 5.9C7.6 21 6 20 6 17.8Z";
const dots = solid(
  "M3 12a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0M10.25 12a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0M17.5 12a1.75 1.75 0 1 0 3.5 0 1.75 1.75 0 1 0-3.5 0"
);
// 产品入口用 qc_ + 用途命名。相同操作跨页面复用，不改变借用过的通用图标。
const commandFrame = "M6 4h12q4 0 4 4v8q0 4-4 4H6q-4 0-4-4V8q0-4 4-4Z";
const prompt = "M6.5 9l3 3-3 3M12.5 15h4.5";
const command = line(commandFrame + prompt);
const toggle = "M7 13h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8ZM4 4h16M4 8.5h11";
const dot = "M15 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z";
function grid(columns, rows, size, gap, radius) {
  let d = "";
  const side = size - 2 * radius;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const x = 12 + (col - (columns - 1) / 2) * (size + gap);
      const y = 12 + (row - (rows - 1) / 2) * (size + gap);
      d += `M${x - side / 2} ${
        y - size / 2
      }h${side}q${radius} 0 ${radius} ${radius}v${side}q0 ${radius} -${radius} ${radius}h-${side}q-${radius} 0 -${radius} -${radius}v-${side}q0 -${radius} ${radius} -${radius}Z`;
    }
  }
  return d;
}
const product = {
  qc_command: command,
  qc_commands: line(
    "M5 9h11q3 0 3 3v6q0 3-3 3H5q-3 0-3-3v-6q0-3 3-3ZM5 6h13q4 0 4 4v6M8 3h9M6 12.5l2.5 2.5L6 17.5M11.5 17.5H15"
  ),
  qc_standard: line(grid(2, 2, 7.5, 3.5, 2)),
  qc_dense: line(grid(3, 3, 4.5, 3, 1.25)),
  qc_panel: solid(grid(4, 3, 4, 1.5, 1.25)),
  qc_dock: layers(
    line("M6 5.5h12q4 0 4 4v5q0 4-4 4H6q-4 0-4-4v-5q0-4 4-4Z"),
    solid(grid(3, 1, 3.5, 1.75, 1))
  ),
  qc_share_center: line(
    "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20q0-5 7-5t7 5M16 4.5a3.7 3.7 0 0 1 0 7.1M18 15q4 1 4 5"
  ),
  qc_trigger: line(
    "M10 10.5q-.3-1.5 1.2-.9l9.6 4.5q1.3.7-.1 1.2l-4 1.4-1.5 4q-.5 1.4-1.2.1ZM3 3l2.5 2.5M10 2v3M2 10h3M15 5l2-2M3 17l2-2"
  ),
  qc_window: line(commandFrame + "M2 9h20M6 6.5h.2M9 6.5h.2"),
  qc_widget: line(commandFrame + "M10 4v16M10 12h12"),
  qc_keyword: line(commandFrame + "M6 9h.2M10 9h.2M14 9h.2M18 9h.2M8 14.5h8"),
  qc_regex: layers(
    line("M14 7v9M10 9.25l8 4.5M10 13.75l8-4.5"),
    solid("M5 16a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0")
  ),
  qc_text: line("M3 7V4h13v3M9.5 4v16M6 20h7M16 12h6M19 12v8"),
  qc_image: line(
    commandFrame +
      "M3 18l5-5q1-1 2 0l2 2 4-4q1-1 2 0l4 4M9.5 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z"
  ),
  qc_file: line(
    "M7 2.5h6L20 9v9.5q0 3-3 3H7q-3 0-3-3v-13q0-3 3-3ZM13 3v5q0 1 1 1h5M8 13h8M8 17h5"
  ),
  qc_ignore_hide: line(
    "M8 4h10q4 0 4 4v8M2 8v8q0 4 4 4h10M3 2l18 20M2 9h7M14 9h8"
  ),
  qc_ignore_keep: line(commandFrame + "M2 9h20M9 14.5h6"),
  qc_file_favorite: layers(
    line("M2 7q0-3 3-3h4l3 3h7q3 0 3 3v7q0 3-3 3H5q-3 0-3-3Z"),
    solid(
      "M12 9l1.5 3 3.5.5-2.5 2.4.6 3.3-3.1-1.6-3.1 1.6.6-3.3L7 12.5l3.5-.5Z"
    )
  ),
  qc_url_favorite: line(
    "M5 6q0-3 3-3h8q3 0 3 3v14q0 1.5-1.3.7L12 17l-5.7 3.7Q5 21.5 5 20ZM9 9h6M9 12h4"
  ),
  qc_alias: line(
    "M3 5q0-2 2-2h6q1.3 0 2.3 1l7.2 7.2q1.8 1.8 0 3.6l-5.7 5.7q-1.8 1.8-3.6 0L4 13.3Q3 12.3 3 11ZM9.5 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z"
  ),
  qc_tools: line(
    "M5 7h14q3 0 3 3v8q0 2.5-3 2.5H5q-3 0-3-2.5v-8q0-3 3-3ZM8 7V5q0-2 2-2h4q2 0 2 2v2M2 12.5h20M7 11v3.5M17 11v3.5"
  ),
  qc_logs: line("M3 6h2M9 6h12M3 12h2M9 12h12M3 18h2M9 18h9"),
  qc_environment: line(
    "M9 19H6q-4 0-4-4V7q0-4 4-4h11q4 0 4 4v3M6 8l3 3-3 3M13 14h9m-6-2v4m-3 3h9m-3-2v4"
  ),
  qc_duplicate: line(
    "M10 8h8q3 0 3 3v7q0 3-3 3h-8q-3 0-3-3v-7q0-3 3-3ZM4 16Q2.5 15.5 2.5 13V6q0-3 3-3H14q2 0 2.5 1.5M11 14.5h6M14 11.5v6"
  ),
  qc_import: line(
    "M4 10V6q0-3 3-3h6l6 6v9q0 3-3 3H7q-3 0-3-3M13 3v5q0 1 1 1h5M2 14h11m-3.5-3.5L13 14l-3.5 3.5"
  ),
  qc_export: line(
    "M12 3v12m-4.5-4.5L12 15l4.5-4.5M3 15v3q0 3 3 3h12q3 0 3-3v-3"
  ),
  qc_enable_all: layers(line(toggle), solid(dot)),
  qc_disable_all: layers(line(toggle), solid(dot) + "@@translate(-10 0)"),
  qc_appearance: line(
    "M12 2.5a9.5 9.5 0 0 0 0 19q3 0 2-3-1.4-3 2-3h1q4.5 0 4.5-4.5 0-8.5-9.5-8.5ZM7 10h.35M11 6.8h.35M16 8.5h.35M8 15h.35"
  ),
  qc_service: line(
    "M9 3v5M15 3v5M5 8h14M6.5 8v3a5.5 5.5 0 0 0 11 0V8M12 17v1q0 3-3 3H6"
  ),
  qc_version: line(
    "M8 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM21 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM5.5 7.5v9M18.5 10.5q0 4-5 4h-3Q7 14.5 6 17"
  ),
  qc_docs: line("M12 6q-4-3-10-1v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14"),
};

const paths = {
  ...product,
  push_pin_outline: pin,
  push_pin: layers(pin, solid(pinHead) + "@@" + tilt),
  play_arrow: solid(playPath),
  play_circle: layers(
    line(ring),
    solid(playPath) + "@@translate(5.7 5.7) scale(.525)"
  ),
  stop: solid("M7.5 4.5h9q3 0 3 3v9q0 3-3 3h-9q-3 0-3-3v-9q0-3 3-3Z"),
  stop_circle: layers(
    line(ring),
    solid("M10 8h4q2 0 2 2v4q0 2-2 2h-4q-2 0-2-2v-4q0-2 2-2Z")
  ),
  pause: line("M8 5v14M16 5v14"),
  auto_awesome: robot,
  smart_toy: robot,
  delete: line(trash),
  delete_sweep: layers(
    line("M2 9h4M3 13h3.5M4.5 17H7"),
    line(trash, "translate(5 0) scale(.86 1)")
  ),
  delete_forever: line(bin + "M10 11l4 5m0-5-4 5"),
  edit: line(
    "M14.5 5.5l4 4M4.8 15.2 16.3 3.7a2.8 2.8 0 0 1 4 4L8.8 19.2q-.5.5-1.2.6l-4.3.9.9-4.3q.1-.7.6-1.2Z"
  ),
  save: line(
    "M6 3h8.7q1.3 0 2.2.9l3.2 3.2Q21 8 21 9.3V18q0 3-3 3H6q-3 0-3-3V6q0-3 3-3ZM8 3v4q0 1 1 1h5M7.5 21v-6q0-2 2-2h5q2 0 2 2v6"
  ),
  file_copy: line(
    "M11 7h7q3 0 3 3v8q0 3-3 3h-7q-3 0-3-3v-8q0-3 3-3ZM5 17q-2-.4-2-3V6q0-3 3-3h7q2 0 2.6 1.4"
  ),
  content_paste: line(
    "M8 4.5H6.5Q4 4.5 4 7v11q0 3 3 3h10q3 0 3-3V7q0-2.5-2.5-2.5H16M10 2.5h4a2 2 0 0 1 0 4h-4a2 2 0 0 1 0-4Z"
  ),
  content_paste_go: line(
    "M8 4.5H6.5Q4 4.5 4 7v11q0 3 3 3h5M19 9V7q0-2.5-3-2.5M10 2.5h4a2 2 0 0 1 0 4h-4a2 2 0 0 1 0-4ZM11 15h10m-4-4 4 4-4 4"
  ),
  share: line(
    "M9 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM21 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM21 19a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM8.6 10.5l6.8-4m-6.8 7 6.8 4"
  ),
  timer: line(
    "M20.5 13a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0ZM10 2h4M12 13l3-4M18 7l2-2"
  ),
  home: line(
    "M3 11q0-1.5 1.4-2.6l5.8-4.7q1.8-1.5 3.6 0l5.8 4.7Q21 9.5 21 11v7q0 3-3 3h-3v-6q0-1-1-1h-4q-1 0-1 1v6H6q-3 0-3-3Z"
  ),
  dashboard: line(
    "M5 3h3q2 0 2 2v5q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM16 3h3q2 0 2 2v1q0 2-2 2h-3q-2 0-2-2V5q0-2 2-2ZM5 16h3q2 0 2 2v1q0 2-2 2H5q-2 0-2-2v-1q0-2 2-2ZM16 12h3q2 0 2 2v5q0 2-2 2h-3q-2 0-2-2v-5q0-2 2-2Z"
  ),
  account_tree: line(
    "M4 4h5q1.5 0 1.5 1.5v3Q10.5 10 9 10H4q-1.5 0-1.5-1.5v-3Q2.5 4 4 4ZM16 4h4q1.5 0 1.5 1.5v3Q21.5 10 20 10h-4q-1.5 0-1.5-1.5v-3Q14.5 4 16 4ZM16 14h4q1.5 0 1.5 1.5v3Q21.5 20 20 20h-4q-1.5 0-1.5-1.5v-3Q14.5 14 16 14ZM10.5 7h4M7 10v4q0 3 3 3h4.5"
  ),
  view_sidebar: line("M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3ZM9 4v16"),
  note_add: line(
    "M7 3h6q1.5 0 2.5 1L19 7.5Q20 8.5 20 10v8q0 3-3 3H7q-3 0-3-3V6q0-3 3-3ZM13 3v4q0 2 2 2h4M9 14h6M12 11v6"
  ),
  radio_button_checked: layers(
    line(ring),
    solid("M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0Z")
  ),
  radio_button_unchecked: line(ring),
  check_circle: line(ring + "M7.5 12l3 3 6-6"),
  check_box: layers(
    solid(
      "M6 2.5h12q3.5 0 3.5 3.5v12q0 3.5-3.5 3.5H6q-3.5 0-3.5-3.5V6q0-3.5 3.5-3.5Z"
    ),
    "M7 12l3.5 3.5L17 9@@fill:none;stroke:white;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"
  ),
  check_box_outline_blank: line(
    "M6.5 3.5h11q3 0 3 3v11q0 3-3 3h-11q-3 0-3-3v-11q0-3 3-3Z"
  ),
  groups: line(
    "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 20q0-5 7-5t7 5M5 6q-3 3 0 5M19 6q3 3 0 5M2 18q0-2 2-3M22 18q0-2-2-3"
  ),
  search: line("M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5"),
  add: line("M4 12h16M12 4v16"),
  remove: line("M4 12h16"),
  close: line("M5.5 5.5l13 13m0-13-13 13"),
  check: line("M4 12.5l5.5 5.3L20 6.5"),
  menu: line("M4 5.5h16M4 12h16M4 18.5h16"),
  more_horiz: dots,
  more_vert: dots + "@@rotate(90 12 12)",
  chevron_right: line("M9 5.5l6.5 6.5L9 18.5"),
  chevron_left: line("M15 5.5 8.5 12l6.5 6.5"),
  expand_more: line("M5.5 9l6.5 6.5L18.5 9"),
  expand_less: line("M5.5 15l6.5-6.5 6.5 6.5"),
  arrow_back: line("M20.5 12h-17M11 4.5 3.5 12l7.5 7.5"),
  arrow_forward: line("M3.5 12h17M13 4.5l7.5 7.5-7.5 7.5"),
  arrow_upward: line("M12 20.5v-17M4.5 11 12 3.5l7.5 7.5"),
  north_east: line("M5.5 18.5l13-13M7.5 5.5h11v11"),
  open_in_new: line(
    "M11 4H7Q3 4 3 8v9q0 4 4 4h9q4 0 4-4v-4M14 3h7v7M10 14 21 3"
  ),
  undo: line("M3 10h11q6.5 0 6.5 6.5V18M8 5l-5 5 5 5"),
  redo: line("M21 10H10q-6.5 0-6.5 6.5V18M16 5l5 5-5 5"),
  refresh: line("M20 10a8.5 8.5 0 1 0-.6 6M20 4.5V10h-5.5"),
  history: line("M3.5 10a8.8 8.8 0 1 1 .7 6M3 5v5h5M12 7.5V12l3 2"),
  code: line("M7 6.5 2 12l5 5.5M17 6.5l5 5.5-5 5.5M14 4l-4 16"),
  tune: line(
    "M3 5h3m5 0h10M3 12h10m5 0h3M3 19h4m5 0h9M11 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM12 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z"
  ),
  settings: line(
    "M10 3q.3-1 2-1t2 1l.5 1.7 2 .9 1.6-.8q1-.5 2 1t.4 2.3l-1.3 1.5v2.8l1.3 1.5q.7.8-.4 2.4t-2 1l-1.6-.7-2 1-.5 1.7q-.3 1-2 1t-2-1l-.5-1.7-2-1-1.6.7q-1 .6-2-1t-.4-2.4l1.3-1.5V9.6L3.5 8.1q-.7-.8.4-2.3t2-1l1.6.8 2-.9ZM15.2 11a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 1 1 6.4 0Z",
    "translate(0 1)"
  ),
  help_outline: line(ring + "M9 9a3 3 0 1 1 4.5 2.6q-1.5.8-1.5 2.3M12 17h.01"),
  info_outline: line(ring + "M12 11v6M12 7h.01"),
  send: line(
    "M3 5q-.6-2.4 1.6-1.5l16 7.3q2.4 1.2 0 2.4l-16 7.3Q2.4 21.4 3 19l2.2-7ZM5.2 12h8"
  ),
};

const aliases = {
  qc_flow: "account_tree",
  qc_ai: "auto_awesome",
  delete_outline: "delete",
  check_circle_outline: "check_circle",
  play_circle_outline: "play_circle",
  play_circle_filled: "play_circle",
  content_copy: "file_copy",
  keyboard_arrow_down: "expand_more",
  keyboard_arrow_up: "expand_less",
  keyboard_arrow_left: "chevron_left",
  keyboard_arrow_right: "chevron_right",
  navigate_next: "chevron_right",
  navigate_before: "chevron_left",
};
const icons = new Map(Object.entries(paths));
for (const [name, target] of Object.entries(aliases))
  icons.set(name, icons.get(target));

// 未覆盖的字体、图片和自定义 SVG 交回 Quasar 原有解析逻辑。
export function iconMapFn(name) {
  const icon = icons.get(name);
  if (icon) return { icon };
}
