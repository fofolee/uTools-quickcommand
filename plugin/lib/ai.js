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

// 构建API URL
function buildApiUrl(baseUrl, endpoint) {
  if (!baseUrl.endsWith(endpoint)) {
    return baseUrl.replace(/\/?$/, endpoint);
  }
  return baseUrl;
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
  const { prompt, role, context = [] } = content;
  const rolePrompt = ROLE_PROMPTS[role] || role;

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
    {
      role: "user",
      content: prompt,
    },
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
async function chat(content, apiConfig, options = {}) {
  try {
    const {
      showProcessBar = true,
      onStream = () => {},
      onFetch = () => {},
    } = options;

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

    let controller;

    // 显示进度条
    const processBar = showProcessBar
      ? await quickcommand.showProcessBar({
          text: "AI思考中...",
          onClose: () => {
            if (typeof controller !== "undefined") {
              controller.abort();
            }
          },
        })
      : null;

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
        const messages = buildRequestData(content, apiConfig).messages;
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

    const url = buildApiUrl(
      apiConfig.apiUrl,
      API_ENDPOINTS[apiConfig.apiType].chat
    );
    const config = buildRequestConfig(apiConfig);
    const requestData = buildRequestData(content, apiConfig);

    const response = await fetch(url, {
      method: "POST",
      headers: config.headers,
      body: JSON.stringify(requestData),
      signal: controller.signal,
    });

    if (!response.ok) {
      processBar?.close();
      throw new Error(`HTTP error! status: ${response.status}`);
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
  }
}

function parseTextAgentResponse(content) {
  const text = String(content || "").trim();
  const actionPattern =
    /<quickcommand-action>([\s\S]*?)<\/quickcommand-action>/g;
  const finalPattern =
    /<quickcommand-final>([\s\S]*?)<\/quickcommand-final>/g;
  const actionMatches = [...text.matchAll(actionPattern)];
  const finalMatches = [...text.matchAll(finalPattern)];
  const markerCount = actionMatches.length + finalMatches.length;

  if (markerCount > 1) {
    return {
      type: "invalid",
      error: "每轮只能返回一个操作或最终结果标签",
    };
  }
  if (actionMatches.length === 1) {
    if (text.replace(actionMatches[0][0], "").trim()) {
      return {
        type: "invalid",
        error: "操作标签外不能包含其他文字",
      };
    }
    try {
      const action = JSON.parse(actionMatches[0][1].trim());
      if (!action || typeof action !== "object" || Array.isArray(action)) {
        throw new Error("操作内容必须是 JSON 对象");
      }
      if (typeof action.name !== "string" || !action.name) {
        throw new Error("操作 name 不能为空");
      }
      const args = action.arguments ?? {};
      if (!args || typeof args !== "object" || Array.isArray(args)) {
        throw new Error("操作 arguments 必须是 JSON 对象");
      }
      return {
        type: "action",
        name: action.name,
        arguments: args,
      };
    } catch (error) {
      return {
        type: "invalid",
        error: `操作 JSON 无效：${error.message}`,
      };
    }
  }
  if (finalMatches.length === 1) {
    if (text.replace(finalMatches[0][0], "").trim()) {
      return {
        type: "invalid",
        error: "最终结果标签外不能包含其他文字",
      };
    }
    return {
      type: "final",
      content: finalMatches[0][1].trim(),
    };
  }
  if (
    text.includes("<quickcommand-action") ||
    text.includes("<quickcommand-final")
  ) {
    return {
      type: "invalid",
      error: "操作协议标签不完整",
    };
  }
  if (!text) {
    return {
      type: "invalid",
      error: "模型返回了空内容",
    };
  }
  return {
    type: "final",
    content: text,
    fallback: true,
  };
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

async function requestOpenAIAgentRound(
  messages,
  apiConfig,
  signal,
  onStream
) {
  const url = buildApiUrl(
    apiConfig.apiUrl,
    API_ENDPOINTS[API_TYPES.OPENAI].chat
  );
  const config = buildRequestConfig(apiConfig);
  const response = await fetch(url, {
    method: "POST",
    headers: config.headers,
    body: JSON.stringify({
      model: apiConfig.model,
      messages,
      stream: true,
    }),
    signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const stream = createAgentStreamHandler(onStream);
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.replace(/^data:[ ]*/, "");
        if (!data || data === "[DONE]") continue;
        const delta = JSON.parse(data).choices?.[0]?.delta;
        if (!delta) continue;
        stream.push(delta);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return {
    content: stream.getContent(),
  };
}

async function requestOllamaAgentRound(
  messages,
  apiConfig,
  signal,
  onStream
) {
  const url = buildApiUrl(
    apiConfig.apiUrl,
    API_ENDPOINTS[API_TYPES.OLLAMA].chat
  );
  const response = await fetch(url, {
    method: "POST",
    headers: buildRequestConfig(apiConfig).headers,
    body: JSON.stringify({
      model: apiConfig.model,
      messages,
      stream: true,
    }),
    signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const stream = createAgentStreamHandler(onStream);
  let buffer = "";
  const consumeLine = (line) => {
    if (!line.trim()) return;
    const message = JSON.parse(line).message;
    if (!message) return;
    stream.push(message);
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
    content: stream.getContent(),
  };
}

async function executeAgentAction(name, args, id, executeAction, callbacks) {
  callbacks.onToolStart({ id, name, args });
  try {
    const result = await executeAction(name, args);
    const success = result?.success !== false;
    callbacks.onToolEnd({
      id,
      name,
      args,
      result,
      success,
    });
    return { result, success };
  } catch (error) {
    const result = {
      success: false,
      error: error.message || String(error),
    };
    callbacks.onToolEnd({
      id,
      name,
      args,
      result,
      success: false,
    });
    return { result, success: false };
  }
}

async function runUToolsAgent(
  messages,
  apiConfig,
  controller,
  callbacks
) {
  let fullResponse = "";
  const streamState = { reasoningContentStarted: false };
  const request = utools.ai(
    {
      model: apiConfig.model,
      messages,
    },
    (chunk) => {
      if (chunk.content) fullResponse += chunk.content;
      processContentWithReason(chunk, callbacks.onStream, streamState);
    }
  );
  controller.setCurrent(request);
  await request;
  return fullResponse;
}

/**
 * 编辑器 Agent。通过普通聊天文本协议执行本地操作，不依赖模型工具调用。
 */
async function chatAgent(content, apiConfig, options = {}) {
  const {
    onStream = () => {},
    onFetch = () => {},
    onToolStart = () => {},
    onToolEnd = () => {},
    executeAction = async () => {
      throw new Error("未配置操作执行器");
    },
    maxSteps = 8,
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
      { role: "user", content: content.prompt },
    ];
    const repeatedCalls = new Map();
    for (let step = 1; step <= maxSteps; step++) {
      if (controller.cancelled) {
        return { success: false, cancelled: true, error: "请求已取消" };
      }
      let round;
      if (apiConfig.apiType === API_TYPES.UTOOLS) {
        round = {
          content: await runUToolsAgent(messages, apiConfig, controller, {
            onStream: () => {},
          }),
        };
      } else {
        const abortController = new AbortController();
        controller.setCurrent(abortController);
        const requestRound =
          apiConfig.apiType === API_TYPES.OPENAI
            ? requestOpenAIAgentRound
            : requestOllamaAgentRound;
        round = await requestRound(
          messages,
          apiConfig,
          abortController.signal,
          () => {}
        );
      }

      const parsed = parseTextAgentResponse(round.content);
      if (parsed.type === "final") {
        onStream(parsed.content, false);
        onStream("", true);
        return {
          success: true,
          result: parsed.content,
          steps: step,
          fallback: parsed.fallback,
        };
      }

      messages.push({
        role: "assistant",
        content: round.content || "",
      });
      if (parsed.type === "invalid") {
        messages.push({
          role: "user",
          content: `<quickcommand-protocol-error>${JSON.stringify({
            error: parsed.error,
          })}</quickcommand-protocol-error>\n请严格按操作协议重新输出一个完整标签，不要添加其他文字。`,
        });
        continue;
      }

      const fingerprint = `${parsed.name}:${JSON.stringify(parsed.arguments)}`;
      const repeats = (repeatedCalls.get(fingerprint) || 0) + 1;
      repeatedCalls.set(fingerprint, repeats);
      if (repeats > 2) {
        throw new Error(`Agent 重复请求操作：${parsed.name}`);
      }
      const id = `action_${step}_${Date.now()}`;
      const execution = await executeAgentAction(
        parsed.name,
        parsed.arguments,
        id,
        executeAction,
        callbacks
      );
      messages.push({
        role: "user",
        content: `<quickcommand-action-result>${JSON.stringify({
          name: parsed.name,
          success: execution.success,
          result: execution.result,
        })}</quickcommand-action-result>\n请根据结果继续操作；完成后返回 quickcommand-final 标签。`,
      });
    }
    throw new Error(`Agent 已达到最大步骤数（${maxSteps}）`);
  } catch (error) {
    if (error.name === "AbortError" || controller.cancelled) {
      return { success: false, cancelled: true, error: "请求已取消" };
    }
    return {
      success: false,
      error: error.message || String(error),
    };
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
      throw new Error(`HTTP error! status: ${response.status}`);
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
  getModels,
  parseTextAgentResponse,
};
