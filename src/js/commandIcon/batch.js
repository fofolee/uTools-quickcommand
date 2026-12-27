// 并发的是不同候选，同一张图的构思、绘制和复核仍按顺序执行。
async function generateCandidates(
  designs,
  generate,
  { active, onReady, progress }
) {
  const count = designs.length;
  const icons = [];
  let cursor = 0,
    finished = 0,
    error;
  const report = () => progress(`已处理 ${finished}/${count} 张`);
  async function worker() {
    while (active() && cursor < count) {
      const index = cursor++;
      try {
        const { icon } = await generate(designs[index]);
        if (!active()) return;
        icons.push({ icon, ...designs[index] });
        onReady(icons.slice());
      } catch (e) {
        error = e;
      }
      finished++;
      if (count > 1 && active()) report();
    }
  }
  if (count > 1) report();
  await Promise.all(Array.from({ length: Math.min(2, count) }, worker));
  if (!active()) return;
  if (!icons.length) throw error;
  return {
    icons,
    note: error
      ? "已生成 " + icons.length + " 张，其余失败：" + error.message
      : "",
  };
}

module.exports = { generateCandidates };
