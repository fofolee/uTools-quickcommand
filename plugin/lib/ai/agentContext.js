// 只压缩下一次发给模型的副本。保留 UI 原始日志、工具调用和返回的一一对应关系。
function clip(text, limit) {
  if (text.length <= limit) return text;
  const side = Math.floor(limit / 2);
  return (
    text.slice(0, side) +
    "\n…已省略 " +
    (text.length - side * 2) +
    " 字符…\n" +
    text.slice(-side)
  );
}

function toolContent(name, result, store) {
  if (typeof result === "string")
    return result.length > 12000 && store
      ? JSON.stringify({ ...store(name, result), preview: clip(result, 1600) })
      : JSON.stringify(clip(result, 12000));
  if (!result || typeof result !== "object")
    return JSON.stringify(result ?? null);
  const data = Array.isArray(result) ? result : { ...result };
  if (data.command && /^(qc_create|qc_update|qc_run)/.test(name))
    delete data.command;
  if (data.output?.length && Array.isArray(data.logs))
    data.logs = data.logs.filter((entry) => entry.level !== "log");
  const text = JSON.stringify(data);
  // 指南来自内置注册表。保留完整目录，仍对用户脚本、画布内容和运行日志执行常规限制。
  if (name === "qc_script_guide" && data.scriptGuide) return text;
  if (name === "read_canvas" && data.guide) {
    const { guide, ...rest } = data;
    return JSON.stringify({ guide, ...JSON.parse(toolContent(name, rest, store)) });
  }
  const limit = name === "read_code" || name === "query_nodes" ? 16000 : 12000;
  if (text.length <= limit) return text;
  const ref = store?.(name, text);
  return JSON.stringify({
    success: data.success,
    ok: data.ok,
    code:
      typeof data.code === "string" && data.code.length < 200
        ? data.code
        : undefined,
    revision: data.revision,
    lastNode: data.lastNode,
    next: data.next,
    error: data.error && clip(String(data.error), 500),
    truncated: true,
    hint: "按需缩小范围读取，运行时只打印必要字段。",
    ...ref,
    preview: clip(text, ref ? 2000 : limit - 1000),
  });
}

function stable(value) {
  return JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]])
        )
      : item
  );
}

// 只合并同一轮中相邻的单节点只读查询，不能跨过编辑。保留每个原始调用 ID 和回调。
function batchNodeReads(calls, execute) {
  const handlers = new Map();
  let group;
  for (const call of calls) {
    let args = call.function.arguments;
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }
    if (
      call.function.name !== "query_nodes" ||
      typeof args?.op !== "string" ||
      !args.op ||
      Object.keys(args).length !== 1
    ) {
      group = undefined;
      continue;
    }
    if (!group || group.ops.size === 12) group = { ops: new Set() };
    const batch = group;
    batch.ops.add(args.op);
    handlers.set(call, async (name, params) => {
      if (batch.ops.size === 1) return execute(name, params);
      batch.result ||= execute(name, { ops: [...batch.ops] });
      const results = await batch.result;
      if (!Array.isArray(results)) return results;
      const item = results.find((r) => r.op === params.op);
      if (!item || item.error) throw Error(item?.error || "未找到节点定义");
      return item;
    });
  }
  return (call) => handlers.get(call) || execute;
}

function trackCalls(execute) {
  let lookups = 0;
  const recent = [];
  const cache = new Map();
  return async (name, args) => {
    const lookup = ["query_nodes", "qc_api"].includes(name);
    if (lookup) {
      if (++lookups > 8)
        throw Error(
          "连续查库过多，请使用已有结果完成最小可运行草稿，缺失定义合并到 ops 或 names。"
        );
    } else lookups = 0;
    // 仅修改 reason 或空白不代表新的片段。timeout、input 变化则允许重新验证。
    const key =
      name +
      stable(
        name === "run_snippet"
          ? {
              ...args,
              reason: undefined,
              code:
                typeof args.code === "string" ? args.code.trim() : args.code,
            }
          : args
      );
    const repeats = recent.filter((x) => x === key).length;
    recent.push(key);
    if (recent.length > 8) recent.shift();
    if (
      repeats >= 2 &&
      (lookup || /^(run_|qc_run|qc_create|qc_update)/.test(name))
    )
      throw Error(
        "近期重复调用同一工具参数，请根据已有结果调整方案，避免重复执行。"
      );
    if (lookup && cache.has(key)) {
      const cached = cache.get(key);
      return Array.isArray(cached)
        ? cached
        : { ...cached, cached: true, hint: "相同查询已返回，沿用已有定义。" };
    }
    const value = await execute(name, args);
    if (value?.success !== false && value?.ok !== false) {
      if (lookup) cache.set(key, value);
      if (
        [
          "edit_canvas",
          "replace_code",
          "replace_selection",
          "write_code",
          "update_command_config",
        ].includes(name)
      ) {
        recent.length = 0;
        if (name === "edit_canvas") cache.clear();
      }
    }
    return value;
  };
}

module.exports = {
  clip,
  toolContent,
  trackCalls,
  stable,
  batchNodeReads,
};
