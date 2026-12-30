// Only the plugin host owns this file. Never use the synced plugin database.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function createVault(host) {
  function filename() {
    if (
      !host?.getPluginLocalDataPath ||
      !host.localEncrypt ||
      !host.localDecrypt
    )
      throw Error("本机密码需要支持本地加解密的 uTools，请升级后重试");
    const dir = host.getPluginLocalDataPath();
    if (!dir || !path.isAbsolute(dir)) throw Error("插件本机目录不可用");
    return path.join(dir, "flow-passwords.json");
  }
  function load(file) {
    if (!fs.existsSync(file)) return new Map();
    try {
      return new Map(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch {
      throw Error("本机密码文件无法读取，未覆盖原文件");
    }
  }
  function decode(data) {
    return Buffer.from(host.localDecrypt(Buffer.from(data, "base64"))).toString(
      "utf8"
    );
  }
  function save(changes) {
    if (!changes.length) return;
    const file = filename();
    const rows = load(file);
    for (const [key, text] of changes) {
      if (!key || typeof key !== "string") throw Error("密码变量标识无效");
      if (text === null) {
        rows.delete(key);
        continue;
      }
      if (typeof text !== "string" || !text) throw Error("请填写密码");
      try {
        const encrypted = Buffer.from(host.localEncrypt(text)).toString(
          "base64"
        );
        if (!encrypted || decode(encrypted) !== text) throw Error();
        rows.set(key, encrypted);
      } catch {
        throw Error("本机密码加密失败，未保存");
      }
    }
    const temp = file + "." + crypto.randomUUID();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(temp, JSON.stringify([...rows]), {
        mode: 0o600,
        flag: "wx",
      });
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  // Only scan on canvas entry. Never decrypt passwords during collection.
  function prune(current) {
    try {
      const keys = new Set(load(filename()).keys());
      if (!keys.size) return;
      const docs = host.db.allDocs("qc_");
      if (!Array.isArray(docs) || docs.some((doc) => !doc?.data)) return;
      const history = host.db.get("cfg_composerHistory");
      if (history && !history.data) return;
      const commands = [current, history?.data, ...docs.map((doc) => doc.data)];
      for (const command of commands)
        for (const flow of command?.flows || [])
          for (const p of flow.locals || []) if (p.password) keys.delete(p.id);
      save([...keys].map((key) => [key, null]));
    } catch (error) {
      console.warn("本次跳过本机密码清理", error.message);
    }
  }
  function has(key) {
    try {
      return load(filename()).has(key);
    } catch {
      return false;
    }
  }
  // Expose only the declared symbols of this run to the compartment.
  function context(flows, temporary) {
    const slots = new Map();
    for (const flow of flows || [])
      for (const p of flow.locals || [])
        if (p.password === true)
          slots.set(flow.name + "." + p.symbol, { id: p.id, label: p.label });
    if (!slots.size) return {};
    let rows;
    const secrets = new Set();
    function read(key) {
      const slot = slots.get(key);
      if (!slot) throw Error("密码变量未声明");
      // A recording preview has no saved slots and must not create any.
      if (temporary) {
        const value = temporary.get(slot.id);
        if (!value) throw Error("请先补充本机密码");
        secrets.add(value);
        return value;
      }
      rows ??= load(filename());
      const data = rows.get(slot.id);
      if (data) {
        try {
          const value = decode(data);
          if (value) {
            secrets.add(value);
            return value;
          }
        } catch {
          /* Show a configuration error without disclosing host data. */
        }
      }
      throw Error("请在流程管理中为「" + slot.label + "」设置本机密码");
    }
    function mask(value) {
      if (!secrets.size) return value;
      if (
        value instanceof Error ||
        Object.prototype.toString.call(value) === "[object Error]"
      ) {
        const message = mask(value.message);
        if (message !== value.message || mask(value.stack) !== value.stack)
          return new Error(message);
      }
      if (typeof value === "string") {
        for (const secret of secrets)
          value = value.split(secret).join("〈已隐藏〉");
      } else if (value && typeof value === "object") {
        try {
          const text = JSON.stringify(value);
          for (const secret of secrets)
            if (text.includes(JSON.stringify(secret).slice(1, -1)))
              return "〈已隐藏〉";
        } catch {
          return "〈已隐藏〉";
        }
      }
      return value;
    }
    // Only declared slots travel to the execution window. The native vault
    // stays private and preview values are never persisted.
    bindings.set(read, {
      flows: flows.map(({ name, locals }) => ({
        name,
        locals: (locals || [])
          .filter((p) => p.password)
          .map(({ id, symbol, label }) => ({
            id,
            symbol,
            label,
            password: true,
          })),
      })),
      temporary:
        temporary &&
        new Map([...slots.values()].map(({ id }) => [id, temporary.get(id)])),
    });
    return { __qcPassword: read, __qcMask: mask };
  }
  return { save, has, context, prune };
}
const bindings = new WeakMap();
module.exports = { createVault, workerBindings: (read) => bindings.get(read) };
