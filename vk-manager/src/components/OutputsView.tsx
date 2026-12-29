"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, FileText, Filter } from "lucide-react";
import type { Agent, OutputDeliverable } from "@/lib/types";

interface OutputsViewProps {
  outputs: OutputDeliverable[];
  agents: Agent[];
  onOpenOutput: (outputId: string) => void;
}

export function OutputsView({ outputs, agents, onOpenOutput }: OutputsViewProps) {
  const [agentFilter, setAgentFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    return outputs.filter((o) => {
      if (agentFilter !== "all" && o.agentId !== agentFilter) return false;
      if (typeFilter !== "all" && o.type !== typeFilter) return false;
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      return true;
    });
  }, [outputs, agentFilter, typeFilter, statusFilter]);

  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl font-medium text-[#1A1918]">
              Outputs Vault
            </h1>
            <p className="mt-1 text-sm text-[#6B6860]">
              Structured deliverables created by your AI models and agency agents.
            </p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="flex items-center gap-1 text-[#6B6860]">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              Filter:
            </span>
            <select
              aria-label="Filter by agent"
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="cursor-pointer rounded-full border border-[#E6E3DA] bg-white px-3 py-1.5 text-[#1A1918] focus:outline-none"
            >
              <option value="all">All Agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by deliverable type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="cursor-pointer rounded-full border border-[#E6E3DA] bg-white px-3 py-1.5 text-[#1A1918] focus:outline-none"
            >
              <option value="all">All Types</option>
              <option value="report">Report</option>
              <option value="strategy">Strategy</option>
              <option value="code">Code</option>
              <option value="copy">Copy</option>
              <option value="research">Research</option>
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="cursor-pointer rounded-full border border-[#E6E3DA] bg-white px-3 py-1.5 text-[#1A1918] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="ready">Ready</option>
              <option value="approved">Approved</option>
              <option value="draft">Draft</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E6E3DA] bg-white p-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#6B6860]/60" aria-hidden="true" />
            <p className="mt-3 font-serif text-lg text-[#1A1918]">No matching deliverables</p>
            <p className="mt-1 text-sm text-[#6B6860]">
              Turn on <strong>Assign as Task</strong> in Chat to automatically save deliverables here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E6E3DA] rounded-2xl border border-[#E6E3DA] bg-white">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenOutput(item.id)}
                className="cursor-pointer flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-[#FAF9F5] focus-visible:outline-2 focus-visible:outline-[#C96442]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-[17px] font-medium text-[#1A1918]">
                      {item.title}
                    </h2>
                    <span className="rounded-full bg-[#F3F1EA] px-2 py-0.5 text-[11px] font-medium capitalize text-[#6B6860]">
                      {item.type}
                    </span>
                    {item.status === "approved" && (
                      <span className="flex items-center gap-1 rounded-full bg-[#2E7D5B]/10 px-2 py-0.5 text-[11px] font-medium text-[#2E7D5B]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Approved
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-1 text-sm text-[#6B6860]">{item.summary}</p>
                  <div className="text-xs text-[#6B6860]">
                    {item.agentName} · {item.modelName} ·{" "}
                    {new Date(item.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium text-[#C96442]">Read →</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
