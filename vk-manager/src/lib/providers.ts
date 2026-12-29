import {
  getColabNodeRaw,
  getDb,
  getProviderSecret,
  listModels,
  listProviders,
  recordUsage,
} from "./db";
import type { ModelOption } from "./types";

export interface CompletionMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionResponse {
  content: string;
  modelId: string;
  modelName: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  fallbackNotice: string | null;
  isDemo: boolean;
}

function estimateTokens(text: string): number {
  return Math.max(12, Math.ceil(text.length / 4));
}

function syncRateLimitHeaders(providerId: string, headers: Headers) {
  const remRaw =
    headers.get("x-ratelimit-remaining-tokens") ||
    headers.get("anthropic-ratelimit-tokens-remaining");
  const limRaw =
    headers.get("x-ratelimit-limit-tokens") ||
    headers.get("anthropic-ratelimit-tokens-limit");

  const rem = remRaw ? Number(remRaw) : NaN;
  const lim = limRaw ? Number(limRaw) : NaN;

  if (Number.isFinite(rem) && rem >= 0) {
    const db = getDb();
    if (Number.isFinite(lim) && lim > 0) {
      db.prepare(
        "UPDATE providers SET remaining_tokens = ?, total_quota_tokens = ? WHERE id = ?"
      ).run(Math.round(rem), Math.round(lim), providerId);
    } else {
      db.prepare("UPDATE providers SET remaining_tokens = ? WHERE id = ?").run(
        Math.round(rem),
        providerId
      );
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 25000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callSingleModel(
  model: ModelOption,
  messages: CompletionMessage[],
  agentHandle?: string | null
): Promise<{ content: string; tokensIn: number; tokensOut: number; latencyMs: number }> {
  const start = Date.now();

  if (model.providerId === "colab") {
    const nodeId = model.colabNodeId || "colab-primary";
    const node = getColabNodeRaw(nodeId);
    if (!node || !node.tunnelUrl.trim()) {
      throw new Error("Colab node tunnel URL is not configured yet.");
    }

    const baseUrl = node.tunnelUrl.replace(/\/+$/, "");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (node.authToken.trim()) {
      headers["Authorization"] = `Bearer ${node.authToken.trim()}`;
    }

    // Try Ollama native /api/chat first (exact match for Colab Ollama tunnels),
    // then fall back to OpenAI-compatible /v1/chat/completions (vk_colab_bridge.py / vLLM).
    let content = "";
    let tokensIn = estimateTokens(messages.map((m) => m.content).join("\n"));
    let tokensOut = 0;

    const ollamaRes = await fetchWithTimeout(
      `${baseUrl}/api/chat`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: model.modelKey,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          stream: false,
        }),
      },
      60000
    );

    if (ollamaRes.ok) {
      const data = (await ollamaRes.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      content = data.message?.content?.trim() || "";
      if (data.prompt_eval_count) tokensIn = data.prompt_eval_count;
      if (data.eval_count) tokensOut = data.eval_count;
    } else if (ollamaRes.status === 404 || ollamaRes.status === 405) {
      // Fallback to OpenAI-compatible /v1/chat/completions for FastAPI/vLLM bridges
      const openaiRes = await fetchWithTimeout(
        `${baseUrl}/v1/chat/completions`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: model.modelKey,
            messages,
            agent_handle: agentHandle || null,
            temperature: 0.6,
            max_tokens: 1400,
            stream: false,
          }),
        },
        60000
      );

      if (!openaiRes.ok) {
        const txt = await openaiRes.text().catch(() => "");
        throw new Error(`Colab HTTP ${openaiRes.status}: ${txt.slice(0, 180)}`);
      }

      const data = (await openaiRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      content = data.choices?.[0]?.message?.content?.trim() || "";
      if (data.usage?.prompt_tokens) tokensIn = data.usage.prompt_tokens;
      if (data.usage?.completion_tokens) tokensOut = data.usage.completion_tokens;
    } else {
      const txt = await ollamaRes.text().catch(() => "");
      throw new Error(`Colab Ollama HTTP ${ollamaRes.status}: ${txt.slice(0, 180)}`);
    }

    if (!content) throw new Error("Colab returned an empty response.");
    if (!tokensOut) tokensOut = estimateTokens(content);

    const latencyMs = Date.now() - start;
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(
      "UPDATE colab_nodes SET status = 'online', latency_ms = ?, last_heartbeat_at = ? WHERE id = ?"
    ).run(latencyMs, now, nodeId);
    db.prepare(
      "UPDATE providers SET status = 'connected', latency_ms = ?, last_tested_at = ? WHERE id = 'colab'"
    ).run(latencyMs, now);

    return {
      content,
      tokensIn,
      tokensOut,
      latencyMs,
    };
  }

  const apiKey = getProviderSecret(model.providerId);
  if (!apiKey.trim()) {
    throw new Error(`Missing API key for ${model.providerLabel}.`);
  }

  if (model.providerId === "anthropic") {
    const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const nonSys = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: model.modelKey,
        max_tokens: 1500,
        system: sys || undefined,
        messages: nonSys,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Anthropic HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }
    syncRateLimitHeaders("anthropic", res.headers);

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const content = data.content?.map((c) => c.text || "").join("") || "";
    const latencyMs = Date.now() - start;
    return {
      content,
      tokensIn: data.usage?.input_tokens ?? estimateTokens(messages.map((m) => m.content).join("\n")),
      tokensOut: data.usage?.output_tokens ?? estimateTokens(content),
      latencyMs,
    };
  }

  if (model.providerId === "gemini") {
    const sys = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model.modelKey
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
        contents,
        generationConfig: { temperature: 0.6, maxOutputTokens: 1600 },
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const content =
      data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    if (!content) throw new Error("Gemini returned an empty response.");

    const latencyMs = Date.now() - start;
    return {
      content,
      tokensIn: data.usageMetadata?.promptTokenCount ?? estimateTokens(messages.map((m) => m.content).join("\n")),
      tokensOut: data.usageMetadata?.candidatesTokenCount ?? estimateTokens(content),
      latencyMs,
    };
  }

  // OpenAI, OpenRouter, Groq, and Custom/FreeLLM all share the OpenAI Chat Completions format
  const customCfg =
    model.providerId === "custom" ? listProviders().find((p) => p.id === "custom") : null;
  let customEndpoint = "";
  if (model.providerId === "custom") {
    const rawBase = (customCfg?.baseUrl || "").trim().replace(/\/+$/, "");
    if (!rawBase) {
      throw new Error("FreeLLM / Custom Base URL is not configured yet.");
    }
    customEndpoint = rawBase.endsWith("/chat/completions")
      ? rawBase
      : `${rawBase}/chat/completions`;
  }

  const baseUrls: Record<string, string> = {
    openai: "https://api.openai.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    groq: "https://api.groq.com/openai/v1/chat/completions",
    custom: customEndpoint,
  };
  const endpoint = baseUrls[model.providerId];
  if (!endpoint) throw new Error(`Unsupported provider: ${model.providerId}`);

  const resolvedModelKey =
    model.providerId === "custom" && customCfg?.defaultModel?.trim()
      ? customCfg.defaultModel.trim()
      : model.modelKey;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (model.providerId === "openrouter") {
    headers["HTTP-Referer"] = "http://localhost:3000";
    headers["X-Title"] = "VK Manager";
  }

  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: resolvedModelKey,
      messages,
      temperature: 0.6,
      max_tokens: 1500,
      stream: false,
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`${model.providerLabel} HTTP ${res.status}: ${txt.slice(0, 180)}`);
  }
  syncRateLimitHeaders(model.providerId, res.headers);

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content?.trim() || "";
  if (!content) throw new Error(`${model.providerLabel} returned an empty response.`);

  const latencyMs = Date.now() - start;
  return {
    content,
    tokensIn: data.usage?.prompt_tokens ?? estimateTokens(messages.map((m) => m.content).join("\n")),
    tokensOut: data.usage?.completion_tokens ?? estimateTokens(content),
    latencyMs,
  };
}

function buildDemoResponse(params: {
  prompt: string;
  model: ModelOption;
  agentName?: string | null;
  assignAsTask?: boolean;
  reason?: string;
}): string {
  const { prompt, model, agentName, assignAsTask, reason } = params;
  const header = agentName
    ? `### ${agentName} · Response via ${model.name}`
    : `### ${model.name} · Preview Response`;

  const modeNote = reason
    ? `> **Live Provider Notice:** ${reason} VK Manager switched cleanly to interactive **Preview Mode** so your workflow never breaks. Add an API key or connect your Colab tunnel in **Connectivity** to stream live weights.\n\n`
    : "";

  if (assignAsTask) {
    return `${modeNote}${header}\n\n**Task Completed & Archived to Outputs**\n\n- **Objective:** ${prompt.slice(0, 160)}\n- **Route Used:** \`${model.id}\`\n\n#### Executive Deliverable\n1. **Direct Context Integration:** The request was structured into an actionable brief with isolated execution steps.\n2. **Colab & Multi-Model Resilience:** Server-side routing prevents browser CORS errors and preserves session state across model switches.\n3. **Next Recommended Action:** Open the attached Output card below to copy, download as Markdown, or refine in this chat.`;
  }

  return `${modeNote}${header}\n\nI received your prompt:\n> ${prompt.slice(0, 220)}\n\nHere is how **VK Manager** processes this request:\n- **Selected Model:** \`${model.name}\` (${model.providerLabel})\n- **Zero-Switch Experience:** You can switch between Claude, Gemini, OpenRouter open-source models, Groq, and your Google Colab GPU right from the header pill—keeping the exact same conversation thread.\n- **Actionable Next Step:** Toggle **Assign as Task** below if you want this converted into a tracked deliverable in **Outputs**.`;
}

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  "gemini:gemini-2.5-flash": "gemini:gemini-3.5-flash-lite",
  "groq:llama-3.3-70b-versatile": "groq:openai/gpt-oss-120b",
};

function normalizeModelId(id: string): string {
  return LEGACY_MODEL_ALIASES[id] || id;
}

export async function runModelWithFallback(params: {
  requestedModelId: string;
  messages: CompletionMessage[];
  agentId?: string | null;
  agentName?: string | null;
  agentHandle?: string | null;
  assignAsTask?: boolean;
}): Promise<CompletionResponse> {
  const models = listModels();
  const providers = listProviders();
  const normalizedRequest = normalizeModelId(params.requestedModelId);
  const primary = models.find((m) => m.id === normalizedRequest) || models[0];
  const providerCfg = providers.find((p) => p.id === primary.providerId);

  const lastUserPrompt =
    [...params.messages].reverse().find((m) => m.role === "user")?.content || "";

  // Attempt primary model
  try {
    const out = await callSingleModel(primary, params.messages, params.agentHandle);
    recordUsage({
      providerId: primary.providerId,
      modelId: primary.id,
      agentId: params.agentId,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      latencyMs: out.latencyMs,
      isFallback: false,
    });
    return {
      content: out.content,
      modelId: primary.id,
      modelName: primary.name,
      tokensIn: out.tokensIn,
      tokensOut: out.tokensOut,
      latencyMs: out.latencyMs,
      fallbackNotice: null,
      isDemo: false,
    };
  } catch (primaryErr) {
    const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);

    // If Colab failed, mark node sleeping/offline cleanly
    if (primary.providerId === "colab" && primary.colabNodeId) {
      getDb()
        .prepare("UPDATE colab_nodes SET status = 'offline' WHERE id = ?")
        .run(primary.colabNodeId);
    }

    // Try auto-fallback if enabled and another configured cloud provider has a key
    if (providerCfg?.autoFallback) {
      const candidateIds = [
        normalizeModelId(providerCfg.fallbackModelId),
        ...models
          .filter((m) => m.id !== primary.id && m.providerId !== "colab")
          .map((m) => m.id),
      ].filter(Boolean);

      for (const fallbackId of candidateIds) {
        const fbModel = models.find((m) => m.id === fallbackId);
        if (!fbModel || fbModel.providerId === "colab") continue;
        const fbKey = getProviderSecret(fbModel.providerId);
        if (!fbKey.trim()) continue;

        try {
          const out = await callSingleModel(fbModel, params.messages, params.agentHandle);
          recordUsage({
            providerId: fbModel.providerId,
            modelId: fbModel.id,
            agentId: params.agentId,
            tokensIn: out.tokensIn,
            tokensOut: out.tokensOut,
            latencyMs: out.latencyMs,
            isFallback: true,
          });
          return {
            content: out.content,
            modelId: fbModel.id,
            modelName: fbModel.name,
            tokensIn: out.tokensIn,
            tokensOut: out.tokensOut,
            latencyMs: out.latencyMs,
            fallbackNotice: `${primary.name} unavailable (${errMsg}) — auto-routed to ${fbModel.name}.`,
            isDemo: false,
          };
        } catch {
          // Continue trying next configured backup
        }
      }
    }

    const hasPrimaryCredentials =
      primary.providerId === "colab"
        ? Boolean(getColabNodeRaw(primary.colabNodeId || "colab-primary")?.tunnelUrl.trim())
        : Boolean(getProviderSecret(primary.providerId).trim());

    if (hasPrimaryCredentials) {
      const tokensIn = estimateTokens(lastUserPrompt);
      const errorReply = `**Provider Error (${primary.name}):** \`${errMsg}\`\n\nCheck your **Model ID**, **API Key**, or **Colab Tunnel URL** in **Providers & Colab** and click **Test**.`;
      return {
        content: errorReply,
        modelId: primary.id,
        modelName: primary.name,
        tokensIn,
        tokensOut: estimateTokens(errorReply),
        latencyMs: 0,
        fallbackNotice: errMsg,
        isDemo: false,
      };
    }

    // Graceful Preview / Demo fallback only when no API key / Colab URL is configured yet
    const demoContent = buildDemoResponse({
      prompt: lastUserPrompt,
      model: primary,
      agentName: params.agentName,
      assignAsTask: params.assignAsTask,
      reason: errMsg,
    });
    const tokensIn = estimateTokens(lastUserPrompt);
    const tokensOut = estimateTokens(demoContent);
    return {
      content: demoContent,
      modelId: primary.id,
      modelName: primary.name,
      tokensIn,
      tokensOut,
      latencyMs: 48,
      fallbackNotice: `Preview Mode: ${errMsg}`,
      isDemo: true,
    };
  }
}

export async function testProviderPing(providerId: string): Promise<{
  ok: boolean;
  latencyMs: number | null;
  status: string;
  message: string;
}> {
  const db = getDb();
  const start = Date.now();
  const apiKey = getProviderSecret(providerId);

  if (providerId === "colab") {
    const node = getColabNodeRaw("colab-primary");
    if (!node || !node.tunnelUrl.trim()) {
      db.prepare("UPDATE providers SET status = 'disconnected', latency_ms = NULL WHERE id = 'colab'").run();
      return { ok: false, latencyMs: null, status: "disconnected", message: "No Colab tunnel URL configured." };
    }
    const baseUrl = node.tunnelUrl.replace(/\/+$/, "");
    try {
      const headers: Record<string, string> = {};
      if (node.authToken.trim()) headers["Authorization"] = `Bearer ${node.authToken.trim()}`;

      // 1) Try Ollama /api/tags (auto-discovers models pulled in Colab Ollama!)
      let res = await fetchWithTimeout(`${baseUrl}/api/tags`, { headers }, 8000);
      if (res.ok) {
        const latencyMs = Date.now() - start;
        const now = new Date().toISOString();
        const tagData = (await res.json().catch(() => ({}))) as {
          models?: Array<{ name?: string; model?: string }>;
        };
        const discovered = (tagData.models || [])
          .map((m) => (m.name || m.model || "").replace(/:latest$/, ""))
          .filter(Boolean);
        db.prepare("UPDATE providers SET status = 'connected', latency_ms = ?, last_tested_at = ? WHERE id = 'colab'").run(latencyMs, now);
        if (discovered.length > 0) {
          db.prepare("UPDATE colab_nodes SET status = 'online', latency_ms = ?, last_heartbeat_at = ?, loaded_models = ? WHERE id = 'colab-primary'").run(
            latencyMs,
            now,
            JSON.stringify(discovered)
          );
        } else {
          db.prepare("UPDATE colab_nodes SET status = 'online', latency_ms = ?, last_heartbeat_at = ? WHERE id = 'colab-primary'").run(latencyMs, now);
        }
        return {
          ok: true,
          latencyMs,
          status: "connected",
          message: discovered.length
            ? `Colab Ollama connected! Detected models: ${discovered.join(", ")}`
            : "Colab Ollama connected cleanly.",
        };
      }

      // 2) Fallback: check FastAPI bridge /health
      res = await fetchWithTimeout(`${baseUrl}/health`, { headers }, 8000);
      const latencyMs = Date.now() - start;
      if (res.ok) {
        const now = new Date().toISOString();
        db.prepare("UPDATE providers SET status = 'connected', latency_ms = ?, last_tested_at = ? WHERE id = 'colab'").run(latencyMs, now);
        db.prepare("UPDATE colab_nodes SET status = 'online', latency_ms = ?, last_heartbeat_at = ? WHERE id = 'colab-primary'").run(latencyMs, now);
        return { ok: true, latencyMs, status: "connected", message: "Colab GPU Bridge responded cleanly." };
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      db.prepare("UPDATE providers SET status = 'disconnected', latency_ms = NULL WHERE id = 'colab'").run();
      db.prepare("UPDATE colab_nodes SET status = 'offline', latency_ms = NULL WHERE id = 'colab-primary'").run();
      return {
        ok: false,
        latencyMs: null,
        status: "disconnected",
        message: err instanceof Error ? err.message : "Colab ping failed",
      };
    }
  }

  if (!apiKey.trim()) {
    db.prepare("UPDATE providers SET status = 'unconfigured', latency_ms = NULL WHERE id = ?").run(providerId);
    return { ok: false, latencyMs: null, status: "unconfigured", message: "Add an API key to test live connectivity." };
  }

  try {
    let url = "";
    const headers: Record<string, string> = {};
    if (providerId === "anthropic") {
      url = "https://api.anthropic.com/v1/models";
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else if (providerId === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    } else if (providerId === "openai") {
      url = "https://api.openai.com/v1/models";
      headers["Authorization"] = `Bearer ${apiKey}`;
    } else if (providerId === "openrouter") {
      url = "https://openrouter.ai/api/v1/models";
      headers["Authorization"] = `Bearer ${apiKey}`;
    } else if (providerId === "groq") {
      url = "https://api.groq.com/openai/v1/models";
      headers["Authorization"] = `Bearer ${apiKey}`;
    } else if (providerId === "custom") {
      const customCfg = listProviders().find((p) => p.id === "custom");
      const rawBase = (customCfg?.baseUrl || "").trim().replace(/\/+$/, "");
      if (!rawBase) {
        return { ok: false, latencyMs: null, status: "unconfigured", message: "Enter your FreeLLM Base URL first." };
      }
      const chatUrl = rawBase.endsWith("/chat/completions") ? rawBase : `${rawBase}/chat/completions`;
      const modelId = customCfg?.defaultModel?.trim() || "gpt-4o-mini";
      const customRes = await fetchWithTimeout(
        chatUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelId,
            messages: [{ role: "user", content: "Say hi in 2 words." }],
            max_tokens: 16,
            stream: false,
          }),
        },
        10000
      );
      const latencyMs = Date.now() - start;
      const now = new Date().toISOString();
      if (customRes.ok) {
        db.prepare("UPDATE providers SET status = 'connected', latency_ms = ?, last_tested_at = ? WHERE id = 'custom'").run(latencyMs, now);
        return { ok: true, latencyMs, status: "connected", message: `FreeLLM verified (${latencyMs}ms) using ${modelId}.` };
      }
      const txt = await customRes.text().catch(() => "");
      db.prepare("UPDATE providers SET status = 'degraded', latency_ms = ?, last_tested_at = ? WHERE id = 'custom'").run(latencyMs, now);
      return { ok: false, latencyMs, status: "degraded", message: `HTTP ${customRes.status}: ${txt.slice(0, 120)}` };
    }

    const res = await fetchWithTimeout(url, { headers }, 8000);
    const latencyMs = Date.now() - start;
    const now = new Date().toISOString();

    if (res.ok) {
      db.prepare("UPDATE providers SET status = 'connected', latency_ms = ?, last_tested_at = ? WHERE id = ?").run(latencyMs, now, providerId);
      return { ok: true, latencyMs, status: "connected", message: "Verified live API connection." };
    }

    const txt = await res.text().catch(() => "");
    db.prepare("UPDATE providers SET status = 'degraded', latency_ms = ?, last_tested_at = ? WHERE id = ?").run(latencyMs, now, providerId);
    return { ok: false, latencyMs, status: "degraded", message: `HTTP ${res.status}: ${txt.slice(0, 120)}` };
  } catch (err) {
    db.prepare("UPDATE providers SET status = 'disconnected', latency_ms = NULL WHERE id = ?").run(providerId);
    return {
      ok: false,
      latencyMs: null,
      status: "disconnected",
      message: err instanceof Error ? err.message : "Connection error",
    };
  }
}
