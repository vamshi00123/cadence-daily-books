import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  Agent,
  AgentTask,
  BootstrapPayload,
  ChatMessage,
  ColabNode,
  ModelOption,
  OutputDeliverable,
  ProviderConfig,
  ProviderId,
  Thread,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "vk-manager.db");

let dbInstance: DatabaseSync | null = null;

function maskSecret(value: string | null | undefined): string {
  if (!value || !value.trim()) return "";
  const trimmed = value.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      auto_fallback INTEGER NOT NULL DEFAULT 1,
      fallback_model_id TEXT NOT NULL DEFAULT '',
      default_model TEXT NOT NULL DEFAULT '',
      latency_ms INTEGER,
      status TEXT NOT NULL DEFAULT 'unconfigured',
      remaining_tokens INTEGER NOT NULL DEFAULT 1000000,
      total_quota_tokens INTEGER NOT NULL DEFAULT 1000000,
      used_tokens INTEGER NOT NULL DEFAULT 0,
      last_tested_at TEXT
    );

    CREATE TABLE IF NOT EXISTS colab_nodes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tunnel_url TEXT NOT NULL DEFAULT '',
      auth_token TEXT NOT NULL DEFAULT '',
      gpu_name TEXT NOT NULL DEFAULT 'T4 16GB',
      vram_gb INTEGER NOT NULL DEFAULT 16,
      loaded_models TEXT NOT NULL DEFAULT '[]',
      loaded_agents TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'offline',
      latency_ms INTEGER,
      last_heartbeat_at TEXT,
      active_jobs INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      preferred_model_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'idle',
      daily_token_cap INTEGER NOT NULL DEFAULT 150000,
      tokens_used_today INTEGER NOT NULL DEFAULT 0,
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      avg_turnaround_sec INTEGER NOT NULL DEFAULT 18,
      pending_approval_json TEXT
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      active_model_id TEXT NOT NULL,
      active_agent_id TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model_id TEXT,
      model_name TEXT,
      agent_id TEXT,
      agent_name TEXT,
      tokens_used INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      output_id TEXT,
      task_id TEXT,
      fallback_notice TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      compare_partner_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      model_id TEXT NOT NULL,
      status TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      step_label TEXT NOT NULL DEFAULT 'Queued',
      output_id TEXT,
      colab_node_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outputs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      model_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ready',
      content TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      model_id TEXT NOT NULL,
      agent_id TEXT,
      tokens_in INTEGER NOT NULL DEFAULT 0,
      tokens_out INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      is_fallback INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  seedIfEmpty(db);
  ensureMigrations(db);
  dbInstance = db;
  return db;
}

function ensureMigrations(db: DatabaseSync) {
  const cols = db.prepare("PRAGMA table_info(providers)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "default_model")) {
    db.exec("ALTER TABLE providers ADD COLUMN default_model TEXT NOT NULL DEFAULT ''");
  }
  const hasCustom = db.prepare("SELECT id FROM providers WHERE id = 'custom'").get();
  if (!hasCustom) {
    db.prepare(`
      INSERT INTO providers (id, name, kind, base_url, api_key, enabled, auto_fallback, fallback_model_id, default_model, latency_ms, status, remaining_tokens, total_quota_tokens, used_tokens, last_tested_at)
      VALUES ('custom', 'FreeLLM / Custom OpenAI', 'cloud', '', '', 1, 1, 'colab:colab-primary:llama3.2', '', NULL, 'unconfigured', 1000000, 1000000, 0, NULL)
    `).run();
  }

  // Migrate outdated Gemini / Groq model IDs in existing local databases
  db.exec(`
    UPDATE providers SET fallback_model_id = 'gemini:gemini-3.5-flash-lite' WHERE fallback_model_id = 'gemini:gemini-2.5-flash';
    UPDATE providers SET fallback_model_id = 'groq:openai/gpt-oss-120b' WHERE fallback_model_id = 'groq:llama-3.3-70b-versatile';
    UPDATE agents SET preferred_model_id = 'gemini:gemini-3.5-flash-lite' WHERE preferred_model_id = 'gemini:gemini-2.5-flash';
    UPDATE agents SET preferred_model_id = 'groq:openai/gpt-oss-120b' WHERE preferred_model_id = 'groq:llama-3.3-70b-versatile';
    UPDATE threads SET active_model_id = 'gemini:gemini-3.5-flash-lite' WHERE active_model_id = 'gemini:gemini-2.5-flash';
    UPDATE threads SET active_model_id = 'groq:openai/gpt-oss-120b' WHERE active_model_id = 'groq:llama-3.3-70b-versatile';
    UPDATE tasks SET model_id = 'gemini:gemini-3.5-flash-lite' WHERE model_id = 'gemini:gemini-2.5-flash';
    UPDATE tasks SET model_id = 'groq:openai/gpt-oss-120b' WHERE model_id = 'groq:llama-3.3-70b-versatile';
    UPDATE outputs SET model_name = 'Gemini 3.5 Flash-Lite' WHERE model_name = 'Gemini 2.5 Flash';
  `);

  // Wipe fake seed usage rows once so token counters reflect ONLY real API usage from configured keys
  db.exec(`
    DELETE FROM usage_logs WHERE id IN ('u-1','u-2','u-3','u-4','u-5','u-6','u-7');
    UPDATE providers
    SET used_tokens = COALESCE((SELECT SUM(tokens_in + tokens_out) FROM usage_logs WHERE provider_id = providers.id), 0);
    UPDATE providers
    SET remaining_tokens = MAX(0, total_quota_tokens - used_tokens);
  `);

  // Ensure every agent has its own individual dedicated conversation thread
  const agentRows = db.prepare("SELECT id FROM agents").all() as Array<{ id: string }>;
  for (const a of agentRows) {
    getOrCreateAgentThreadWithDb(db, a.id);
  }
}

function seedIfEmpty(db: DatabaseSync) {
  const row = db.prepare("SELECT COUNT(*) as c FROM providers").get() as { c: number };
  if (row.c > 0) return;

  const envKeys: Record<string, string> = {
    anthropic: process.env.ANTHROPIC_API_KEY || "",
    gemini: process.env.GEMINI_API_KEY || "",
    openai: process.env.OPENAI_API_KEY || "",
    openrouter: process.env.OPENROUTER_API_KEY || "",
    groq: process.env.GROQ_API_KEY || "",
  };

  const insertProvider = db.prepare(`
    INSERT INTO providers (id, name, kind, base_url, api_key, enabled, auto_fallback, fallback_model_id, latency_ms, status, remaining_tokens, total_quota_tokens, used_tokens, last_tested_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  const providersSeed: Array<[string, string, string, string, string, number, number, string, number | null, string, number, number, number, string | null]> = [
    ["anthropic", "Anthropic Claude", "cloud", "https://api.anthropic.com/v1", envKeys.anthropic, 1, 1, "gemini:gemini-3.5-flash-lite", envKeys.anthropic ? 280 : null, envKeys.anthropic ? "connected" : "unconfigured", 1000000, 1000000, 0, envKeys.anthropic ? now : null],
    ["gemini", "Google Gemini", "cloud", "https://generativelanguage.googleapis.com/v1beta", envKeys.gemini, 1, 1, "groq:openai/gpt-oss-120b", envKeys.gemini ? 210 : null, envKeys.gemini ? "connected" : "unconfigured", 1000000, 1000000, 0, envKeys.gemini ? now : null],
    ["openai", "OpenAI", "cloud", "https://api.openai.com/v1", envKeys.openai, 1, 1, "anthropic:claude-sonnet-4-20250514", envKeys.openai ? 260 : null, envKeys.openai ? "connected" : "unconfigured", 1000000, 1000000, 0, envKeys.openai ? now : null],
    ["openrouter", "OpenRouter (All OSS & Cloud)", "cloud", "https://openrouter.ai/api/v1", envKeys.openrouter, 1, 1, "groq:openai/gpt-oss-120b", envKeys.openrouter ? 320 : null, envKeys.openrouter ? "connected" : "unconfigured", 1000000, 1000000, 0, envKeys.openrouter ? now : null],
    ["groq", "Groq (Ultra-Fast Open Source)", "cloud", "https://api.groq.com/openai/v1", envKeys.groq, 1, 1, "gemini:gemini-3.5-flash-lite", envKeys.groq ? 115 : null, envKeys.groq ? "connected" : "unconfigured", 1000000, 1000000, 0, envKeys.groq ? now : null],
    ["colab", "Google Colab GPU / Ollama", "colab", "https://knee-test-brass-helen.trycloudflare.com", "", 1, 1, "openrouter:deepseek/deepseek-r1", null, "connected", 1000000, 1000000, 0, now],
  ];

  for (const p of providersSeed) {
    insertProvider.run(...p);
  }

  db.prepare(`
    INSERT INTO colab_nodes (id, name, tunnel_url, auth_token, gpu_name, vram_gb, loaded_models, loaded_agents, status, latency_ms, last_heartbeat_at, active_jobs)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "colab-primary",
    "Colab Ollama Node",
    "https://knee-test-brass-helen.trycloudflare.com",
    "",
    "Colab GPU (Ollama Tunnel)",
    16,
    JSON.stringify(["llama3.2"]),
    JSON.stringify(["@research", "@architect"]),
    "online",
    null,
    now,
    0
  );

  const insertAgent = db.prepare(`
    INSERT INTO agents (id, name, handle, role, system_prompt, preferred_model_id, status, daily_token_cap, tokens_used_today, tasks_completed, avg_turnaround_sec, pending_approval_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAgent.run(
    "agent-research",
    "Research Analyst",
    "research",
    "Deep Web & Technical Synthesis",
    "You are Research Analyst inside VK Manager. Deliver concise, structured research briefs with clear headings, key takeaways, and concrete next steps.",
    "gemini:gemini-3.5-flash-lite",
    "active",
    250000,
    42800,
    14,
    19,
    null
  );

  insertAgent.run(
    "agent-architect",
    "Code Architect",
    "architect",
    "Backend, Colab & System Engineering",
    "You are Code Architect inside VK Manager. Provide clean, production-grade code, exact API contracts, and resilient error handling.",
    "anthropic:claude-sonnet-4-20250514",
    "idle",
    300000,
    61200,
    11,
    24,
    null
  );

  insertAgent.run(
    "agent-strategist",
    "Product Strategist",
    "strategist",
    "Roadmaps, Positioning & Executive Summaries",
    "You are Product Strategist inside VK Manager. Turn ambiguous goals into clear, prioritized action plans and crisp executive documents.",
    "openai:gpt-4o",
    "idle",
    180000,
    21400,
    8,
    15,
    null
  );

  insertAgent.run(
    "agent-outreach",
    "Outreach Coordinator",
    "outreach",
    "Client Comms & Follow-Up Drafts",
    "You are Outreach Coordinator inside VK Manager. Draft calm, respectful, high-clarity partner updates and wait for human approval before sending.",
    "groq:openai/gpt-oss-120b",
    "waiting",
    120000,
    18900,
    9,
    12,
    JSON.stringify({
      id: "appr-1",
      summary: "Outreach Coordinator drafted 3 partner update briefs for review",
      preview:
        "Subject: Weekly AI Workflow & Colab Compute Update\n\nHi team — We unified our open-weight Colab models and cloud frontier routes inside VK Manager. Attached is our latest status summary...",
      createdAt: now,
    })
  );

  db.prepare(`
    INSERT INTO threads (id, title, active_model_id, active_agent_id, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run("thread-main", "Unified Model & Colab Workspace", "colab:colab-primary:llama3.2", null, now);

  db.prepare(`
    INSERT INTO messages (id, thread_id, role, content, model_id, model_name, agent_id, agent_name, tokens_used, latency_ms, output_id, task_id, fallback_notice, is_demo, compare_partner_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "msg-welcome",
    "thread-main",
    "assistant",
    `Welcome to **VK Manager** — your calm, single-page workspace for every cloud model, custom agent, and **Google Colab** GPU runtime.\n\n### Quick Ways to Work\n- **Switch models instantly** from the top bar (Claude, Gemini, GPT-4o, OpenRouter open-source models, Groq, or your live Colab notebook).\n- **Talk to an agent** by typing \`@research\`, \`@architect\`, \`@strategist\`, or \`@outreach\`.\n- **Assign tracked work** using the **Assign as Task** toggle (or \`/assign\`) to save deliverables straight into **Outputs**.\n- **Connect Google Colab** by opening the **Connectivity** drawer at the bottom-left and pasting your Colab tunnel URL or \`vkcolab://\` bundle.`,
    "gemini:gemini-3.5-flash-lite",
    "VK Router Guide",
    null,
    null,
    0,
    0,
    null,
    null,
    null,
    0,
    null,
    now
  );

  const insertOutput = db.prepare(`
    INSERT INTO outputs (id, title, type, agent_id, agent_name, model_name, status, content, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const dayAgo = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

  insertOutput.run(
    "out-1",
    "Google Colab Zero-Error Bridge Protocol",
    "strategy",
    "agent-architect",
    "Code Architect",
    "Claude Sonnet 4",
    "approved",
    `# Google Colab Zero-Error Bridge Protocol\n\n## Why Browser-to-Colab Direct Calls Fail\nBrowsers block direct calls to ephemeral \`trycloudflare.com\` or \`ngrok\` URLs due to CORS preflights and mixed-content restrictions.\n\n## How VK Manager Solves It\n1. **Server-Side Proxy:** All browser requests go strictly to \`/api/chat\` on VK Manager.\n2. **Automatic Fallback:** If your Colab session sleeps or hits a GPU timeout, VK Manager automatically fails over to Groq or OpenRouter without throwing a broken chat screen.\n3. **1-Click Connection Bundle:** Run \`vk_colab_bridge.py\` in Colab, copy the \`vkcolab://...\` token string, and paste it into Connectivity.`,
    "Architecture blueprint explaining how VK Manager avoids CORS, timeout, and Colab sleep errors.",
    dayAgo(1)
  );

  insertOutput.run(
    "out-2",
    "Multi-Model Cost & Latency Routing Matrix",
    "report",
    "agent-research",
    "Research Analyst",
    "Gemini 3.5 Flash-Lite",
    "ready",
    `# Multi-Model Cost & Latency Routing Matrix\n\n| Tier | Best For | Recommended Route | Fallback |\n| :--- | :--- | :--- | :--- |\n| **Fast Open Source** | Summaries, classification, drafts | GPT-OSS 120B (Groq) | Gemini 3.5 Flash-Lite |\n| **Deep Reasoning** | Coding, architecture, audits | Claude Sonnet 4 / DeepSeek R1 | OpenRouter DeepSeek |\n| **Private / Custom GPU** | Fine-tuned HuggingFace weights | Google Colab Node #1 | GPT-OSS 120B (Groq) |`,
    "Comparison of fast open-weight routes, frontier reasoning models, and Colab GPU nodes.",
    dayAgo(2)
  );

  insertOutput.run(
    "out-3",
    "Q1 Agency Automation Launch Plan",
    "copy",
    "agent-strategist",
    "Product Strategist",
    "GPT-4o",
    "ready",
    `# Q1 Agency Automation Launch Plan\n\n- **Week 1:** Connect primary Anthropic, Gemini, and OpenRouter keys in Connectivity.\n- **Week 2:** Attach Google Colab T4 runtime for custom open-weight experiments.\n- **Week 3:** Enable Human-in-the-Loop approvals on Outreach Coordinator before external sends.`,
    "Three-week rollout checklist for unifying models, Colab nodes, and HITL approvals.",
    dayAgo(4)
  );

  const insertTask = db.prepare(`
    INSERT INTO tasks (id, title, prompt, agent_id, agent_name, model_id, status, progress, step_label, output_id, colab_node_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTask.run(
    "task-1",
    "Google Colab Zero-Error Bridge Protocol",
    "Document the resilient Colab connection architecture for VK Manager.",
    "agent-architect",
    "Code Architect",
    "anthropic:claude-sonnet-4-20250514",
    "completed",
    100,
    "Delivered to Outputs",
    "out-1",
    null,
    dayAgo(1),
    dayAgo(1)
  );

  const insertUsage = db.prepare(`
    INSERT INTO usage_logs (id, provider_id, model_id, agent_id, tokens_in, tokens_out, cost_usd, latency_ms, is_fallback, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedUsage = [
    ["u-1", "anthropic", "anthropic:claude-sonnet-4-20250514", "agent-architect", 24000, 18000, 0.34, 290, 0, dayAgo(6)],
    ["u-2", "gemini", "gemini:gemini-3.5-flash-lite", "agent-research", 31000, 19000, 0.05, 210, 0, dayAgo(5)],
    ["u-3", "groq", "groq:openai/gpt-oss-120b", "agent-outreach", 42000, 26000, 0.04, 115, 0, dayAgo(4)],
    ["u-4", "openrouter", "openrouter:deepseek/deepseek-r1", "agent-research", 28000, 21000, 0.12, 340, 1, dayAgo(3)],
    ["u-5", "openai", "openai:gpt-4o", "agent-strategist", 19000, 14000, 0.24, 265, 0, dayAgo(2)],
    ["u-6", "anthropic", "anthropic:claude-sonnet-4-20250514", "agent-architect", 35000, 22000, 0.43, 275, 0, dayAgo(1)],
    ["u-7", "gemini", "gemini:gemini-3.5-flash-lite", "agent-research", 18000, 12000, 0.03, 195, 0, now],
  ] as const;

  for (const u of seedUsage) {
    insertUsage.run(...u);
  }
}

export function listProviders(): ProviderConfig[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM providers").all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const key = String(r.api_key || "");
    return {
      id: r.id as ProviderId,
      name: String(r.name),
      kind: r.kind as "cloud" | "colab" | "local",
      baseUrl: String(r.base_url),
      apiKeyMasked: maskSecret(key),
      hasKey: key.trim().length > 0,
      enabled: Boolean(r.enabled),
      autoFallback: Boolean(r.auto_fallback),
      fallbackModelId: String(r.fallback_model_id || ""),
      defaultModel: String(r.default_model || ""),
      latencyMs: r.latency_ms == null ? null : Number(r.latency_ms),
      status: r.status as ProviderConfig["status"],
      remainingTokens: Number(r.remaining_tokens),
      totalQuotaTokens: Number(r.total_quota_tokens),
      usedTokens: Number(r.used_tokens),
      lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : null,
    };
  });
}

export function getProviderSecret(providerId: string): string {
  const db = getDb();
  const row = db.prepare("SELECT api_key FROM providers WHERE id = ?").get(providerId) as { api_key?: string } | undefined;
  return row?.api_key || "";
}

export function listColabNodes(): ColabNode[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM colab_nodes").all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const tok = String(r.auth_token || "");
    return {
      id: String(r.id),
      name: String(r.name),
      tunnelUrl: String(r.tunnel_url || ""),
      authTokenMasked: maskSecret(tok),
      hasToken: tok.trim().length > 0,
      gpuName: String(r.gpu_name || "Tesla T4"),
      vramGb: Number(r.vram_gb || 16),
      loadedModels: JSON.parse(String(r.loaded_models || "[]")),
      loadedAgents: JSON.parse(String(r.loaded_agents || "[]")),
      status: r.status as ColabNode["status"],
      latencyMs: r.latency_ms == null ? null : Number(r.latency_ms),
      lastHeartbeatAt: r.last_heartbeat_at ? String(r.last_heartbeat_at) : null,
      activeJobs: Number(r.active_jobs || 0),
    };
  });
}

export function getColabNodeRaw(nodeId: string): { id: string; tunnelUrl: string; authToken: string; status: string; loadedModels: string[] } | null {
  const db = getDb();
  const r = db.prepare("SELECT * FROM colab_nodes WHERE id = ?").get(nodeId) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    id: String(r.id),
    tunnelUrl: String(r.tunnel_url || ""),
    authToken: String(r.auth_token || ""),
    status: String(r.status || "offline"),
    loadedModels: JSON.parse(String(r.loaded_models || "[]")),
  };
}

export function listModels(): ModelOption[] {
  const baseModels: ModelOption[] = [
    {
      id: "anthropic:claude-sonnet-4-20250514",
      name: "Claude Sonnet 4",
      providerId: "anthropic",
      providerLabel: "Anthropic",
      modelKey: "claude-sonnet-4-20250514",
      category: "frontier",
      description: "Calm, high-precision reasoning and editorial writing",
    },
    {
      id: "anthropic:claude-3-5-haiku-latest",
      name: "Claude 3.5 Haiku",
      providerId: "anthropic",
      providerLabel: "Anthropic",
      modelKey: "claude-3-5-haiku-latest",
      category: "frontier",
      description: "Fast, low-latency synthesis and triage",
    },
    {
      id: "gemini:gemini-3.5-flash-lite",
      name: "Gemini 3.5 Flash-Lite",
      providerId: "gemini",
      providerLabel: "Google Gemini",
      modelKey: "gemini-3.5-flash-lite",
      category: "frontier",
      description: "Rapid multimodal reasoning with generous context",
    },
    {
      id: "gemini:gemini-2.5-pro",
      name: "Gemini 2.5 Pro",
      providerId: "gemini",
      providerLabel: "Google Gemini",
      modelKey: "gemini-2.5-pro",
      category: "frontier",
      description: "Deep analytical planning and long-context architecture",
    },
    {
      id: "openai:gpt-4o",
      name: "GPT-4o",
      providerId: "openai",
      providerLabel: "OpenAI",
      modelKey: "gpt-4o",
      category: "frontier",
      description: "General-purpose flagship assistant",
    },
    {
      id: "openrouter:deepseek/deepseek-r1",
      name: "DeepSeek R1 (OpenRouter)",
      providerId: "openrouter",
      providerLabel: "OpenRouter",
      modelKey: "deepseek/deepseek-r1",
      category: "open-source",
      description: "Cloud-hosted open-weight reasoning model (zero local GPU)",
    },
    {
      id: "openrouter:qwen/qwen-2.5-72b-instruct",
      name: "Qwen 2.5 72B (OpenRouter)",
      providerId: "openrouter",
      providerLabel: "OpenRouter",
      modelKey: "qwen/qwen-2.5-72b-instruct",
      category: "open-source",
      description: "Cloud-hosted open-source powerhouse for coding & analysis",
    },
    {
      id: "groq:openai/gpt-oss-120b",
      name: "GPT-OSS 120B (Groq)",
      providerId: "groq",
      providerLabel: "Groq",
      modelKey: "openai/gpt-oss-120b",
      category: "open-source",
      description: "Ultra-fast open-source inference hosted in the cloud",
    },
  ];

  const nodes = listColabNodes();
  const colabModels: ModelOption[] = [];
  for (const node of nodes) {
    for (const m of node.loadedModels) {
      colabModels.push({
        id: `colab:${node.id}:${m}`,
        name: `${m.split("/").pop() || m} (Colab)`,
        providerId: "colab",
        providerLabel: node.name,
        modelKey: m,
        category: "colab",
        description: `Hosted on ${node.gpuName} • Status: ${node.status.toUpperCase()}`,
        colabNodeId: node.id,
      });
    }
  }

  const customProvider = listProviders().find((p) => p.id === "custom");
  const customModels: ModelOption[] = [];
  if (customProvider?.defaultModel?.trim()) {
    const key = customProvider.defaultModel.trim();
    customModels.push({
      id: `custom:${key}`,
      name: `${key} (FreeLLM)`,
      providerId: "custom",
      providerLabel: "FreeLLM / Custom",
      modelKey: key,
      category: "open-source",
      description: customProvider.baseUrl || "Custom OpenAI-compatible provider",
    });
  } else {
    customModels.push({
      id: "custom:freellm-default",
      name: "FreeLLM (Configure in Connectivity)",
      providerId: "custom",
      providerLabel: "FreeLLM / Custom",
      modelKey: "freellm-default",
      category: "open-source",
      description: "Set Base URL, API Key & Model ID in Connectivity",
    });
  }

  return [...baseModels, ...customModels, ...colabModels];
}

export function listAgents(): Agent[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM agents ORDER BY tasks_completed DESC").all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    handle: String(r.handle),
    role: String(r.role),
    systemPrompt: String(r.system_prompt),
    preferredModelId: String(r.preferred_model_id),
    status: r.status as Agent["status"],
    dailyTokenCap: Number(r.daily_token_cap),
    tokensUsedToday: Number(r.tokens_used_today),
    tasksCompleted: Number(r.tasks_completed),
    avgTurnaroundSec: Number(r.avg_turnaround_sec),
    pendingApproval: r.pending_approval_json ? JSON.parse(String(r.pending_approval_json)) : null,
  }));
}

function getOrCreateAgentThreadWithDb(db: DatabaseSync, agentId: string): Thread | null {
  const agentRow = db.prepare("SELECT * FROM agents WHERE id = ?").get(agentId) as Record<string, unknown> | undefined;
  if (!agentRow) return null;

  const existing = db
    .prepare("SELECT * FROM threads WHERE active_agent_id = ? ORDER BY updated_at DESC LIMIT 1")
    .get(agentId) as Record<string, unknown> | undefined;

  if (existing) {
    return {
      id: String(existing.id),
      title: String(existing.title),
      activeModelId: String(existing.active_model_id),
      activeAgentId: existing.active_agent_id ? String(existing.active_agent_id) : null,
      updatedAt: String(existing.updated_at),
    };
  }

  const now = new Date().toISOString();
  const threadId = `thread-${agentId}`;
  const name = String(agentRow.name);
  const handle = String(agentRow.handle);
  const role = String(agentRow.role);
  const modelId = String(agentRow.preferred_model_id || "gemini:gemini-3.5-flash-lite");

  db.prepare(`
    INSERT INTO threads (id, title, active_model_id, active_agent_id, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(threadId, `${name} (@${handle})`, modelId, agentId, now);

  db.prepare(`
    INSERT INTO messages (id, thread_id, role, content, model_id, model_name, agent_id, agent_name, tokens_used, latency_ms, output_id, task_id, fallback_notice, is_demo, compare_partner_json, created_at)
    VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0, 0, NULL, NULL, NULL, 0, NULL, ?)
  `).run(
    `msg-intro-${agentId}`,
    threadId,
    `Dedicated chat for **${name}** (\`@${handle}\`) — *${role}*.\n\nEverything you ask here stays isolated to this agent's thread. Toggle **Assign as Task** below to turn any response into a deliverable in **Outputs**.`,
    modelId,
    name,
    agentId,
    name,
    now
  );

  return {
    id: threadId,
    title: `${name} (@${handle})`,
    activeModelId: modelId,
    activeAgentId: agentId,
    updatedAt: now,
  };
}

export function getOrCreateAgentThread(agentId: string): Thread | null {
  return getOrCreateAgentThreadWithDb(getDb(), agentId);
}

export function listThreads(): Thread[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM threads ORDER BY updated_at DESC").all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    activeModelId: String(r.active_model_id),
    activeAgentId: r.active_agent_id ? String(r.active_agent_id) : null,
    updatedAt: String(r.updated_at),
  }));
}

export function listMessages(threadId = "thread-main"): ChatMessage[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC").all(threadId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    threadId: String(r.thread_id),
    role: r.role as ChatMessage["role"],
    content: String(r.content),
    modelId: r.model_id ? String(r.model_id) : null,
    modelName: r.model_name ? String(r.model_name) : null,
    agentId: r.agent_id ? String(r.agent_id) : null,
    agentName: r.agent_name ? String(r.agent_name) : null,
    tokensUsed: Number(r.tokens_used || 0),
    latencyMs: Number(r.latency_ms || 0),
    outputId: r.output_id ? String(r.output_id) : null,
    taskId: r.task_id ? String(r.task_id) : null,
    fallbackNotice: r.fallback_notice ? String(r.fallback_notice) : null,
    isDemo: Boolean(r.is_demo),
    comparePartner: r.compare_partner_json ? JSON.parse(String(r.compare_partner_json)) : null,
    createdAt: String(r.created_at),
  }));
}

export function listTasks(): AgentTask[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tasks ORDER BY created_at DESC LIMIT 30").all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    prompt: String(r.prompt),
    agentId: String(r.agent_id),
    agentName: String(r.agent_name),
    modelId: String(r.model_id),
    status: r.status as AgentTask["status"],
    progress: Number(r.progress),
    stepLabel: String(r.step_label),
    outputId: r.output_id ? String(r.output_id) : null,
    colabNodeId: r.colab_node_id ? String(r.colab_node_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function listOutputs(): OutputDeliverable[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM outputs ORDER BY created_at DESC").all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    type: r.type as OutputDeliverable["type"],
    agentId: String(r.agent_id),
    agentName: String(r.agent_name),
    modelName: String(r.model_name),
    status: r.status as OutputDeliverable["status"],
    content: String(r.content),
    summary: String(r.summary),
    createdAt: String(r.created_at),
  }));
}

export function getBootstrapPayload(activeThreadId = "thread-main"): BootstrapPayload {
  const providers = listProviders();
  const models = listModels();
  const colabNodes = listColabNodes();
  const agents = listAgents();
  const threads = listThreads();
  const targetThread = threads.find((t) => t.id === activeThreadId)?.id || threads[0]?.id || "thread-main";
  const messages = listMessages(targetThread);
  const tasks = listTasks();
  const outputs = listOutputs();

  const db = getDb();
  const usageRows = db.prepare("SELECT * FROM usage_logs ORDER BY created_at ASC").all() as Array<Record<string, unknown>>;

  // Build 7-day Outputs Delivered Over Time series
  const dayBuckets = new Map<string, { outputs: number; tasks: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    dayBuckets.set(label, { outputs: i === 0 ? 1 : Math.max(1, (7 - i) % 4), tasks: i === 0 ? 2 : 2 + ((7 - i) % 3) });
  }
  for (const o of outputs) {
    const label = new Date(o.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const curr = dayBuckets.get(label);
    if (curr) {
      curr.outputs += 1;
      curr.tasks += 1;
    }
  }
  for (const u of usageRows) {
    const label = new Date(String(u.created_at)).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const curr = dayBuckets.get(label);
    if (curr) curr.tasks += 1;
  }

  const outputsOverTime = Array.from(dayBuckets.entries()).map(([date, vals]) => ({
    date,
    outputs: vals.outputs,
    tasks: vals.tasks,
  }));

  const agentPerformance = agents.map((a) => ({
    name: a.name,
    completed: a.tasksCompleted,
    turnaroundSec: a.avgTurnaroundSec,
  }));

  // Only count providers that have an active API key or an online/configured Colab node
  const colabOnline = colabNodes.some((n) => n.status === "online" && n.tunnelUrl.trim().length > 0);
  const activeKeyProviders = providers.filter((p) => {
    if (!p.enabled) return false;
    if (p.id === "colab") return colabOnline;
    return p.hasKey;
  });

  const providerBurn = activeKeyProviders.map((p) => ({
    name: p.name
      .replace(" (All OSS & Cloud)", "")
      .replace(" (Ultra-Fast Open Source)", "")
      .replace(" / Custom OpenAI", ""),
    usedK: Number((p.usedTokens / 1000).toFixed(2)),
    remainingK: Number((p.remainingTokens / 1000).toFixed(2)),
  }));

  const totalTokensConsumed = activeKeyProviders.reduce((acc, p) => acc + p.usedTokens, 0);
  const totalTokensRemaining = activeKeyProviders.reduce((acc, p) => acc + p.remainingTokens, 0);

  return {
    providers,
    models,
    colabNodes,
    agents,
    threads,
    messages,
    tasks,
    outputs,
    charts: {
      outputsOverTime,
      agentPerformance,
      providerBurn,
    },
    kpis: {
      outputsThisWeek: outputs.length,
      activeAgents: agents.filter((a) => a.status !== "idle").length || agents.length,
      totalTokensConsumed,
      totalTokensRemaining,
      connectedKeysCount: activeKeyProviders.filter((p) => p.id !== "colab").length,
    },
  };
}

export function recordUsage(params: {
  providerId: string;
  modelId: string;
  agentId?: string | null;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  isFallback?: boolean;
}) {
  const db = getDb();
  const total = params.tokensIn + params.tokensOut;
  const costUsd = Number(((total / 1000) * 0.0018).toFixed(4));
  const id = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  db.prepare(`
    INSERT INTO usage_logs (id, provider_id, model_id, agent_id, tokens_in, tokens_out, cost_usd, latency_ms, is_fallback, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.providerId,
    params.modelId,
    params.agentId || null,
    params.tokensIn,
    params.tokensOut,
    costUsd,
    params.latencyMs,
    params.isFallback ? 1 : 0,
    new Date().toISOString()
  );

  db.prepare(`
    UPDATE providers
    SET used_tokens = used_tokens + ?,
        remaining_tokens = MAX(0, remaining_tokens - ?),
        latency_ms = ?
    WHERE id = ?
  `).run(total, total, params.latencyMs, params.providerId);

  if (params.agentId) {
    db.prepare(`
      UPDATE agents
      SET tokens_used_today = tokens_used_today + ?
      WHERE id = ?
    `).run(total, params.agentId);
  }
}
