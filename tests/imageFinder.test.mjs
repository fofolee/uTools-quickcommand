import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { matchImage } from "../plugin/lib/quickcomposer/simulate/imageMatch.js";
import { targetAction } from "../plugin/lib/quickcomposer/simulate/targetAction.js";

const bitmap = (width, values) => ({
  width,
  height: values.length / width,
  data: Buffer.from(values.flatMap((v) => [v, 0, 0, 255])),
});
const screen = bitmap(6, [9, 19, 0, 0, 10, 20, 30, 40, 0, 0, 30, 40]);
const target = bitmap(2, [10, 20, 30, 40]);
const area = { x: 0, y: 0, width: 6, height: 2 };
const exact = { x: 4, y: 0, width: 2, height: 2, confidence: 1 };
assert.deepEqual(await matchImage(screen, target, area, 1), exact);
assert.deepEqual(await matchImage(screen, target, area, 0.95), exact);
const partial = { ...area, width: 4 };
assert.equal(await matchImage(screen, target, partial, 1), null);
assert.deepEqual(await matchImage(screen, target, partial, 0.99), {
  ...exact,
  x: 0,
  confidence: 254 / 255,
});
assert.equal(
  await matchImage(screen, target, { ...area, width: 1 }, 0.9),
  null
);
assert.equal(
  (
    await matchImage(
      bitmap(4, [1, 1, 1, 1]),
      bitmap(1, [1]),
      { ...area, width: 4, height: 1 },
      1
    )
  ).x,
  0
);

// 用朴素的逐通道计算校验优化后的候选筛选及最佳匹配顺序。
let seed = 45;
function bytes(length) {
  return Buffer.from(
    Array.from({ length }, () => {
      seed = (seed * 16807) % 2147483647;
      return seed % 50;
    })
  );
}
for (let i = 0; i < 50; i++) {
  const main = { data: bytes(8 * 7 * 4), width: 8, height: 7 };
  const sub = { data: bytes(3 * 2 * 4), width: 3, height: 2 };
  let best = null;
  for (let y = 1; y <= 5; y++)
    for (let x = 1; x <= 5; x++) {
      let delta = 0;
      for (let j = 0; j < 24; j++)
        delta = Math.max(
          delta,
          Math.abs(
            main.data[((y + Math.floor(j / 12)) * 8 + x) * 4 + (j % 12)] -
              sub.data[j]
          )
        );
      const confidence = 1 - delta / 255;
      if (confidence >= 0.86 && confidence > (best?.confidence ?? 0))
        best = { x, y, width: 3, height: 2, confidence };
    }
  assert.deepEqual(
    await matchImage(main, sub, { x: 1, y: 1, width: 7, height: 6 }, 0.86),
    best
  );
}

const actions = [];
let signal;
const wrap = ({ width, height, data }) => ({
  isEmpty: () => false,
  getBitmap: () => data,
  getSize: () => ({ width, height }),
  resize: (size) => {
    assert.equal(size.width, 2);
    assert.equal(size.height, 2);
    return wrap(target);
  },
});
const deps = {
  "./targetAction": { targetAction },
  "./imageMatch": { matchImage },
  "../../run/asyncActivity": { current: () => ({ signal }) },
  "./screenCapture": { captureScreen: async () => "data:image/screen" },
  electron: {
    nativeImage: {
      createFromDataURL: (url) =>
        wrap(
          url.endsWith("screen")
            ? screen
            : url.endsWith("small")
            ? bitmap(1, [10])
            : target
        ),
    },
  },
};
const bounds = { x: 0, y: 0, width: 3, height: 1 };
const module = {};
vm.runInNewContext(
  await readFile(
    new URL(
      "../plugin/lib/quickcomposer/simulate/imageFinder.js",
      import.meta.url
    ),
    "utf8"
  ),
  {
    module,
    require: (key) => deps[key],
    window: {
      utools: {
        getPrimaryDisplay: () => ({
          bounds,
        }),
        simulateMouseClick: (x, y) => actions.push([x, y]),
      },
    },
  }
);
const { findImage } = module.exports;
const url = "data:image/template";
assert.equal((await findImage(url)).x, 2);
const region = { x: 0, y: 0, width: 1, height: 1 };
assert.equal(await findImage(url, { region, mouseAction: "click" }), null);
assert.equal(
  (await findImage(url, { region, threshold: 0.98, mouseAction: "click" })).x,
  0
);
assert.equal(
  (await findImage("data:image/small", { scale: 2, mouseAction: "click" })).x,
  2
);
await assert.rejects(findImage(url, { threshold: -1 }), /匹配度/);
await assert.rejects(findImage(url, { region: { ...region, x: 4 } }), /主屏幕/);
Object.assign(bounds, { width: 6, height: 2 });
const result = await findImage(url, { mouseAction: "click" });
assert.deepEqual(
  [result.x, result.y, result.centerX, result.centerY],
  [4, 0, 5, 1]
);
assert.deepEqual(actions.at(-1), [result.centerX, result.centerY]);
signal = AbortSignal.abort();
await assert.rejects(findImage(url, { mouseAction: "click" }), {
  name: "AbortError",
});
assert.deepEqual(actions, [
  [0, 0],
  [2, 0],
  [5, 1],
]);
console.log("屏幕找图精确与容差匹配、指定区域、缩放、坐标和中止通过");
