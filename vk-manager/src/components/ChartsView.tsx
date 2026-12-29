"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartDataBundle } from "@/lib/types";

interface ChartsViewProps {
  charts: ChartDataBundle;
  kpis: {
    outputsThisWeek: number;
    activeAgents: number;
    totalTokensConsumed: number;
    totalTokensRemaining: number;
    connectedKeysCount: number;
  };
}

function formatTokenShort(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function ChartsView({ charts, kpis }: ChartsViewProps) {
  return (
    <div className="h-full overflow-y-auto px-6 py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <h1 className="font-serif text-2xl font-medium text-[#1A1918]">
            Agency Performance &amp; Connectivity
          </h1>
          <p className="mt-1 text-sm text-[#6B6860]">
            Calm, high-signal overview of deliverables, agent turnaround, and provider token health.
          </p>
        </div>

        {/* Top KPI Strip (3 minimal numbers only) */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#6B6860]">
              Tokens Consumed (Active Keys)
            </div>
            <div className="mt-2 font-mono text-3xl font-semibold text-[#C96442] tabular-nums">
              {formatTokenShort(kpis.totalTokensConsumed)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#6B6860]">
              Tokens Left ({kpis.connectedKeysCount} API {kpis.connectedKeysCount === 1 ? "Key" : "Keys"})
            </div>
            <div className="mt-2 font-mono text-3xl font-semibold text-[#2E7D5B] tabular-nums">
              {formatTokenShort(kpis.totalTokensRemaining)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-5">
            <div className="text-xs font-medium uppercase tracking-wider text-[#6B6860]">
              Outputs Delivered
            </div>
            <div className="mt-2 font-mono text-3xl font-semibold text-[#1A1918] tabular-nums">
              {kpis.outputsThisWeek}
            </div>
          </div>
        </div>

        {/* Chart 1: Outputs Delivered Over Time */}
        <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
          <div className="mb-4">
            <h2 className="font-serif text-lg font-medium text-[#1A1918]">
              Outputs Delivered Over Time
            </h2>
            <p className="text-xs text-[#6B6860]">Daily completed deliverables vs. total runs</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.outputsOverTime} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#E6E3DA" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "#6B6860", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#6B6860", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E6E3DA",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="tasks"
                  name="Agent Runs"
                  stroke="#6B6860"
                  strokeDasharray="4 4"
                  fill="#F3F1EA"
                  fillOpacity={0.7}
                />
                <Area
                  type="monotone"
                  dataKey="outputs"
                  name="Outputs Saved"
                  stroke="#C96442"
                  strokeWidth={2}
                  fill="#C96442"
                  fillOpacity={0.14}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2 & 3 Split */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
            <div className="mb-4">
              <h2 className="font-serif text-lg font-medium text-[#1A1918]">
                Agent Performance
              </h2>
              <p className="text-xs text-[#6B6860]">Completed tasks per agent</p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={charts.agentPerformance}
                  margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                >
                  <CartesianGrid stroke="#E6E3DA" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#6B6860", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fill: "#1A1918", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E6E3DA",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="completed" name="Tasks Completed" fill="#C96442" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
            <div className="mb-4">
              <h2 className="font-serif text-lg font-medium text-[#1A1918]">
                Token Connectivity &amp; Burn
              </h2>
              <p className="text-xs text-[#6B6860]">
                Consumed vs. remaining tokens across your saved API keys (in thousands)
              </p>
            </div>
            {charts.providerBurn.length === 0 ? (
              <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-[#E6E3DA] bg-[#FAF9F5] px-4 text-center text-sm text-[#6B6860]">
                Add an API key or connect Colab in Connectivity to track live token burn and remaining quota.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={charts.providerBurn}
                    margin={{ top: 4, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#E6E3DA" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: "#6B6860", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: "#6B6860", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        borderColor: "#E6E3DA",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="usedK" name="Consumed (K)" stackId="a" fill="#C96442" />
                    <Bar dataKey="remainingK" name="Left (K)" stackId="a" fill="#2E7D5B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
