"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bot,
  CheckCircle2,
  Columns2,
  Cpu,
  FileText,
  ListChecks,
  Loader2,
  Sparkles,
  Zap,
} from "lucide-react";
import { MarkdownView } from "@/lib/markdown";
import type {
  Agent,
  AgentTask,
  ChatMessage,
  ColabNode,
  ModelOption,
  OutputDeliverable,
  ProviderConfig,
} from "@/lib/types";

interface ChatViewProps {
  messages: ChatMessage[];
  models: ModelOption[];
  agents: Agent[];
  providers: ProviderConfig[];
  colabNodes: ColabNode[];
  activeModelId: string;
  onChangeModel: (modelId: string) => void;
  activeAgentId: string | null;
  onChangeAgent: (agentId: string | null) => void;
  totalTokensConsumed: number;
  totalTokensRemaining: number;
  onSendMessage: (params: {
    prompt: string;
    assignAsTask: boolean;
    compareModels: boolean;
    compareModelId: string;
    refineOutputId?: string | null;
  }) => Promise<void>;
  isStreaming: boolean;
  streamingText: string;
  liveTask: AgentTask | null;
  outputs: OutputDeliverable[];
  onOpenOutput: (outputId: string) => void;
  onOpenConnectivity: () => void;
  refineOutput: OutputDeliverable | null;
  onClearRefineOutput: () => void;
  composerRef: React.RefObject<HTMLTextAreaElement | null>;
}

export function ChatView({
  messages,
  models,
  agents,
  providers,
  colabNodes,
  activeModelId,
  onChangeModel,
  activeAgentId,
  onChangeAgent,
  totalTokensConsumed,
  totalTokensRemaining,
  onSendMessage,
  isStreaming,
  streamingText,
  liveTask,
  outputs,
  onOpenOutput,
  onOpenConnectivity,
  refineOutput,
  onClearRefineOutput,
  composerRef,
}: ChatViewProps) {
  const [input, setInput] = useState("");
  const [assignAsTask, setAssignAsTask] = useState(false);
  const [compareModels, setCompareModels] = useState(false);
  const [compareModelId, setCompareModelId] = useState(
    models.find((m) => m.id !== activeModelId)?.id || "groq:openai/gpt-oss-120b"
  );
  const [showMentions, setShowMentions] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const selectedModel = useMemo(
    () => models.find((m) => m.id === activeModelId) || models[0],
    [models, activeModelId]
  );

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === activeAgentId) || null,
    [agents, activeAgentId]
  );

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === selectedModel?.providerId) || null,
    [providers, selectedModel]
  );

  const formatTok = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  const colabOnline = colabNodes.some((n) => n.status === "online");

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streamingText]);

  const frontierModels = models.filter((m) => m.category === "frontier");
  const openSourceModels = models.filter((m) => m.category === "open-source");
  const colabModels = models.filter((m) => m.category === "colab");

  const handleInputChange = (val: string) => {
    setInput(val);
    const lastWord = val.split(/\s/).pop() || "";
    setShowMentions(lastWord.startsWith("@"));
  };

  const insertMention = (handle: string) => {
    const parts = input.split(/\s/);
    parts[parts.length - 1] = `@${handle} `;
    setInput(parts.join(" "));
    setShowMentions(false);
    composerRef.current?.focus();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isStreaming) return;
    const promptToSend = input.trim();
    setInput("");
    setShowMentions(false);
    await onSendMessage({
      prompt: promptToSend,
      assignAsTask,
      compareModels,
      compareModelId,
      refineOutputId: refineOutput?.id || null,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DA] bg-[#FAF9F5]/95 px-6 py-3 backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Instant Model Switcher */}
          <label htmlFor="model-switcher" className="sr-only">
            Select AI Model
          </label>
          <div className="relative flex items-center rounded-full border border-[#E6E3DA] bg-white px-3 py-1.5 shadow-[0_1px_2px_rgba(26,25,24,0.03)]">
            <Sparkles className="mr-2 h-3.5 w-3.5 text-[#C96442]" aria-hidden="true" />
            <select
              id="model-switcher"
              value={activeModelId}
              onChange={(e) => onChangeModel(e.target.value)}
              className="cursor-pointer bg-transparent pr-2 text-sm font-medium text-[#1A1918] focus:outline-none"
            >
              <optgroup label="Frontier Cloud Models">
                {frontierModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Cloud Open-Source (Zero Local GPU)">
                {openSourceModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Google Colab GPU Bridge">
                {colabModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Agent Target Pill */}
          <label htmlFor="agent-switcher" className="sr-only">
            Target Agency Agent
          </label>
          <div className="flex items-center rounded-full border border-[#E6E3DA] bg-white px-3 py-1.5">
            <Bot className="mr-1.5 h-3.5 w-3.5 text-[#6B6860]" aria-hidden="true" />
            <select
              id="agent-switcher"
              value={activeAgentId || ""}
              onChange={(e) => onChangeAgent(e.target.value || null)}
              className="cursor-pointer bg-transparent text-sm text-[#1A1918] focus:outline-none"
            >
              <option value="">General AI Chat</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.handle} · {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right Badges: Colab + Remaining Tokens */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenConnectivity}
            className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#E6E3DA] bg-white px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#C96442]/50 focus-visible:outline-2 focus-visible:outline-[#C96442]"
          >
            <Cpu
              className={`h-3.5 w-3.5 ${colabOnline ? "text-[#2E7D5B]" : "text-[#6B6860]"}`}
              aria-hidden="true"
            />
            <span>{colabOnline ? "Colab GPU Online" : "Connect Colab"}</span>
          </button>

          <button
            type="button"
            onClick={onOpenConnectivity}
            className="cursor-pointer rounded-full border border-[#E6E3DA] bg-[#F3F1EA] px-3 py-1 font-mono text-xs text-[#1A1918] tabular-nums hover:border-[#C96442]/60"
            title={`Total across active keys: ${formatTok(totalTokensConsumed)} consumed · ${formatTok(totalTokensRemaining)} left`}
          >
            {activeProvider && (activeProvider.hasKey || activeProvider.id === "colab") ? (
              <span>
                <span className="text-[#C96442]">{formatTok(activeProvider.usedTokens)}</span> used ·{" "}
                <span className="text-[#2E7D5B]">{formatTok(activeProvider.remainingTokens)}</span> left
              </span>
            ) : (
              <span className="text-[#B45309]">No API key · Add in Connectivity</span>
            )}
          </button>
        </div>
      </header>

      {/* Calm Reading Column */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.map((msg) => {
            const linkedOutput = msg.outputId
              ? outputs.find((o) => o.id === msg.outputId)
              : null;

            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl border border-[#E6E3DA] bg-[#F3F1EA] px-4 py-3 text-[15px] leading-relaxed text-[#1A1918]">
                    {msg.agentName && (
                      <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#C96442]">
                        <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>To {msg.agentName}</span>
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              );
            }

            return (
              <article key={msg.id} className="space-y-3">
                {/* Assistant Meta Row */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6860]">
                  <span className="font-medium text-[#1A1918]">
                    {msg.agentName ? `${msg.agentName} · ` : ""}
                    {msg.modelName || "VK Manager"}
                  </span>
                  {msg.tokensUsed > 0 && (
                    <span className="font-mono tabular-nums">
                      · {msg.tokensUsed.toLocaleString()} tok · {msg.latencyMs}ms
                    </span>
                  )}
                  {msg.isDemo && (
                    <span className="rounded-full bg-[#B45309]/10 px-2 py-0.5 text-[11px] font-medium text-[#B45309]">
                      Preview Mode
                    </span>
                  )}
                </div>

                {msg.fallbackNotice && (
                  <div className="rounded-lg border border-[#B45309]/25 bg-[#B45309]/6 px-3 py-2 text-xs text-[#B45309]">
                    {msg.fallbackNotice}
                  </div>
                )}

                {/* Compare Models Side-by-Side or Single Response */}
                {msg.comparePartner ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-[#E6E3DA] bg-white p-4">
                      <div className="mb-2 flex items-center justify-between border-b border-[#E6E3DA] pb-2 text-xs">
                        <span className="font-semibold text-[#1A1918]">{msg.modelName}</span>
                        <span className="font-mono text-[#6B6860] tabular-nums">
                          {msg.latencyMs}ms
                        </span>
                      </div>
                      <MarkdownView content={msg.content} />
                    </div>
                    <div className="rounded-2xl border border-[#E6E3DA] bg-white p-4">
                      <div className="mb-2 flex items-center justify-between border-b border-[#E6E3DA] pb-2 text-xs">
                        <span className="font-semibold text-[#1A1918]">
                          {msg.comparePartner.modelName}
                        </span>
                        <span className="font-mono text-[#6B6860] tabular-nums">
                          {msg.comparePartner.latencyMs}ms
                        </span>
                      </div>
                      <MarkdownView content={msg.comparePartner.content} />
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#E6E3DA] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(26,25,24,0.03)]">
                    <MarkdownView content={msg.content} />
                  </div>
                )}

                {/* Inline Output Card */}
                {linkedOutput && (
                  <button
                    type="button"
                    onClick={() => onOpenOutput(linkedOutput.id)}
                    className="cursor-pointer flex w-full items-center justify-between rounded-xl border border-[#E6E3DA] bg-[#F3F1EA]/70 px-4 py-3 text-left transition hover:border-[#C96442] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#C96442]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#C96442]/12 text-[#C96442]">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-serif text-[15px] font-medium text-[#1A1918]">
                          {linkedOutput.title}
                        </div>
                        <div className="text-xs text-[#6B6860]">
                          Saved to Outputs · {linkedOutput.type} · {linkedOutput.agentName}
                        </div>
                      </div>
                    </div>
                    <span className="ml-3 shrink-0 text-xs font-medium text-[#C96442]">
                      Open Reader
                    </span>
                  </button>
                )}
              </article>
            );
          })}

          {/* Live Task Progress Pill */}
          {liveTask && liveTask.status === "running" && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between rounded-xl border border-[#E6E3DA] bg-white px-4 py-2.5 text-sm"
            >
              <div className="flex items-center gap-2.5">
                <Loader2 className="h-4 w-4 animate-spin text-[#C96442]" aria-hidden="true" />
                <span className="font-medium text-[#1A1918]">{liveTask.agentName}</span>
                <span className="text-[#6B6860]">· {liveTask.stepLabel}</span>
              </div>
              <span className="font-mono text-xs text-[#6B6860] tabular-nums">
                {liveTask.progress}%
              </span>
            </div>
          )}

          {/* Active Streaming Bubble */}
          {isStreaming && (
            <div className="rounded-2xl border border-[#E6E3DA] bg-white px-5 py-4">
              <div className="mb-2 flex items-center gap-2 text-xs text-[#6B6860]">
                <Zap className="h-3.5 w-3.5 text-[#C96442]" aria-hidden="true" />
                <span>
                  {selectedAgent ? `${selectedAgent.name} · ` : ""}
                  {selectedModel?.name} streaming...
                </span>
              </div>
              {streamingText ? (
                <MarkdownView content={streamingText} />
              ) : (
                <div className="space-y-2 py-1">
                  <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#F3F1EA]" />
                  <div className="h-3.5 w-1/2 animate-pulse rounded bg-[#F3F1EA]" />
                </div>
              )}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Unified Chat & Task Composer */}
      <div className="border-t border-[#E6E3DA] bg-[#FAF9F5] px-4 py-4 sm:px-6">
        <form onSubmit={handleSubmit} className="relative mx-auto max-w-3xl">
          {/* @Agent Mention Popover */}
          {showMentions && (
            <div className="absolute bottom-full left-0 mb-2 w-72 rounded-xl border border-[#E6E3DA] bg-white p-1.5 shadow-lg">
              <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-[#6B6860]">
                Mention Agency Agent
              </div>
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => insertMention(a.handle)}
                  className="cursor-pointer flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-[#F3F1EA]"
                >
                  <span className="font-medium text-[#1A1918]">@{a.handle}</span>
                  <span className="truncate pl-2 text-xs text-[#6B6860]">{a.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Refine Output Banner */}
          {refineOutput && (
            <div className="mb-2 flex items-center justify-between rounded-lg border border-[#C96442]/30 bg-[#C96442]/8 px-3 py-1.5 text-xs">
              <span className="truncate text-[#1A1918]">
                Refining deliverable: <strong>{refineOutput.title}</strong>
              </span>
              <button
                type="button"
                onClick={onClearRefineOutput}
                className="cursor-pointer ml-2 font-medium text-[#C96442] hover:underline"
              >
                Clear
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-3 shadow-[0_2px_8px_rgba(26,25,24,0.04)] focus-within:border-[#C96442]">
            <label htmlFor="chat-composer" className="sr-only">
              Message AI model or @mention an agent
            </label>
            <textarea
              id="chat-composer"
              ref={composerRef}
              rows={2}
              value={input}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask any model, type @agent to delegate, or /assign to create a deliverable..."
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#1A1918] placeholder:text-[#6B6860]/75 focus:outline-none"
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DA]/70 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Assign as Task Toggle */}
                <button
                  type="button"
                  aria-pressed={assignAsTask}
                  onClick={() => setAssignAsTask((v) => !v)}
                  className={`cursor-pointer flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    assignAsTask
                      ? "border-[#C96442] bg-[#C96442]/10 text-[#C96442]"
                      : "border-[#E6E3DA] text-[#6B6860] hover:text-[#1A1918]"
                  }`}
                >
                  {assignAsTask ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Assign as Task</span>
                </button>

                {/* Compare Models Toggle */}
                <button
                  type="button"
                  aria-pressed={compareModels}
                  onClick={() => setCompareModels((v) => !v)}
                  className={`cursor-pointer flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    compareModels
                      ? "border-[#2E7D5B] bg-[#2E7D5B]/10 text-[#2E7D5B]"
                      : "border-[#E6E3DA] text-[#6B6860] hover:text-[#1A1918]"
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Compare Models</span>
                </button>

                {compareModels && (
                  <select
                    aria-label="Second model for side-by-side comparison"
                    value={compareModelId}
                    onChange={(e) => setCompareModelId(e.target.value)}
                    className="cursor-pointer rounded-full border border-[#E6E3DA] bg-[#FAF9F5] px-2.5 py-1 text-xs text-[#1A1918] focus:outline-none"
                  >
                    {models
                      .filter((m) => m.id !== activeModelId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          vs. {m.name}
                        </option>
                      ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!input.trim() && !isStreaming && (
                  <button
                    type="button"
                    onClick={() => setInput("Summarize AI trends in 2 lines.")}
                    className="cursor-pointer hidden rounded-full border border-[#E6E3DA] bg-[#FAF9F5] px-2.5 py-1 text-[11px] text-[#6B6860] hover:border-[#C96442] hover:text-[#1A1918] sm:inline-flex"
                  >
                    Try: Summarize AI trends
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!input.trim() || isStreaming}
                  aria-label="Run prompt"
                  className="cursor-pointer flex h-8 items-center gap-1.5 rounded-full bg-[#C96442] px-3.5 text-xs font-medium text-white transition hover:bg-[#b55636] disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.97]"
                >
                  {isStreaming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isStreaming ? "Running" : "Run"}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
