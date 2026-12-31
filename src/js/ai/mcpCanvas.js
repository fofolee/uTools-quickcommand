import { canvasGuide, canvasSession, createFlowCommand } from "./canvasAgent";
import { workflowGuide } from "../../../plugin/lib/ai/workflowGuide";
import { id } from "js/composer/core/document";

// 不依赖 MCP 客户端的会话状态。只接受外部客户端持有的随机草稿 ID，
// 不尝试定位当前界面、命令库或本机聊天记录，也不与首页复用会话状态。
const drafts = new Map();
const lifetime = 30 * 60 * 1000;

export async function callCanvas(name, params) {
  const { draftId, ...args } = params;
  for (const [key, draft] of drafts) {
    if (!draft.busy && Date.now() - draft.updated > lifetime)
      drafts.delete(key);
  }
  if (draftId === undefined && name === "query_nodes") {
    return { result: await canvasSession().call(name, args) };
  }
  if (draftId === undefined && name === "read_canvas") {
    if (args.id || args.ids) throw Error("查询节点详情需要 draftId");
    if (drafts.size >= 32)
      throw Error("临时草稿过多，请使用已有 draftId 或等待过期");
    const key = id();
    const session = canvasSession();
    drafts.set(key, { session, updated: Date.now() });
    return {
      draftId: key,
      guide:
        workflowGuide({ external: true }) + "\n" + (await canvasGuide()) +
        "\n后续调用携带 draftId，用 qc_create_flow_command 传 name 和 icon 保存。草稿闲置 30 分钟或插件退出后失效。",
      ...(await session.call(name, {})),
    };
  }
  const draft = drafts.get(draftId);
  if (!draft)
    throw Error("缺少 draftId 或草稿已失效，请先空参调用 read_canvas");
  if (draft.busy) throw Error("本草稿正在处理上一条请求，请按顺序调用");
  draft.busy = true;
  try {
    if (name === "qc_create_flow_command") {
      // 复用首页的编译、只校验和写入路径，实际落库时再次检查本机写权限。
      const result = await createFlowCommand(window.qcMcp, draft.session, args);
      if (result.ok) drafts.delete(draftId);
      return result;
    }
    const result = await draft.session.call(name, args);
    return name === "query_nodes" ? { result } : result;
  } finally {
    draft.busy = false;
    draft.updated = Date.now();
  }
}
