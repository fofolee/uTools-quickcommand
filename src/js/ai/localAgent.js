// 文件操作由 preload 限定在 agent 子目录。浏览器测试使用隔离的开发适配器。
const prefixes = { script: "qc_script_draft:", canvas: "qc_canvas_draft:" };
const groups = ["artifacts", "traces", "checkpoints", "drafts"];
const api = () => window.qcAgentFiles;
function valid(type, data) {
  return type === "canvas"
    ? Array.isArray(data?.flows) && Array.isArray(data?.history)
    : !!data?.program &&
        data.program !== "quickcomposer" &&
        !data.flows &&
        typeof data.cmd === "string" &&
        !!data.cmd.trim();
}
function loadDraft(type, id) {
  if (!id) return;
  const key = prefixes[type] + id;
  let saved;
  try {
    saved = api()?.read("drafts", id, type);
  } catch (e) {
    console.warn("读取本机草稿失败", e);
  }
  if (valid(type, saved)) return saved;
  let legacy;
  try {
    legacy = JSON.parse(localStorage.getItem(key));
  } catch {
    return;
  }
  if (!valid(type, legacy)) return;
  // 迁移失败仍可用旧数据。写入并回读一致后才删除原副本。
  if (api())
    try {
      api().write("drafts", id, type, legacy);
      if (
        JSON.stringify(api().read("drafts", id, type)) ===
        JSON.stringify(legacy)
      )
        localStorage.removeItem(key);
    } catch (e) {
      console.warn("保留旧版草稿，迁移未完成", e);
    }
  return legacy;
}
function saveDraft(type, id, data) {
  if (!id) return;
  const key = prefixes[type] + id;
  if (data == null) api()?.remove("drafts", id, type);
  else {
    if (!valid(type, data)) throw Error("草稿格式无效");
    if (!api()) return localStorage.setItem(key, JSON.stringify(data));
    api().write("drafts", id, type, data);
  }
  localStorage.removeItem(key);
}
function legacyKeys() {
  const keys = [];
  for (const key of Object.keys(localStorage)) {
    for (const [type, prefix] of Object.entries(prefixes)) {
      if (key.startsWith(prefix))
        keys.push({ key, type, id: key.slice(prefix.length) });
    }
  }
  return keys;
}
function migrate() {
  for (const { type, id } of legacyKeys()) loadDraft(type, id);
}
let maintenance = 0;
function maintain() {
  if (!api() || Date.now() - maintenance < 3600000) return;
  maintenance = Date.now();
  try {
    api().prune();
    migrate();
  } catch (e) {
    console.warn("AI 本地缓存整理失败", e);
  }
}
function usage() {
  maintain();
  const stats = api().usage();
  for (const { key } of legacyKeys()) {
    stats.drafts.count++;
    stats.drafts.bytes += new Blob([localStorage.getItem(key)]).size;
  }
  return stats;
}
function clear(groupsToClear) {
  if (groupsToClear.some((g) => !groups.includes(g)))
    throw Error("无效的缓存分类");
  api().clear(groupsToClear);
  if (groupsToClear.includes("drafts"))
    for (const { key } of legacyKeys()) localStorage.removeItem(key);
  window.dispatchEvent(
    new CustomEvent("qc-agent-cleared", { detail: groupsToClear })
  );
}
function drop(id) {
  if (!id) return;
  api()?.drop(id);
  for (const prefix of Object.values(prefixes))
    localStorage.removeItem(prefix + id);
}
function copy(from, to) {
  api()?.copy(from, to);
  for (const type of Object.keys(prefixes)) {
    const draft = loadDraft(type, from);
    if (draft) saveDraft(type, to, draft);
  }
}
function artifacts(id) {
  if (!id || !api()) return;
  maintain();
  return {
    list: () => api().list("artifacts", id),
    read: (slot) => api().read("artifacts", id, slot),
    write: (slot, data) => api().write("artifacts", id, slot, data),
  };
}

// 只在同步对话保留统计汇总和引用。每条已归档记录写一次，手动清理后不会被旧页面重新写回。
function archive(id, messages, sanitize, newId) {
  const store = api();
  if (!store) return sanitize(messages);
  const legacy = new Set();
  const editorTools = [
    "write_code",
    "replace_code",
    "replace_selection",
    "update_command_config",
  ];
  for (const m of messages) {
    if (m.role === "user" && m.task?.stats?.trace?.length) {
      m.turnKey ||= newId();
      if (!m.task.traceStored) {
        store.write("traces", id, m.turnKey, m.task.stats.trace);
        m.task.traceStored = true;
      }
    }
    if (
      m.role === "tool" &&
      !m.detailKey &&
      (m.result?.diagnostics?.length ||
        (editorTools.includes(m.toolName) && m.args))
    ) {
      const slot = newId();
      try {
        store.write("traces", id, slot, {
          args: editorTools.includes(m.toolName) ? m.args : undefined,
          diagnostics: m.result?.diagnostics,
        });
        m.detailKey = slot;
      } catch (e) {
        if (m.persisted) legacy.add(m.id);
        console.warn("本机工具明细保存失败", e);
      }
    }
  }
  const clean = sanitize(messages);
  for (const m of clean) {
    if (m.task?.stats) m.task.stats.trace = [];
    if (m.role === "tool" && !legacy.has(m.id)) {
      delete m.args;
      delete m.result.diagnostics;
    }
  }
  return clean;
}
function safeRead(group, id, slot) {
  try {
    return api()?.read(group, id, slot);
  } catch {
    return null;
  }
}
function restore(id, messages) {
  const latest = messages.findLast((m) => m.role === "user");
  const point = safeRead("checkpoints", id, "latest");
  if (
    point?.turnKey &&
    latest?.turnKey === point.turnKey &&
    latest.task?.status !== "finished"
  ) {
    latest.task = point.task;
  }
  for (const m of messages) {
    if (m.role === "user" && m.task?.traceStored && m.task.stats) {
      const trace = safeRead("traces", id, m.turnKey);
      m.task.stats.trace = Array.isArray(trace) ? trace : [];
    }
    if (m.role === "tool" && m.detailKey) {
      const details = safeRead("traces", id, m.detailKey);
      if (details) {
        m.args = details.args;
        m.result.diagnostics = details.diagnostics;
      }
    }
  }
  return messages;
}
function checkpoint(id, owner) {
  const { turnKey, task } = owner;
  if (!api() || !turnKey || !task) return;
  try {
    const { trace, ...counts } = task.stats;
    if (trace.length) api().write("traces", id, turnKey, trace);
    task.traceStored = true;
    api().write("checkpoints", id, "latest", {
      turnKey,
      task: { ...task, status: task.status || "stopped", stats: counts },
    });
  } catch (e) {
    console.warn("本机任务检查点保存失败", e);
  }
}
function finish(id, turnKey) {
  try {
    if (safeRead("checkpoints", id, "latest")?.turnKey === turnKey)
      api().remove("checkpoints", id, "latest");
  } catch (e) {
    console.warn("任务检查点清理失败", e);
  }
}
module.exports = {
  loadDraft,
  saveDraft,
  maintain,
  clear,
  usage,
  drop,
  copy,
  artifacts,
  archive,
  restore,
  checkpoint,
  finish,
};
