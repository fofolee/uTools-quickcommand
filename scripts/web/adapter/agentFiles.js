// Web 开发页始终使用自己的缓存。即使接通代理也不触碰桌面端文件。
export function browserAgentFiles() {
  const prefix = "qc:web-agent:";
  const key = (group, id, slot) => prefix + JSON.stringify([group, id, slot]);
  function rows() {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .map((k) => {
        const [group, id, slot] = JSON.parse(k.slice(prefix.length));
        const raw = localStorage.getItem(k);
        return {
          k,
          group,
          id,
          slot,
          time: JSON.parse(raw).time,
          size: new Blob([raw]).size,
        };
      });
  }
  function read(g, id, s) {
    return JSON.parse(localStorage.getItem(key(g, id, s)))?.value ?? null;
  }
  function write(g, id, s, value) {
    localStorage.setItem(
      key(g, id, s),
      JSON.stringify({ time: Date.now(), value })
    );
  }
  function remove(g, id, s) {
    localStorage.removeItem(key(g, id, s));
  }
  const list = (group, id) =>
    rows()
      .filter((r) => r.group === group && r.id === id)
      .sort((a, b) => b.time - a.time);
  const erase = (filter) =>
    rows()
      .filter(filter)
      .forEach((r) => localStorage.removeItem(r.k));
  function usage() {
    const all = rows();
    return Object.fromEntries(
      ["drafts", "checkpoints", "artifacts", "traces"].map((g) => {
        const items = all.filter((r) => r.group === g);
        return [
          g,
          { count: items.length, bytes: items.reduce((s, r) => s + r.size, 0) },
        ];
      })
    );
  }
  return {
    read,
    write,
    remove,
    list,
    usage,
    drop: (id) => erase((r) => r.id === id),
    clear: (groups) => erase((r) => groups.includes(r.group)),
    copy(from, to) {
      for (const r of rows())
        if (r.id === from)
          write(r.group, to, r.slot, read(r.group, from, r.slot));
    },
    prune: () =>
      erase(
        (r) =>
          Date.now() - r.time > { artifacts: 7, traces: 30 }[r.group] * 86400000
      ),
  };
}
