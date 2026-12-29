"use client";

import React from "react";
import {
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  MessageSquare,
  Plus,
  Radio,
} from "lucide-react";
import type { ColabNode, ProviderConfig, Thread } from "@/lib/types";

export type NavTab = "chat" | "agents" | "charts" | "outputs";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  threads: Thread[];
  activeThreadId: string;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  pendingApprovalsCount: number;
  outputsCount: number;
  providers: ProviderConfig[];
  colabNodes: ColabNode[];
  totalTokensConsumed: number;
  totalTokensRemaining: number;
  connectedKeysCount: number;
  onOpenConnectivity: () => void;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  pendingApprovalsCount,
  outputsCount,
  providers,
  colabNodes,
  totalTokensConsumed,
  totalTokensRemaining,
  connectedKeysCount,
  onOpenConnectivity,
}: SidebarProps) {
  const connectedCloudCount = providers.filter(
    (p) => p.id !== "colab" && p.status === "connected"
  ).length;
  const colabOnline = colabNodes.some((n) => n.status === "online");

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: "chat", label: "Chat", icon: <MessageSquare className="h-4 w-4" aria-hidden="true" /> },
    {
      id: "agents",
      label: "Agents",
      icon: <Bot className="h-4 w-4" aria-hidden="true" />,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
    { id: "charts", label: "Charts", icon: <BarChart3 className="h-4 w-4" aria-hidden="true" /> },
    {
      id: "outputs",
      label: "Outputs",
      icon: <FolderKanban className="h-4 w-4" aria-hidden="true" />,
      badge: outputsCount > 0 ? outputsCount : undefined,
    },
  ];

  const statusText = colabOnline
    ? "Colab Live"
    : connectedCloudCount > 0
      ? `${connectedCloudCount} Cloud Live`
      : "Preview Mode";

  const statusDotColor = colabOnline
    ? "bg-[#2E7D5B]"
    : connectedCloudCount > 0
      ? "bg-[#2E7D5B]"
      : "bg-[#B45309]";

  return (
    <aside
      aria-label="Primary Sidebar"
      className={`flex shrink-0 flex-col border-r border-[#E6E3DA] bg-[#F3F1EA] transition-[width] duration-200 ${
        collapsed ? "w-[68px]" : "w-[240px]"
      }`}
    >
      {/* Top Brand + Collapse */}
      <div className="flex items-center justify-between px-3.5 py-4 border-b border-[#E6E3DA]/80">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#C96442] text-xs font-semibold text-white">
              VK
            </span>
            <div className="truncate">
              <div className="font-serif text-[17px] font-medium leading-tight text-[#1A1918]">
                VK Manager
              </div>
              <div className="text-[11px] text-[#6B6860]">Unified AI & Colab</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="cursor-pointer rounded-md p-1.5 text-[#6B6860] hover:bg-[#E6E3DA]/60 hover:text-[#1A1918] focus-visible:outline-2 focus-visible:outline-[#C96442]"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={onNewThread}
          className={`cursor-pointer flex w-full items-center gap-2 rounded-lg border border-[#E6E3DA] bg-white px-3 py-2 text-sm font-medium text-[#1A1918] transition hover:border-[#C96442]/50 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[#C96442] ${
            collapsed ? "justify-center px-0" : ""
          }`}
          title="Start a new chat"
        >
          <Plus className="h-4 w-4 text-[#C96442]" aria-hidden="true" />
          {!collapsed && <span>New Chat</span>}
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label="Main Views" className="px-2.5 py-2 space-y-1">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`cursor-pointer flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition focus-visible:outline-2 focus-visible:outline-[#C96442] ${
                isActive
                  ? "bg-white font-medium text-[#1A1918] border border-[#E6E3DA] shadow-[0_1px_2px_rgba(26,25,24,0.04)]"
                  : "text-[#6B6860] hover:bg-[#E6E3DA]/50 hover:text-[#1A1918]"
              } ${collapsed ? "justify-center px-0" : ""}`}
              title={collapsed ? item.label : undefined}
            >
              <span className="flex items-center gap-2.5">
                <span className={isActive ? "text-[#C96442]" : ""}>{item.icon}</span>
                {!collapsed && <span>{item.label}</span>}
              </span>
              {!collapsed && item.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                    item.id === "agents"
                      ? "bg-[#B45309]/12 text-[#B45309]"
                      : "bg-[#E6E3DA] text-[#6B6860]"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Threads List: Split into Agent Chats & General Chats */}
      {!collapsed && (
        <div className="mt-3 flex-1 overflow-y-auto px-3 pb-3 space-y-4">
          <div>
            <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-[#6B6860]">
              Agent Chats
            </div>
            <ul className="space-y-0.5">
              {threads
                .filter((t) => Boolean(t.activeAgentId))
                .map((t) => {
                  const selected = t.id === activeThreadId && activeTab === "chat";
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectThread(t.id);
                          onSelectTab("chat");
                        }}
                        className={`cursor-pointer flex w-full items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-left text-[13px] transition focus-visible:outline-2 focus-visible:outline-[#C96442] ${
                          selected
                            ? "bg-[#E6E3DA]/85 font-medium text-[#1A1918]"
                            : "text-[#6B6860] hover:bg-[#E6E3DA]/40 hover:text-[#1A1918]"
                        }`}
                      >
                        <Bot className="h-3.5 w-3.5 shrink-0 text-[#C96442]" aria-hidden="true" />
                        <span className="truncate">{t.title}</span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>

          <div>
            <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-[#6B6860]">
              General Chats
            </div>
            <ul className="space-y-0.5">
              {threads
                .filter((t) => !t.activeAgentId)
                .map((t) => {
                  const selected = t.id === activeThreadId && activeTab === "chat";
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectThread(t.id);
                          onSelectTab("chat");
                        }}
                        className={`cursor-pointer w-full truncate rounded-md px-2 py-1.5 text-left text-[13px] transition focus-visible:outline-2 focus-visible:outline-[#C96442] ${
                          selected
                            ? "bg-[#E6E3DA]/85 font-medium text-[#1A1918]"
                            : "text-[#6B6860] hover:bg-[#E6E3DA]/40 hover:text-[#1A1918]"
                        }`}
                      >
                        {t.title}
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        </div>
      )}

      {collapsed && <div className="flex-1" />}

      {/* Pinned Token Connectivity Meter */}
      <div className="border-t border-[#E6E3DA] p-3">
        <button
          type="button"
          onClick={onOpenConnectivity}
          className={`cursor-pointer w-full rounded-xl border border-[#E6E3DA] bg-white p-2.5 text-left transition hover:border-[#C96442]/60 focus-visible:outline-2 focus-visible:outline-[#C96442] ${
            collapsed ? "flex justify-center p-2" : ""
          }`}
          title="Open Provider & Google Colab Connectivity"
        >
          {collapsed ? (
            <div className="relative">
              <Radio className="h-4 w-4 text-[#1A1918]" aria-hidden="true" />
              <span
                className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${statusDotColor}`}
              />
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#1A1918]">
                  <span className={`h-2 w-2 rounded-full ${statusDotColor}`} />
                  {statusText}
                </span>
                <span className="font-mono text-[11px] text-[#6B6860] tabular-nums">
                  {connectedKeysCount > 0 || colabOnline
                    ? `${formatCompactTokens(totalTokensRemaining)} left`
                    : "No keys"}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F3F1EA]">
                <div
                  className="h-full rounded-full bg-[#2E7D5B] transition-all"
                  style={{
                    width: `${
                      totalTokensConsumed + totalTokensRemaining > 0
                        ? Math.round(
                            (totalTokensRemaining / (totalTokensConsumed + totalTokensRemaining)) * 100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#6B6860]">
                <span className="font-mono tabular-nums">
                  {formatCompactTokens(totalTokensConsumed)} used
                </span>
                <span className="text-[#C96442] font-medium">Manage Keys</span>
              </div>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
}
