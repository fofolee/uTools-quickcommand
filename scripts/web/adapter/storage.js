// Read settings on demand. Never persist host values (including API keys)
// or send incidental UI writes back to the plugin.
function linkedSettings(host) {
  const edits = new Map();
  return {
    getItem(key) {
      return edits.has(key) ? JSON.parse(edits.get(key)) : host.getItem(key);
    },
    setItem(key, value) {
      edits.set(key, JSON.stringify(value) ?? "null");
      return true;
    },
    removeItem(key) {
      edits.set(key, "null");
    },
  };
}

// Command snapshots stay in memory. Only local command edits and tombstones persist.
export function storage(snapshot, hostStorage) {
  const read = (k) => JSON.parse(localStorage.getItem(k));
  const write = (k, v) => {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  };
  const dbStorage = hostStorage
    ? linkedSettings(hostStorage)
    : {
        getItem: (k) => read("qc:store:" + k),
        setItem: (k, v) => write("qc:store:" + k, v),
        removeItem: (k) => localStorage.removeItem("qc:store:" + k),
      };
  const remote = new Map();
  const features = new Map();
  function replace({ docs = [], enabled = [] } = {}) {
    remote.clear();
    features.clear();
    const active = new Set(enabled);
    for (const doc of docs) {
      remote.set(doc._id, doc);
      const f = doc.data.features;
      if (active.has(f.code)) features.set(f.code, f);
    }
  }
  replace(snapshot);
  const db = {
    get(id) {
      const doc = read("qc:doc:" + id) ?? remote.get(id);
      return doc && !doc._deleted ? structuredClone(doc) : null;
    },
    put(doc) {
      if (!doc?._id) throw Error("缺少文档 ID");
      const old = db.get(doc._id);
      if (old && doc._rev !== old._rev)
        return { error: true, name: "conflict", status: 409 };
      const rev = crypto.randomUUID();
      write("qc:doc:" + doc._id, { ...doc, _rev: rev });
      return { id: doc._id, rev, ok: true };
    },
    remove(doc) {
      const id = typeof doc === "string" ? doc : doc._id;
      const old = db.get(id);
      if (!old || (doc._rev && doc._rev !== old._rev)) return { error: true };
      if (remote.has(id) || id.startsWith("qc_"))
        write("qc:doc:" + id, { _deleted: true });
      else localStorage.removeItem("qc:doc:" + id);
      return { ok: true, id };
    },
    allDocs(prefix = "") {
      const ids = new Set(remote.keys());
      for (const k of Object.keys(localStorage))
        if (k.startsWith("qc:doc:")) ids.add(k.slice(7));
      return [...ids]
        .filter((id) =>
          Array.isArray(prefix) ? prefix.includes(id) : id.startsWith(prefix)
        )
        .map((id) => db.get(id))
        .filter(Boolean);
    },
    bulkDocs: (docs) =>
      docs.map((d) => (d._deleted ? db.remove(d) : db.put(d))),
  };
  const getFeatures = () => {
    const all = new Map(features);
    for (const key of Object.keys(localStorage))
      if (key.startsWith("qc:feature:")) {
        const f = read(key);
        if (f) all.set(f.code, f);
        else all.delete(key.slice(11));
      }
    return structuredClone([...all.values()]);
  };
  const removeFeature = (code) => write("qc:feature:" + code, null);
  const setFeature = (feature) => write("qc:feature:" + feature.code, feature);
  return { db, dbStorage, getFeatures, removeFeature, setFeature, replace };
}
