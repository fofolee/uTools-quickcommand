// Only the preload touches the filesystem. Conversation IDs are opaque and never paths.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const groups = ["drafts", "artifacts", "checkpoints", "traces"];
const day = 86400000;
const policies = {
  artifacts: { age: 7 * day, bytes: 128 * 1024 * 1024 },
  traces: { age: 30 * day, bytes: 32 * 1024 * 1024 },
};
function createAgentFiles(root, now = Date.now) {
  const hash = (id) => {
    if (typeof id !== "string" || !id) throw Error("无效的对话 ID");
    return crypto.createHash("sha256").update(id).digest("hex");
  };
  function stat(p) {
    try {
      return fs.lstatSync(p);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  function folder(group, create = false) {
    if (!groups.includes(group)) throw Error("无效的缓存分类");
    const dir = path.join(root, group);
    for (const p of [root, dir]) {
      const info = stat(p);
      if (info && !info.isDirectory()) throw Error("本地缓存路径异常");
      if (!info && create) fs.mkdirSync(p, { recursive: true, mode: 0o700 });
      if (!info && !create) return;
    }
    return dir;
  }
  function file(group, id, slot, create) {
    const name = hash(id);
    if (typeof slot !== "string" || !/^[-a-z0-9_]{1,100}$/.test(slot))
      throw Error("无效的缓存编号");
    const dir = folder(group, create);
    if (dir) return path.join(dir, name + "." + slot + ".json");
  }
  function entries(group, id) {
    const owner = id === undefined ? null : hash(id);
    const dir = folder(group);
    const rows = [];
    if (!dir) return rows;
    for (const name of fs.readdirSync(dir)) {
      const match = /^([a-f0-9]{64})\.([-a-z0-9_]{1,100})\.json$/.exec(name);
      if (!match || (owner && owner !== match[1])) continue;
      const target = path.join(dir, name);
      const info = stat(target);
      if (info?.isFile())
        rows.push({
          target,
          slot: match[2],
          size: info.size,
          time: info.mtimeMs,
        });
    }
    return rows;
  }
  function read(group, id, slot) {
    const f = file(group, id, slot);
    if (!f || !stat(f)?.isFile()) return null;
    return JSON.parse(fs.readFileSync(f, "utf8"));
  }
  function write(group, id, slot, value) {
    const dest = file(group, id, slot, true);
    const tmp = dest + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
    try {
      fs.writeFileSync(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
      fs.renameSync(tmp, dest);
      if (group === "artifacts") pruneGroup(group);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  function remove(group, id, slot) {
    const f = file(group, id, slot);
    if (f && stat(f)?.isFile()) fs.unlinkSync(f);
  }
  function drop(id) {
    hash(id);
    for (const group of groups)
      for (const row of entries(group, id))
        fs.rmSync(row.target, { force: true });
  }
  function copy(from, to) {
    hash(from);
    hash(to);
    for (const group of groups)
      for (const { slot } of entries(group, from))
        write(group, to, slot, read(group, from, slot));
  }
  function list(group, id) {
    hash(id);
    return entries(group, id)
      .map(({ slot, size, time }) => ({ slot, size, time }))
      .sort((a, b) => b.time - a.time);
  }
  function usage() {
    return Object.fromEntries(
      groups.map((g) => {
        const rows = entries(g);
        return [
          g,
          { count: rows.length, bytes: rows.reduce((n, r) => n + r.size, 0) },
        ];
      })
    );
  }
  function clear(selected) {
    if (!Array.isArray(selected) || selected.some((g) => !groups.includes(g)))
      throw Error("无效的缓存分类");
    for (const group of selected)
      for (const row of entries(group)) fs.rmSync(row.target, { force: true });
  }
  // Drafts and the last interruption checkpoint are never evicted automatically.
  function pruneGroup(group) {
    const { age, bytes } = policies[group];
    let sum = 0;
    for (const r of entries(group).sort((a, b) => b.time - a.time)) {
      if (now() - r.time > age || sum + r.size > bytes)
        fs.rmSync(r.target, { force: true });
      else sum += r.size;
    }
  }
  function prune() {
    for (const group of Object.keys(policies)) pruneGroup(group);
  }
  return { read, write, remove, list, drop, copy, usage, clear, prune };
}
module.exports = { createAgentFiles };
