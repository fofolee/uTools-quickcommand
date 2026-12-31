const { buildApiUrl, resolveChatConfig } = require("./config");
const { userMessage } = require("./images");
const DOMPurify = require("dompurify");
const marked = require("marked");

window.aiResponseParser = (content) => {
  const markedContent = marked.parse(content.trim());
  const processedContent = markedContent
    .replace("<p><think>", "<think><p>")
    .replace("</think></p>", "</p></think>")
    .replace("<think>\n\n</think>", "");
  const purifiedContent = DOMPurify.sanitize(processedContent, {
    ADD_TAGS: ["think"],
  });
  return purifiedContent;
};

// 支持的模型类型
const API_TYPES = {
  OPENAI: "openai",
  OLLAMA: "ollama",
  UTOOLS: "utools",
};

// 角色提示词
const ROLE_PROMPTS = {
  // 翻译
  translate: `你是一名翻译专家，请将我给你的内容进行翻译，要求：
1. 无论给的内容长短，请直接翻译，不要进行任何解释
2. 提供中文时，翻译成地道的英文，符合英文的表达习惯
3. 提供英文时，翻译成地道的中文，符合中文的表达习惯
4. 保持原文的专业性和准确性
5. 保持原文的段落格式
6. 不要输出原文
7. 不要使用markdown格式，请直接输出翻译后的内容
`,

  // 生成SHELL命令
  shell: `你是一名shell命令专家，请根据我的描述生成 shell 命令，要求：
1. 命令应当简洁高效
2. 优先使用常见的命令行工具
3. 确保命令的安全性和可靠性
4. 对于复杂操作，添加注释说明
5. 如果需要多个命令，使用 && 连接或使用脚本格式
6. 直接输出命令，不要输出任何解释，不要使用markdown格式
`,

  // 总结
  summarize: `你是一名总结专家，请总结我给你的内容的要点，要求：
1. 提取最重要和最有价值的信息
2. 使用简洁的语言
3. 按重要性排序
4. 保持逻辑性和连贯性
5. 请将所有内容放在一个段落内
6. 不要输出原文
7. 不要使用markdown格式
`,

  // 润色
  polish: `你是一名文字润色专家，请对我给你的内容进行润色，要求：
1. 保持原文的核心意思不变
2. 使用更优美、专业的表达方式
3. 改善语言流畅度和可读性
4. 纠正语法错误和不恰当的表达
5. 保持原文的语言风格（中文/英文）
6. 保持原文的段落格式
7. 直接输出润色后的内容，不要解释修改原因
8. 不要使用markdown格式
`,

  // 扩写
  expand: `你是一名文字扩写专家，请对我给你的内容进行扩写，要求：
1. 在保持原意的基础上扩充内容
2. 添加相关的细节和例子
3. 使用生动的描述和丰富的表达
4. 确保扩写内容逻辑连贯
5. 适度扩写，避免过度冗长
6. 保持语言风格的一致性
7. 直接输出扩写后的内容，不要解释扩写原因
8. 不要使用markdown格式
`,
};

// API URL 处理
const API_ENDPOINTS = {
  [API_TYPES.OPENAI]: {
    chat: "/chat/completions",
    models: "/models",
  },
  [API_TYPES.OLLAMA]: {
    chat: "/api/chat",
    models: "/api/tags",
  },
};

// 只提取限额和恢复时间，避免把服务端回显的请求内容、密钥写入聊天历史。
async function httpError(response) {
  if ([400, 413, 422].includes(response.status)) {
    const body = await response.json().catch(() => null);
    if (
      /stream_options|include_usage/i.test(JSON.stringify(body?.error ?? body))
    )
      return Object.assign(Error("服务不支持流式用量统计"), {
        unsupportedUsage: true,
      });
    if (
      /context_length_exceeded|maximum context length|context window exceeded|prompt is too long|上下文长度超/i.test(
        JSON.stringify(body?.error ?? body)
      )
    )
      return Object.assign(Error("服务端上下文超限，请核对模型窗口大小"), {
        contextExceeded: true,
      });
  }
  if (response.status !== 429)
    return Object.assign(Error(`HTTP error! status: ${response.status}`), {
      retryMs: [502, 503, 504].includes(response.status) ? 1200 : 0,
    });
  const body = await response.json().catch(() => null);
  const detail = body?.error ?? body;
  const message = typeof detail === "string" ? detail : detail?.message;
  const quota =
    detail?.code === "AccountQuotaExceeded" || /quota|额度/i.test(message);
  const reset =
    /reset at (\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?: [+-]\d{4})?)/i.exec(
      message
    )?.[1];
  const hours = /(\d+)-hour usage quota/i.exec(message)?.[1];
  const reason = quota
    ? (hours ? hours + " 小时" : "当前") + "额度已用完"
    : "请求过于频繁，请稍后重试";
  const retryAfter = response.headers?.get?.("retry-after");
  const delay = retryAfter
    ? Number.isFinite(+retryAfter)
      ? Number(retryAfter) * 1000
      : Date.parse(retryAfter) - Date.now()
    : 2000;
  return Object.assign(
    Error(`HTTP 429 · ${reason}${reset ? "，恢复时间 " + reset : ""}`),
    { retryMs: !quota && delay > 0 && delay <= 15000 ? delay : 0 }
  );
}

// 构建请求配置
function buildRequestConfig(apiConfig) {
  const config = {
    headers: {
      "Content-Type": "application/json",
    },
  };

  if (apiConfig.apiType === API_TYPES.OPENAI && apiConfig.apiToken) {
    config.headers["Authorization"] = `Bearer ${apiConfig.apiToken}`;
  }

  return config;
}

// 构建请求数据
function buildRequestData(content, apiConfig) {
  const { model } = apiConfig;
  const { prompt, role = content.presetPrompt, context = [] } = content;
  const rolePrompt = [
    Object.hasOwn(ROLE_PROMPTS, role) ? ROLE_PROMPTS[role] : role,
    content.system,
  ]
    .filter(Boolean)
    .join("\n\n");

  const roleMessage = rolePrompt
    ? [
        {
          role: "system",
          content: rolePrompt,
        },
      ]
    : [];

  // 统一的消息格式处理
  const messages = [
    // 添加系统角色消息（如果有）
    ...roleMessage,
    // 添加上下文消息
    ...context.map((msg) => ({
      role: msg.role || "user",
      content: msg.content,
    })),
    // 添加当前用户消息
    userMessage(prompt, content.images, apiConfig.apiType),
  ];

  return {
    model,
    messages,
    stream: true,
  };
}

// 处理模型列表响应
function parseModelsResponse(response, apiType) {
  if (apiType === API_TYPES.OPENAI) {
    if (!response.data.data) {
      throw new Error("OpenAI 响应格式错误");
    }
    return response.data.data.map((model) => model.id);
  } else {
    if (!response.data.models) {
      throw new Error("Ollama 响应格式错误");
    }
    return response.data.models.map((model) => model.name);
  }
}

function processContentWithReason(response, onStream, streamState) {
  if (response.reasoning_content) {
    if (!streamState.reasoningContentStarted) {
      streamState.reasoningContentStarted = true;
      onStream("<think>", false);
    }
    onStream(response.reasoning_content, false);
  }
  if (response.content) {
    if (streamState.reasoningContentStarted) {
      streamState.reasoningContentStarted = false;
      onStream("</think>", false);
    }
    onStream(response.content, false);
  }
}

// 处理 OpenAI 流式响应
async function handleOpenAIStreamResponse(line, onStream, streamState) {
  if (line.startsWith("data:")) {
    const jsonStr = line.replace(/^data:[ ]*/, "").trim();
    if (jsonStr === "[DONE]") {
      onStream("", true);
      return;
    }
    const json = JSON.parse(jsonStr);
    const response = json.choices[0]?.delta;
    if (response) {
      processContentWithReason(response, onStream, streamState);
    }
  }
}

// 处理 Ollama 流式响应
async function handleOllamaStreamResponse(line, onStream, streamState) {
  const json = JSON.parse(line);
  if (json.done) {
    onStream("", true);
    return;
  }
  const response = json.message;
  if (response) {
    processContentWithReason(response, onStream, streamState);
  }
}

// 处理 uTools AI 流式响应
async function handleUToolsAIStreamResponse(response, onStream, streamState) {
  processContentWithReason(response, onStream, streamState);
}

// 处理流式响应
async function handleStreamResponse(response, apiConfig, onStream) {
  const streamState = { reasoningContentStarted: false };
  // 处理 uTools AI 响应
  if (apiConfig.apiType === API_TYPES.UTOOLS) {
    try {
      await handleUToolsAIStreamResponse(response, onStream, streamState);
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  // 处理其他 API 的流式响应
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (line.trim()) {
          try {
            if (apiConfig.apiType === API_TYPES.OPENAI) {
              await handleOpenAIStreamResponse(line, onStream, streamState);
            } else {
              await handleOllamaStreamResponse(line, onStream, streamState);
            }
          } catch (e) {
            console.error("解析响应失败:", e);
          }
        }
      }
    }

    // 处理剩余的缓冲区
    if (buffer.trim()) {
      try {
        if (apiConfig.apiType === API_TYPES.OPENAI) {
          await handleOpenAIStreamResponse(buffer, onStream, streamState);
        } else {
          await handleOllamaStreamResponse(buffer, onStream, streamState);
        }
      } catch (e) {
        console.error("解析剩余响应失败:", e);
      }
    }
  } catch (error) {
    if (error.name === "AbortError") {
      return {
        success: false,
        error: "请求已取消",
        cancelled: true,
      };
    }
    throw error;
  } finally {
    reader.releaseLock();
  }

  return { success: true };
}

/**
 * AI对话功能
 * @param {Object} content - 对话内容参数
 * @param {Object} apiConfig - API配置参数
 * @param {Object} options - 其他选项
 * @returns {Promise<Object>} 对话响应
 */
async function chat(content, apiConfig, options = {}, readConfigs) {
  const { signal } = options;
  let controller, processBar;
  const cancel = () => {
    controller?.abort?.();
    processBar?.close();
  };
  try {
    const {
      showProcessBar = true,
      onStream = () => {},
      onFetch = () => {},
    } = options;

    apiConfig = resolveChatConfig(apiConfig, readConfigs);
    // 验证必要参数
    if (apiConfig.apiType === API_TYPES.UTOOLS) {
      if (!content.prompt || !apiConfig.model) {
        throw new Error("模型名称和提示词不能为空");
      }
    } else {
      if (!apiConfig.apiUrl) {
        throw new Error("API地址不能为空");
      }
      if (!apiConfig.apiUrl || !content.prompt || !apiConfig.model) {
        throw new Error("API地址、模型名称和提示词不能为空");
      }
    }

    // 在打开进度窗和发起请求前检查图片，避免失败时留下悬空窗口。
    if (content.images != null && !Array.isArray(content.images))
      throw Error("图片请使用数组传入");
    const requestData = buildRequestData(content, apiConfig);
    if (content.images?.length && apiConfig.apiType === API_TYPES.UTOOLS) {
      const models = await utools.allAiModels();
      if (!models.find((m) => m.id === apiConfig.model)?.vision)
        throw Error("请选择支持视觉的 uTools AI 模型");
    }
    const url =
      apiConfig.apiType === API_TYPES.UTOOLS
        ? null
        : buildApiUrl(apiConfig.apiUrl, API_ENDPOINTS[apiConfig.apiType].chat);
    signal?.throwIfAborted();
    // 显示进度条
    processBar = showProcessBar
      ? await quickcommand.showProcessBar({
          text: "AI思考中...",
          onClose: () => {
            if (typeof controller !== "undefined") {
              controller.abort();
            }
          },
        })
      : null;

    if (signal?.aborted) {
      cancel();
      throw signal.reason;
    }
    signal?.addEventListener("abort", cancel, { once: true });
    // 用于收集完整响应
    let fullResponse = "";
    // 保证 done 只回调一次
    let doneEmitted = false;
    const streamState = { reasoningContentStarted: false };

    // 包装 onStream 回调以收集完整响应并更新进度条
    const streamHandler = (chunk, isDone) => {
      if (isDone) {
        if (doneEmitted) return;
        doneEmitted = true;
      } else {
        fullResponse += chunk;
        // 更新进度条显示最新的响应内容
        if (processBar) {
          quickcommand.updateProcessBar(
            {
              text: window.aiResponseParser(fullResponse),
            },
            processBar
          );
        }
      }
      onStream(chunk, isDone);
    };

    // 处理 uTools AI 请求
    if (apiConfig.apiType === API_TYPES.UTOOLS) {
      try {
        const { messages } = requestData;
        controller = utools.ai(
          {
            model: apiConfig.model,
            messages: messages,
          },
          (chunk) => {
            handleUToolsAIStreamResponse(chunk, streamHandler, streamState);
          }
        );
        onFetch(controller);

        await controller;

        // 在流式响应完全结束后，发送一个空字符串表示结束
        streamHandler("", true);

        // 完成时更新进度条并关闭
        if (processBar) {
          quickcommand.updateProcessBar(
            {
              text: "AI响应完成",
              complete: true,
            },
            processBar
          );
        }

        return {
          success: true,
          result: fullResponse,
        };
      } catch (error) {
        if (error.name === "AbortError") {
          return {
            success: false,
            error: "请求已取消",
            cancelled: true,
          };
        }
        throw error;
      }
    }

    // 统一使用 fetch 处理其他 API 请求
    controller = new AbortController();

    onFetch(controller);

    const config = buildRequestConfig(apiConfig);
    if (options.iconTask && /^https:\/\/ark\.cn-beijing\.volces\.com\//.test(url) && /deepseek/i.test(apiConfig.model))
      requestData.thinking = { type: "disabled" };

    const response = await fetch(url, {
      method: "POST",
      headers: config.headers,
      body: JSON.stringify(requestData),
      signal: controller.signal,
    });

    if (!response.ok) {
      processBar?.close();
      throw await httpError(response);
    }

    const result = await handleStreamResponse(
      response,
      apiConfig,
      streamHandler
    );

    // 如果请求被取消，返回取消状态
    if (!result.success) {
      processBar?.close();
      return result;
    }

    // 部分接口不发 [DONE] 就直接关流，这里兜底补发结束事件
    streamHandler("", true);

    // 完成时更新进度条并关闭
    if (processBar) {
      quickcommand.updateProcessBar(
        {
          text: "AI响应完成",
          complete: true,
        },
        processBar
      );
    }

    // 返回完整的响应内容
    return {
      success: true,
      result: fullResponse,
    };
  } catch (error) {
    if (error.name === "AbortError") {
      return {
        success: false,
        error: "请求已取消",
        cancelled: true,
      };
    }
    return {
      success: false,
      error: error.response?.data?.error?.message || error.message,
    };
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

const { createRuntime } = require("./agentRuntime");
const { createContextWindow, contextLimit } = require("./contextWindow");
const { clip, toolContent, trackCalls, stable, batchNodeReads } = require("./agentContext");

function parseToolArguments(value, name) {
  let args = value ?? {};
  if (typeof args === "string") {
    // 仅对预览草稿容忍末尾逗号，完整跳过字符串（含脚本和转义引号）。
    if (name === "edit_canvas") {
      args = args.replace(
        /"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g,
        (match) => (match === "," ? "" : match)
      );
    }
    try {
      args = JSON.parse(args || "{}");
    } catch (error) {
      const pos = /position (\d+)/.exec(error.message)?.[1];
      const near = pos ? "，附近：" + args.slice(Math.max(0, +pos - 36), +pos + 36) : "";
      throw new Error(`工具参数不是有效 JSON: ${error.message}${near}`);
    }
  }
  if (!args || typeof args !== "object" || Array.isArray(args))
    throw new Error("工具参数必须是 JSON 对象");
  return args;
}

function createAgentStreamHandler(onStream) {
  let fullResponse = "";
  const streamState = { reasoningContentStarted: false };
  return {
    push(delta) {
      if (!delta) return;
      if (delta.content) fullResponse += delta.content;
      processContentWithReason(delta, onStream, streamState);
    },
    getContent() {
      return fullResponse;
    },
  };
}

function mergeToolCall(target, incoming, fallbackIndex) {
  const index = incoming.index ?? fallbackIndex;
  if (!target[index]) {
    target[index] = {
      id: incoming.id || `tool_call_${index}`,
      type: "function",
      function: {
        name: "",
        arguments: "",
      },
    };
  }
  const current = target[index];
  if (incoming.id) current.id = incoming.id;
  const functionCall = incoming.function || incoming;
  if (functionCall.name) current.function.name += functionCall.name;
  if (typeof functionCall.arguments === "string") {
    current.function.arguments += functionCall.arguments;
  } else if (functionCall.arguments) {
    current.function.arguments = functionCall.arguments;
  }
}

function requestAgentRound(messages, tools, config, signal, stream, target) {
  const send = config.apiType === API_TYPES.OPENAI
    ? requestOpenAIAgentRound
    : requestOllamaAgentRound;
  return send(messages, tools, config, signal, stream, target);
}

async function requestOpenAIAgentRound(
  messages,
  tools,
  apiConfig,
  signal,
  onStream,
  summaryTokens
) {
  const url = buildApiUrl(
    apiConfig.apiUrl,
    API_ENDPOINTS[API_TYPES.OPENAI].chat
  );
  const config = buildRequestConfig(apiConfig);
  const body = {
    model: apiConfig.model,
    messages,
    stream: true,
  };
  if (apiConfig.includeUsage) body.stream_options = { include_usage: true };
  if (summaryTokens) body.max_tokens = summaryTokens * 2;
  if (tools?.length) body.tools = tools;
  const response = await fetch(url, {
    method: "POST",
    headers: config.headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    throw await httpError(response);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const stream = createAgentStreamHandler(onStream);
  const toolCalls = [];
  let usage,
    promptTokens,
    truncated = false;
  let buffer = "";
  const consumeLine = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.replace(/^data:[ ]*/, "").trim();
    if (!data || data === "[DONE]") return;
    const packet = JSON.parse(data);
    if (packet.error) throw Error(packet.error.message || "模型响应异常");
    if (packet.usage) usage = packet.usage;
    promptTokens = packet.usage?.prompt_tokens || promptTokens;
    if (packet.choices?.[0]?.finish_reason === "length") truncated = true;
    const delta = packet.choices?.[0]?.delta;
    if (!delta) return;
    stream.push(delta);
    (delta.tool_calls || []).forEach((call, index) => {
      mergeToolCall(toolCalls, call, index);
    });
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      lines.forEach(consumeLine);
    }
    if (buffer.trim()) consumeLine(buffer);
  } finally {
    reader.releaseLock();
  }
  return {
    usage,
    promptTokens,
    truncated,
    content: stream.getContent(),
    toolCalls: toolCalls.filter(Boolean),
  };
}

async function requestOllamaAgentRound(
  messages,
  tools,
  apiConfig,
  signal,
  onStream,
  summaryTokens
) {
  const url = buildApiUrl(
    apiConfig.apiUrl,
    API_ENDPOINTS[API_TYPES.OLLAMA].chat
  );
  const body = {
    model: apiConfig.model,
    messages,
    stream: true,
  };
  const options = {};
  if (apiConfig.contextK) options.num_ctx = contextLimit(apiConfig.contextK);
  if (summaryTokens) options.num_predict = summaryTokens * 2;
  if (Object.keys(options).length) body.options = options;
  if (tools?.length) body.tools = tools;
  const response = await fetch(url, {
    method: "POST",
    headers: buildRequestConfig(apiConfig).headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    throw await httpError(response);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const stream = createAgentStreamHandler(onStream);
  const toolCalls = [];
  let usage,
    promptTokens,
    truncated = false;
  let buffer = "";
  const consumeLine = (line) => {
    if (!line.trim()) return;
    const packet = JSON.parse(line);
    if (packet.error) throw Error(String(packet.error));
    if (packet.prompt_eval_count)
      usage = {
        prompt_tokens: packet.prompt_eval_count,
        completion_tokens: packet.eval_count,
      };
    promptTokens = packet.prompt_eval_count || promptTokens;
    if (packet.done_reason === "length") truncated = true;
    const message = packet.message;
    if (!message) return;
    stream.push(message);
    (message.tool_calls || []).forEach((call, index) => {
      mergeToolCall(toolCalls, call, index);
    });
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      lines.forEach(consumeLine);
    }
    consumeLine(buffer);
  } finally {
    reader.releaseLock();
  }
  return {
    usage,
    promptTokens,
    truncated,
    content: stream.getContent(),
    toolCalls: toolCalls.filter(Boolean),
  };
}

async function executeAgentTool(toolCall, executeTool, callbacks) {
  const name = toolCall.function.name;
  let args;
  try {
    args = parseToolArguments(toolCall.function.arguments, name);
    callbacks.onToolStart({ id: toolCall.id, name, args });
    const result = await executeTool(name, args);
    const success = result?.success !== false && result?.ok !== false;
    callbacks.onToolEnd({
      id: toolCall.id,
      name,
      args,
      result,
      success,
    });
    return result;
  } catch (error) {
    let message = error.message || String(error);
    if (!args) {
      args = {};
      callbacks.onToolStart({ id: toolCall.id, name, args });
      message += "。本次调用未执行，请用合法 JSON 重新发送此调用。可拆成小批，无需重查已知定义。";
    }
    const result = {
      success: false,
      error: message,
    };
    callbacks.onToolEnd({
      id: toolCall.id,
      name,
      args,
      result,
      success: false,
    });
    return result;
  }
}

const toolHost = window.utools;
const utoolsToolHandlers = new Map();
const registeredUToolsToolNames = new Set();

function ensureUToolsToolRegistered(name) {
  if (registeredUToolsToolNames.has(name)) return;
  toolHost.registerTool(name, async (params = {}) => {
    const active = utoolsToolHandlers.get(name);
    if (!active) {
      throw new Error(`工具 ${name} 当前没有激活的执行器`);
    }
    return active(params);
  });
  registeredUToolsToolNames.add(name);
}

async function runUToolsAgent(
  messages,
  tools,
  apiConfig,
  controller,
  executeTool,
  callbacks,
  scope
) {
  // 原生调用可能一直没有返回。持续收到内容时延长等待，结束后忽略迟到的回调。
  let timer, rejectIdle, closed = false;
  const idle = new Promise((_, reject) => { rejectIdle = reject; });
  const touch = () => {
    clearTimeout(timer);
    if (!closed) timer = setTimeout(() => {
      rejectIdle(Error("uTools AI 长时间未响应，请重试或切换模型"));
      controller.current?.abort?.();
    }, 120000);
  };
  let nativeFailures = 0;
  const registeredNames = [];
  const scopedTools = tools.map((tool) => {
    const originalName = tool.function.name;
    const toolName = `qc_${scope}_${originalName}`;
    ensureUToolsToolRegistered(toolName);
    utoolsToolHandlers.set(toolName, (args = {}) => {
      touch();
      return executeAgentTool(
        {
          id: `${toolName}_${Date.now()}`,
          function: { name: originalName, arguments: args },
        },
        executeTool,
        callbacks
      ).then(result => {
        nativeFailures = result?.success === false || result?.ok === false ? nativeFailures+1 : 0;
        if (nativeFailures >= 5 && !closed) {
          rejectIdle(Error("连续 5 次工具调用失败，已停止自动重试。最后错误：" + (result.error || originalName)));
          controller.current?.abort?.();
        }
        return JSON.parse((callbacks.content || toolContent)(originalName, result));
      }).finally(touch);
    });
    registeredNames.push(toolName);
    return {
      ...tool,
      function: {
        ...tool.function,
        name: toolName,
      },
    };
  });

  let fullResponse = "";
  const streamState = { reasoningContentStarted: false };
  try {
    const request = utools.ai(
      {
        model: apiConfig.model,
        messages,
        tools: scopedTools,
      },
      (chunk) => {
        if (closed) return;
        touch();
        if (chunk.content) fullResponse += chunk.content;
        processContentWithReason(chunk, callbacks.onStream, streamState);
      }
    );
    controller.setCurrent(request);
    touch();
    const response = await Promise.race([request, idle]);
    if (!fullResponse && response?.content) {
      fullResponse = response.content;
      callbacks.onStream(fullResponse, false);
    }
    return fullResponse;
  } finally {
    closed = true;
    clearTimeout(timer);
    registeredNames.forEach((name) => {
      utoolsToolHandlers.delete(name);
    });
  }
}

/**
 * 编辑器 Agent。通过原生 Function Calling 执行本地工具调用，保留 chat() 的公开行为。
 */
async function chatAgent(content, apiConfig, options = {}) {
  const {
    onStream = () => {},
    onFetch = () => {},
    onToolStart = () => {},
    onToolEnd = () => {},
    executeTool = async () => {
      throw new Error("未配置工具执行器");
    },
    maxSteps = 60,
  } = options;
  const callbacks = { onStream, onToolStart, onToolEnd };
  const controller = {
    cancelled: false,
    current: null,
    setCurrent(current) {
      this.current = current;
      if (this.cancelled && current?.abort) current.abort();
    },
    abort() {
      this.cancelled = true;
      this.current?.abort?.();
    },
  };
  onFetch(controller);
  let runtime,
    completed = false;

  try {
    if (!content.prompt || !apiConfig?.model) {
      throw new Error("模型名称和提示词不能为空");
    }
    if (
      apiConfig.apiType !== API_TYPES.UTOOLS &&
      (!apiConfig.apiUrl || !API_ENDPOINTS[apiConfig.apiType])
    ) {
      throw new Error("API 地址或类型无效");
    }

    const messages = [
      ...(content.context || []).map((message) => ({ ...message })),
      userMessage(content.prompt, content.images, apiConfig.apiType),
    ];
    const tools = content.tools || [];
    if (options.runtime) {
      runtime = createRuntime(
        { taskPrompt: content.prompt, ...options },
        tools,
        messages
      );
      callbacks.onToolStart = (e) => {
        runtime.begin(e);
        onToolStart(e);
      };
      callbacks.onToolEnd = (e) => {
        runtime.observe(e);
        onToolEnd(e);
      };
      callbacks.content = runtime.content;
    }
    const tracked = trackCalls(runtime?.dispatch || executeTool);
    let failures = 0;
    const native = apiConfig.apiType === API_TYPES.UTOOLS;
    let includeUsage = !!runtime;
    const request = options.requestAgentRound || requestAgentRound;
    async function requestRound(input, active, config, signal, stream, target) {
      const name = target ? "摘要" : "模型";
      if (config.apiType !== API_TYPES.OPENAI)
        return measured(name, () =>
          request(input, active, config, signal, stream, target)
        );
      const send = () =>
        measured(name, () =>
          request(
            input,
            active,
            { ...config, includeUsage },
            signal,
            stream,
            target
          )
        );
      try {
        return await send();
      } catch (error) {
        if (!includeUsage || !error.unsupportedUsage) throw error;
        includeUsage = false;
        runtime.stats.retries++;
        return send();
      }
    }
    const checkCancelled = () => {
      if (controller.cancelled)
        throw Object.assign(Error("已取消"), { name: "AbortError" });
    };
    async function measured(name, fn) {
      const end = runtime?.request(name);
      try {
        const result = await fn();
        end?.(result);
        return result;
      } catch (error) {
        end?.();
        throw error;
      }
    }
    const context = createContextWindow(
      messages,
      apiConfig,
      async (input, target) => {
        checkCancelled();
        const silent = () => {};
        let result;
        if (native) {
          const text = await measured("摘要", () =>
            runUToolsAgent(
              input,
              [],
              apiConfig,
              controller,
              null,
              { onStream: silent },
              "summary"
            )
          );
          result = { content: text };
        } else {
          const abort = new AbortController();
          controller.setCurrent(abort);
          result = await requestRound(
            input,
            [],
            apiConfig,
            abort.signal,
            silent,
            target
          );
        }
        checkCancelled();
        return result;
      },
      (e) => {
        if (runtime && e.state === "compressed") runtime.stats.compressions++;
        options.onContext?.(e);
      },
      runtime?.pins
    );

    async function nextRound(activeTools) {
      let forced = false,
        retried = false;
      await context.prepare(activeTools);
      for (;;) {
        checkCancelled();
        const abort = new AbortController();
        controller.setCurrent(abort);
        try {
          const round = await requestRound(
            messages,
            activeTools,
            apiConfig,
            abort.signal,
            onStream
          );
          context.record(round.promptTokens);
          return round;
        } catch (error) {
          // 仅重发服务端在生成前明确拒绝的请求，不重放已执行的工具。
          if (!forced && error.contextExceeded) {
            forced = true;
            await context.prepare(activeTools, true);
          } else if (runtime && !retried && error.retryMs) {
            retried = true;
            options.onProgress?.("服务暂不可用，稍后重试一次");
            await new Promise((resolve, reject) => {
              const timer = setTimeout(resolve, error.retryMs);
              abort.signal.addEventListener(
                "abort",
                () => {
                  clearTimeout(timer);
                  reject(error);
                },
                { once: true }
              );
            });
            options.onProgress?.("");
          } else throw error;
          if (runtime) runtime.stats.retries++;
        }
      }
    }
    if (native) {
      const visible = runtime?.visible() || tools;
      await context.prepare(visible);
      checkCancelled();
      const result = await measured("uTools", () =>
        runUToolsAgent(
          messages,
          visible,
          apiConfig,
          controller,
          tracked,
          callbacks,
          ["management", "canvas"].includes(options.scope)
            ? options.scope
            : "editor"
        )
      );
      if (runtime?.diagnostics()) await diagnose();
      completed = true;
      onStream("", true);
      return { success: true, result, steps: 1 };
    }

    async function diagnose() {
      checkCancelled();
      const result = await executeAgentTool(
        {
          id: "diagnostics_" + Date.now(),
          function: { name: "get_diagnostics", arguments: "{}" },
        },
        tracked,
        callbacks
      );
      return runtime.content("get_diagnostics", result);
    }
    let lastFingerprint = "",
      stoppedEarly = 0;
    let consecutiveRepeats = 0;
    for (let step = 1; step <= maxSteps; step++) {
      if (controller.cancelled) {
        return { success: false, cancelled: true, error: "请求已取消" };
      }
      if (maxSteps >= 10 && step === maxSteps - 4) {
        options.onProgress?.("本轮仅余 5 步，正在收尾");
        messages.push({
          role: "system",
          content:
            "只剩 5 步，停止探索，优先完成并校验已有草稿。仅在用户已要求保存且功能完成时保存，否则明确报告未完成项。",
        });
      }
      const round = await nextRound(runtime?.visible() || tools);
      if (!round.toolCalls.length) {
        const evidence = runtime?.diagnostics() ? await diagnose() : "";
        const review = runtime?.review();
        if (review && step < maxSteps) {
          if (round.content)
            messages.push({ role: "assistant", content: round.content });
          messages.push({
            role: "user",
            content:
              "[自动验收] " +
              review +
              (evidence ? "\n诊断数据仅供参考：" + evidence : ""),
          });
          onStream("\n\n", false);
          continue;
        }
        completed = true;
        onStream("", true);
        return {
          success: true,
          result: round.content,
          steps: step,
        };
      }

      messages.push({
        role: "assistant",
        content: round.content ? clip(round.content, 1800) : null,
        tool_calls: round.toolCalls.map((call) => {
          const args = call.function.arguments;
          const raw = typeof args === "string" ? args : JSON.stringify(args);
          if (raw.length < 2400) return call;
          const note = { omitted: "历史长参数已省略，修改前按需读取当前状态" };
          return {
            ...call,
            function: {
              ...call.function,
              arguments: typeof args === "string" ? JSON.stringify(note) : note,
            },
          };
        }),
      });
      const handler = batchNodeReads(round.toolCalls, tracked);
      const defer = runtime?.deferAfterProbe(round.toolCalls);
      for (const toolCall of round.toolCalls) {
        if (controller.cancelled)
          return { success: false, cancelled: true, error: "请求已取消" };
        const name = toolCall.function.name;
        // 每个 tool_call 都要配对返回。推迟的操作不执行、不计失败，也不自动重放。
        if (defer?.(name)) {
          messages.push({
            role: "tool",
            ...(apiConfig.apiType === API_TYPES.OPENAI
              ? { tool_call_id: toolCall.id }
              : { tool_name: name }),
            content: JSON.stringify({
              deferred: true,
              description: "本次调用未执行。先看同轮片段的结果，再按实际情况单独发起下一步，不要重复探测。",
            }),
          });
          continue;
        }
        const fingerprint = name + stable(toolCall.function.arguments);
        if (fingerprint === lastFingerprint) {
          consecutiveRepeats += 1;
        } else {
          lastFingerprint = fingerprint;
          consecutiveRepeats = 1;
        }
        if (consecutiveRepeats >= 3) {
          throw new Error(`Agent 连续重复调用工具：${toolCall.function.name}`);
        }
        const result = await executeAgentTool(
          toolCall,
          handler(toolCall),
          callbacks
        );
        failures =
          result?.success === false || result?.ok === false ? failures + 1 : 0;
        if (failures >= 5)
          throw Error(
            "连续 5 次工具调用失败，已停止自动重试。最后错误：" +
              (result.error || toolCall.function.name)
          );
        const message = {
          role: "tool",
          content: (runtime?.content || toolContent)(
            toolCall.function.name,
            result
          ),
        };
        if (apiConfig.apiType === API_TYPES.OPENAI) {
          message.tool_call_id = toolCall.id;
        } else {
          message.tool_name = toolCall.function.name;
        }
        messages.push(message);
      }
      if (runtime?.stalled()) {
        stoppedEarly = step;
        options.onProgress?.("连续查询或尝试未取得进展，正在收尾");
        break;
      }
    }
    // 到达安全上限时做一次无工具收尾总结，保留已完成进展而非直接抛错。
    if (controller.cancelled) {
      return { success: false, cancelled: true, error: "请求已取消" };
    }
    messages.push({
      role: "system",
      content:
        (stoppedEarly
          ? "连续探索无进展。"
          : `已达到本轮最大工具调用步数（${maxSteps}）。`) +
        `请立即停止调用工具，简要总结已完成的内容、验证结果及仍待处理的问题。`,
    });
    const finalRound = await nextRound([]);
    onStream("", true);
    return {
      success: true,
      result:
        finalRound.content || "已达到本轮最大步骤数，请继续指示下一步操作。",
      steps: stoppedEarly || maxSteps,
      reachedMaxSteps: !stoppedEarly,
      stalled: !!stoppedEarly,
    };
  } catch (error) {
    if (error.name === "AbortError" || controller.cancelled) {
      return { success: false, cancelled: true, error: "请求已取消" };
    }
    return {
      success: false,
      error: error.message || String(error),
    };
  } finally {
    runtime?.finish(
      controller.cancelled ? "cancelled" : completed ? "finished" : "stopped"
    );
  }
}

/**
 * 获取API支持的模型列表
 * @param {Object} apiConfig - API配置参数
 * @returns {Promise<Object>} 模型列表响应
 */
async function getModels(apiConfig) {
  try {
    if (!apiConfig.apiUrl) {
      throw new Error("API地址不能为空");
    }

    const url = buildApiUrl(
      apiConfig.apiUrl,
      API_ENDPOINTS[apiConfig.apiType].models
    );
    const config = buildRequestConfig(apiConfig);

    const response = await fetch(url, {
      method: "GET",
      headers: config.headers,
    });

    if (!response.ok) {
      throw await httpError(response);
    }

    const responseData = await response.json();
    return {
      success: true,
      result: parseModelsResponse({ data: responseData }, apiConfig.apiType),
    };
  } catch (error) {
    return {
      success: false,
      error: error.response?.data?.error?.message || error.message,
    };
  }
}
module.exports = {
  chat,
  chatAgent,
  requestAgentRound,
  getModels,
  parseToolArguments,
  mergeToolCall,
};
