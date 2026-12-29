"use client";

import React from "react";
import { AlertCircle, Bot, Check, MessageSquare, Plus } from "lucide-react";
import type { Agent, ModelOption } from "@/lib/types";

interface AgentsViewProps {
  agents: Agent[];
  models: ModelOption[];
  onChatWithAgent: (agent: Agent) => void;
  onApproveAgent: (agentId: string) => Promise<void>;
  onReviseAgent: (agent: Agent) => Promise<void>;
  onOpenNewAgent: () => void;
}

export function AgentsView({
  agents,
  models,
  onChatWithAgent,
  onApproveAgent,
  onReviseAgent,
  onOpenNewAgent,
}: AgentsViewProps) {
  const pendingApprovals = agents.filter((a) => a.pendingApproval !== null);

  const getModelName = (modelId: string) =>
    models.find((m) => m.id === modelId)?.name || modelId;

  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl font-medium text-[#1A1918]">
              Agency Roster &amp; Approvals
            </h1>
            <p className="mt-1 text-sm text-[#6B6860]">
              Dedicated agents bound to your cloud or Google Colab models.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewAgent}
            className="cursor-pointer flex items-center gap-2 rounded-full bg-[#C96442] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#b55636] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Agent</span>
          </button>
        </div>

        {/* Pinned Approval Strip */}
        {pendingApprovals.length > 0 && (
          <section aria-label="Pending Approvals" className="space-y-3">
            {pendingApprovals.map((agent) => (
              <div
                key={agent.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#B45309]/30 bg-white p-5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#B45309]">
                    <AlertCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Approval Needed · {agent.name}</span>
                  </div>
                  <p className="text-[15px] font-medium text-[#1A1918]">
                    {agent.pendingApproval?.summary}
                  </p>
                  <p className="line-clamp-2 text-xs text-[#6B6860]">
                    {agent.pendingApproval?.preview}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onReviseAgent(agent)}
                    className="cursor-pointer rounded-full border border-[#E6E3DA] bg-[#FAF9F5] px-3.5 py-1.5 text-xs font-medium text-[#1A1918] hover:border-[#C96442]"
                  >
                    Revise in Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => void onApproveAgent(agent.id)}
                    className="cursor-pointer flex items-center gap-1.5 rounded-full bg-[#2E7D5B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#25664a]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Clean 2-Column Agent Grid */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {agents.map((agent) => {
            const statusStyle =
              agent.status === "active"
                ? "bg-[#2E7D5B]/10 text-[#2E7D5B]"
                : agent.status === "waiting"
                  ? "bg-[#B45309]/10 text-[#B45309]"
                  : "bg-[#F3F1EA] text-[#6B6860]";

            return (
              <div
                key={agent.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E6E3DA] bg-white p-5 transition hover:border-[#C96442]/45"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F1EA] text-[#1A1918]">
                      <Bot className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-serif text-lg font-medium text-[#1A1918]">
                          {agent.name}
                        </h2>
                        <span className="font-mono text-xs text-[#6B6860]">@{agent.handle}</span>
                      </div>
                      <p className="text-sm text-[#6B6860]">{agent.role}</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusStyle}`}
                  >
                    {agent.status}
                  </span>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[#E6E3DA] pt-3.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="text-[#6B6860]">
                      Model: <span className="font-medium text-[#1A1918]">{getModelName(agent.preferredModelId)}</span>
                    </div>
                    <div className="font-mono text-[#6B6860] tabular-nums">
                      {agent.tasksCompleted} tasks completed
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChatWithAgent(agent)}
                    className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#E6E3DA] bg-[#FAF9F5] px-3.5 py-1.5 text-xs font-medium text-[#1A1918] transition hover:border-[#C96442] hover:text-[#C96442]"
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Chat</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
