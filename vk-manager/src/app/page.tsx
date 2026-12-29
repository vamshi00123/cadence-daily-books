"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AgentsView } from "@/components/AgentsView";
import { ArtifactDrawer } from "@/components/ArtifactDrawer";
import { ChartsView } from "@/components/ChartsView";
import { ChatView } from "@/components/ChatView";
import { ConnectivityDrawer } from "@/components/ConnectivityDrawer";
import { NewAgentDialog } from "@/components/NewAgentDialog";
import { OutputsView } from "@/components/OutputsView";
import { Sidebar, type NavTab } from "@/components/Sidebar";
import type {
  Agent,
  AgentTask,
  BootstrapPayload,
  ChatMessage,
  CompareResult,
  OutputDeliverable,
} from "@/lib/types";

export default function VKManagerPage() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState("thread-main");
  const [activeModelId, setActiveModelId] = useState("colab:colab-primary:llama3.2");
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [liveTask, setLiveTask] = useState<AgentTask | null>(null);

  const [openOutputId, setOpenOutputId] = useState<string | null>(null);
  const [refineOutput, setRefineOutput] = useState<OutputDeliverable | null>(null);
  const [connectivityOpen, setConnectivityOpen] = useState(false);
  const [newAgentOpen, setNewAgentOpen] = useState(false);
  const [liveStatusAnnouncement, setLiveStatusAnnouncement] = useState("");
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const fetchBootstrap = useCallback(async (overrideThreadId?: string) => {
    try {
      setBootstrapError(null);
      const targetTid = overrideThreadId || activeThreadId;
      const res = await fetch(`/api/bootstrap?threadId=${encodeURIComponent(targetTid)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setBootstrapError(`Server returned HTTP ${res.status}`);
        return;
      }
      const payload = (await res.json()) as BootstrapPayload;
      setData(payload);
      setMessages(payload.messages);
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : "Failed to connect to VK Manager server");
    }
  }, [activeThreadId]);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  // Global keyboard shortcuts: Cmd/Ctrl + K focuses composer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveTab("chat");
        setTimeout(() => composerRef.current?.focus(), 20);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSelectThread = async (threadId: string) => {
    setActiveThreadId(threadId);
    const res = await fetch(`/api/threads?threadId=${encodeURIComponent(threadId)}`);
    if (!res.ok) return;
    const payload = (await res.json()) as {
      thread?: { id: string; activeAgentId: string | null; activeModelId: string } | null;
      messages: ChatMessage[];
    };
    setMessages(payload.messages);
    if (payload.thread) {
      setActiveAgentId(payload.thread.activeAgentId);
      if (payload.thread.activeModelId) {
        setActiveModelId(payload.thread.activeModelId);
      }
    }
  };

  const handleChangeAgent = async (agentId: string | null) => {
    if (!agentId) {
      setActiveAgentId(null);
      setActiveThreadId("thread-main");
      const res = await fetch("/api/threads?threadId=thread-main");
      if (res.ok) {
        const payload = (await res.json()) as { messages: ChatMessage[] };
        setMessages(payload.messages);
      }
      return;
    }

    setActiveAgentId(agentId);
    const res = await fetch(`/api/threads?agentId=${encodeURIComponent(agentId)}`);
    if (!res.ok) return;
    const payload = (await res.json()) as {
      thread?: { id: string; activeModelId: string } | null;
      messages: ChatMessage[];
    };
    if (payload.thread) {
      setActiveThreadId(payload.thread.id);
      if (payload.thread.activeModelId) {
        setActiveModelId(payload.thread.activeModelId);
      }
    }
    setMessages(payload.messages);
    await fetchBootstrap(payload.thread?.id);
  };

  const handleNewThread = async () => {
    const activeAgent = data?.agents.find((a) => a.id === activeAgentId) || null;
    const res = await fetch("/api/threads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: activeAgent ? `${activeAgent.name} · New Chat` : "New Conversation",
        activeModelId,
        activeAgentId,
      }),
    });
    if (!res.ok) return;
    const payload = (await res.json()) as { threadId: string; messages: ChatMessage[] };
    setActiveThreadId(payload.threadId);
    setMessages(payload.messages);
    setActiveTab("chat");
    await fetchBootstrap(payload.threadId);
    setTimeout(() => composerRef.current?.focus(), 40);
  };

  const handleSendMessage = async (params: {
    prompt: string;
    assignAsTask: boolean;
    compareModels: boolean;
    compareModelId: string;
    refineOutputId?: string | null;
  }) => {
    const optimisticUser: ChatMessage = {
      id: `temp-u-${Date.now()}`,
      threadId: activeThreadId,
      role: "user",
      content: params.prompt,
      modelId: activeModelId,
      modelName: null,
      agentId: activeAgentId,
      agentName: data?.agents.find((a) => a.id === activeAgentId)?.name || null,
      tokensUsed: 0,
      latencyMs: 0,
      outputId: null,
      taskId: null,
      fallbackNotice: null,
      isDemo: false,
      comparePartner: null,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setIsStreaming(true);
    setStreamingText("");
    setLiveTask(null);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThreadId,
          prompt: params.prompt,
          modelId: activeModelId,
          agentId: activeAgentId,
          assignAsTask: params.assignAsTask,
          compareModels: params.compareModels,
          compareModelId: params.compareModelId,
          refineOutputId: params.refineOutputId,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Failed to stream response");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const eventLine = rawEvent.match(/^event:\s*(.+)$/m)?.[1];
          const dataLine = rawEvent.match(/^data:\s*(.+)$/m)?.[1];
          if (!eventLine || !dataLine) continue;

          const payload = JSON.parse(dataLine) as Record<string, unknown>;
          if (eventLine === "task") {
            setLiveTask(payload as unknown as AgentTask);
          } else if (eventLine === "delta") {
            accumulated += String(payload.text || "");
            setStreamingText(accumulated);
          } else if (eventLine === "done") {
            const assistantMsg: ChatMessage = {
              id: String(payload.messageId),
              threadId: activeThreadId,
              role: "assistant",
              content: accumulated,
              modelId: String(payload.modelId || activeModelId),
              modelName: String(payload.modelName || ""),
              agentId: payload.agentId ? String(payload.agentId) : null,
              agentName: payload.agentName ? String(payload.agentName) : null,
              tokensUsed: Number(payload.tokensUsed || 0),
              latencyMs: Number(payload.latencyMs || 0),
              outputId: payload.outputId ? String(payload.outputId) : null,
              taskId: payload.taskId ? String(payload.taskId) : null,
              fallbackNotice: payload.fallbackNotice ? String(payload.fallbackNotice) : null,
              isDemo: Boolean(payload.isDemo),
              comparePartner: (payload.comparePartner as CompareResult | null) || null,
              createdAt: new Date().toISOString(),
            };
            setMessages((prev) => [...prev, assistantMsg]);
            setLiveTask(null);
            setRefineOutput(null);
            setLiveStatusAnnouncement(
              payload.outputId ? "Deliverable saved to Outputs." : "Response complete."
            );
            await fetchBootstrap();
          } else if (eventLine === "error") {
            setLiveStatusAnnouncement(`Error: ${String(payload.message || "Request failed")}`);
          }
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          threadId: activeThreadId,
          role: "assistant",
          content: `Request encountered an issue: ${
            err instanceof Error ? err.message : "Unknown error"
          }. Check Connectivity or try a backup cloud model.`,
          modelId: activeModelId,
          modelName: "Router Notice",
          agentId: null,
          agentName: null,
          tokensUsed: 0,
          latencyMs: 0,
          outputId: null,
          taskId: null,
          fallbackNotice: null,
          isDemo: false,
          comparePartner: null,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsStreaming(false);
      setStreamingText("");
    }
  };

  const handleCreateAgent = async (payload: {
    name: string;
    role: string;
    systemPrompt: string;
    preferredModelId: string;
    dailyTokenCap: number;
  }) => {
    await fetch("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    await fetchBootstrap();
    setLiveStatusAnnouncement(`Created agent ${payload.name}.`);
  };

  const handleApproveAgent = async (agentId: string) => {
    await fetch("/api/agents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId, action: "approve" }),
    });
    await fetchBootstrap();
    setLiveStatusAnnouncement("Agent request approved.");
  };

  const handleReviseAgent = async (agent: Agent) => {
    await fetch("/api/agents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: agent.id, action: "revise" }),
    });
    setActiveTab("chat");
    await handleChangeAgent(agent.id);
    setTimeout(() => composerRef.current?.focus(), 40);
  };

  const handleApproveOutput = async (outputId: string) => {
    await fetch("/api/outputs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: outputId, status: "approved" }),
    });
    await fetchBootstrap();
    setLiveStatusAnnouncement("Output marked approved.");
  };

  if (!data) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#FAF9F5] px-4">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-8 w-8 animate-pulse rounded-xl bg-[#C96442]/30" />
          <p className="font-serif text-lg text-[#1A1918]">
            {bootstrapError ? "Could not load VK Manager" : "Loading VK Manager..."}
          </p>
          {bootstrapError && (
            <div className="space-y-2">
              <p className="font-mono text-xs text-[#B91C1C]">{bootstrapError}</p>
              <button
                type="button"
                onClick={() => void fetchBootstrap()}
                className="cursor-pointer rounded-full bg-[#C96442] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#b55636]"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeOutput = data.outputs.find((o) => o.id === openOutputId) || null;
  const pendingApprovalsCount = data.agents.filter((a) => a.pendingApproval !== null).length;

  return (
    <div className="flex h-dvh overflow-hidden bg-[#FAF9F5] text-[#1A1918]">
      {/* Screen-reader centralized status announcer */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatusAnnouncement}
      </div>

      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        threads={data.threads}
        activeThreadId={activeThreadId}
        onSelectThread={(id) => void handleSelectThread(id)}
        onNewThread={() => void handleNewThread()}
        pendingApprovalsCount={pendingApprovalsCount}
        outputsCount={data.outputs.length}
        providers={data.providers}
        colabNodes={data.colabNodes}
        totalTokensConsumed={data.kpis.totalTokensConsumed}
        totalTokensRemaining={data.kpis.totalTokensRemaining}
        connectedKeysCount={data.kpis.connectedKeysCount}
        onOpenConnectivity={() => setConnectivityOpen(true)}
      />

      <main className="min-w-0 flex-1 overflow-hidden">
        {activeTab === "chat" && (
          <ChatView
            messages={messages}
            models={data.models}
            agents={data.agents}
            providers={data.providers}
            colabNodes={data.colabNodes}
            activeModelId={activeModelId}
            onChangeModel={setActiveModelId}
            activeAgentId={activeAgentId}
            onChangeAgent={(id) => void handleChangeAgent(id)}
            totalTokensConsumed={data.kpis.totalTokensConsumed}
            totalTokensRemaining={data.kpis.totalTokensRemaining}
            onSendMessage={handleSendMessage}
            isStreaming={isStreaming}
            streamingText={streamingText}
            liveTask={liveTask}
            outputs={data.outputs}
            onOpenOutput={(id) => setOpenOutputId(id)}
            onOpenConnectivity={() => setConnectivityOpen(true)}
            refineOutput={refineOutput}
            onClearRefineOutput={() => setRefineOutput(null)}
            composerRef={composerRef}
          />
        )}

        {activeTab === "agents" && (
          <AgentsView
            agents={data.agents}
            models={data.models}
            onChatWithAgent={(agent) => {
              setActiveTab("chat");
              void handleChangeAgent(agent.id);
              setTimeout(() => composerRef.current?.focus(), 40);
            }}
            onApproveAgent={handleApproveAgent}
            onReviseAgent={handleReviseAgent}
            onOpenNewAgent={() => setNewAgentOpen(true)}
          />
        )}

        {activeTab === "charts" && <ChartsView charts={data.charts} kpis={data.kpis} />}

        {activeTab === "outputs" && (
          <OutputsView
            outputs={data.outputs}
            agents={data.agents}
            onOpenOutput={(id) => setOpenOutputId(id)}
          />
        )}
      </main>

      <ArtifactDrawer
        output={activeOutput}
        onClose={() => setOpenOutputId(null)}
        onRefineInChat={(out) => {
          setRefineOutput(out);
          setActiveTab("chat");
          setTimeout(() => composerRef.current?.focus(), 40);
        }}
        onApproveOutput={handleApproveOutput}
      />

      <ConnectivityDrawer
        open={connectivityOpen}
        onClose={() => setConnectivityOpen(false)}
        providers={data.providers}
        colabNodes={data.colabNodes}
        models={data.models}
        onRefreshState={fetchBootstrap}
      />

      <NewAgentDialog
        open={newAgentOpen}
        onClose={() => setNewAgentOpen(false)}
        models={data.models}
        onCreateAgent={handleCreateAgent}
      />
    </div>
  );
}
