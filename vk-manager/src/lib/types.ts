export type ProviderId =
  | "anthropic"
  | "gemini"
  | "openai"
  | "openrouter"
  | "groq"
  | "colab"
  | "custom";

export interface ModelOption {
  id: string;
  name: string;
  providerId: ProviderId;
  providerLabel: string;
  modelKey: string;
  category: "frontier" | "open-source" | "colab";
  description: string;
  colabNodeId?: string;
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  kind: "cloud" | "colab" | "local";
  baseUrl: string;
  apiKeyMasked: string;
  hasKey: boolean;
  enabled: boolean;
  autoFallback: boolean;
  fallbackModelId: string;
  defaultModel: string;
  latencyMs: number | null;
  status: "connected" | "degraded" | "disconnected" | "unconfigured";
  remainingTokens: number;
  totalQuotaTokens: number;
  usedTokens: number;
  lastTestedAt: string | null;
}

export interface ColabNode {
  id: string;
  name: string;
  tunnelUrl: string;
  authTokenMasked: string;
  hasToken: boolean;
  gpuName: string;
  vramGb: number;
  loadedModels: string[];
  loadedAgents: string[];
  status: "online" | "sleeping" | "offline";
  latencyMs: number | null;
  lastHeartbeatAt: string | null;
  activeJobs: number;
}

export interface PendingApproval {
  id: string;
  summary: string;
  preview: string;
  createdAt: string;
}

export interface Agent {
  id: string;
  name: string;
  handle: string;
  role: string;
  systemPrompt: string;
  preferredModelId: string;
  status: "active" | "idle" | "waiting";
  dailyTokenCap: number;
  tokensUsedToday: number;
  tasksCompleted: number;
  avgTurnaroundSec: number;
  pendingApproval: PendingApproval | null;
}

export interface Thread {
  id: string;
  title: string;
  activeModelId: string;
  activeAgentId: string | null;
  updatedAt: string;
}

export interface CompareResult {
  modelId: string;
  modelName: string;
  content: string;
  tokensUsed: number;
  latencyMs: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: "user" | "assistant" | "system";
  content: string;
  modelId: string | null;
  modelName: string | null;
  agentId: string | null;
  agentName: string | null;
  tokensUsed: number;
  latencyMs: number;
  outputId: string | null;
  taskId: string | null;
  fallbackNotice: string | null;
  isDemo: boolean;
  comparePartner: CompareResult | null;
  createdAt: string;
}

export interface AgentTask {
  id: string;
  title: string;
  prompt: string;
  agentId: string;
  agentName: string;
  modelId: string;
  status: "queued" | "running" | "approval_needed" | "completed" | "failed";
  progress: number;
  stepLabel: string;
  outputId: string | null;
  colabNodeId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutputDeliverable {
  id: string;
  title: string;
  type: "report" | "strategy" | "code" | "copy" | "research";
  agentId: string;
  agentName: string;
  modelName: string;
  status: "ready" | "draft" | "approved";
  content: string;
  summary: string;
  createdAt: string;
}

export interface ChartDataBundle {
  outputsOverTime: Array<{ date: string; outputs: number; tasks: number }>;
  agentPerformance: Array<{ name: string; completed: number; turnaroundSec: number }>;
  providerBurn: Array<{ name: string; usedK: number; remainingK: number }>;
}

export interface BootstrapPayload {
  providers: ProviderConfig[];
  models: ModelOption[];
  colabNodes: ColabNode[];
  agents: Agent[];
  threads: Thread[];
  messages: ChatMessage[];
  tasks: AgentTask[];
  outputs: OutputDeliverable[];
  charts: ChartDataBundle;
  kpis: {
    outputsThisWeek: number;
    activeAgents: number;
    totalTokensConsumed: number;
    totalTokensRemaining: number;
    connectedKeysCount: number;
  };
}
