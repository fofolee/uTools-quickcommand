const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { getQuickcommandDataDir } = require("./paths");

function hashId(id) {
  return createHash("sha256").update(String(id), "utf8").digest("hex");
}

function createLocalDocStore(subDir, host) {
  const dir = () => getQuickcommandDataDir(subDir, host);
  const fileOf = (id) => path.join(dir(), `${hashId(id)}.json`);

  function readEnvelope(file) {
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  }

  function get(id) {
    try {
      const envelope = readEnvelope(fileOf(id));
      return envelope?.data && typeof envelope.data === "object"
        ? envelope.data
        : {};
    } catch {
      return {};
    }
  }

  function put(data, id) {
    try {
      const file = fileOf(id);
      const tmp = `${file}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmp, JSON.stringify({ _id: String(id), data }), "utf8");
      fs.renameSync(tmp, file);
      return { ok: true, id: String(id) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function del(id) {
    try {
      const file = fileOf(id);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return { ok: true, id: String(id) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function all(prefix = "") {
    try {
      const folder = dir();
      const results = [];
      for (const name of fs.readdirSync(folder)) {
        if (!name.endsWith(".json")) continue;
        try {
          const envelope = readEnvelope(path.join(folder, name));
          if (!envelope || typeof envelope._id !== "string") continue;
          if (prefix && !envelope._id.startsWith(prefix)) continue;
          results.push({
            _id: envelope._id,
            data:
              envelope.data && typeof envelope.data === "object"
                ? envelope.data
                : {},
          });
        } catch {}
      }
      return results;
    } catch {
      return [];
    }
  }

  return { get, put, del, all };
}

module.exports = { createLocalDocStore };
