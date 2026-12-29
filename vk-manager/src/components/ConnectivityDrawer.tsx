"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Cpu, KeyRound, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { ColabNode, ModelOption, ProviderConfig } from "@/lib/types";

interface ConnectivityDrawerProps {
  open: boolean;
  onClose: () => void;
  providers: ProviderConfig[];
  colabNodes: ColabNode[];
  models: ModelOption[];
  onRefreshState: () => Promise<void>;
}

const COLAB_QUICK_SNIPPET = `!pip install -q fastapi uvicorn transformers accelerate torch
# Upload colab/vk_colab_bridge.py from your VK Manager folder, then run:
import os
os.environ['VK_MODEL_ID'] = 'Qwen/Qwen2.5-1.5B-Instruct'
os.environ['VK_COLAB_SECRET'] = 'vk-colab-dev-secret'
!python vk_colab_bridge.py`;

export function ConnectivityDrawer({
  open,
  onClose,
  providers,
  colabNodes,
  models,
  onRefreshState,
}: ConnectivityDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [baseUrlDrafts, setBaseUrlDrafts] = useState<Record<string, string>>({});
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Colab connection inputs
  const [bundleJson, setBundleJson] = useState("");
  const [tunnelUrl, setTunnelUrl] = useState(colabNodes[0]?.tunnelUrl || "");
  const [colabToken, setColabToken] = useState("");
  const [colabModelsText, setColabModelsText] = useState(
    colabNodes[0]?.loadedModels.join(", ") || "llama3.2"
  );
  const [colabBusy, setColabBusy] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (colabNodes[0]) {
        setTunnelUrl(colabNodes[0].tunnelUrl || "");
        setColabModelsText(colabNodes[0].loadedModels.join(", ") || "llama3.2");
      }
      const custom = providers.find((p) => p.id === "custom");
      if (custom) {
        setBaseUrlDrafts((prev) => ({
          ...prev,
          custom: prev.custom ?? custom.baseUrl ?? "",
        }));
        setModelDrafts((prev) => ({
          ...prev,
          custom: prev.custom ?? custom.defaultModel ?? "",
        }));
      }
      if (!dialog.open) dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, colabNodes, providers]);

  const handleSaveProvider = async (providerId: string) => {
    setBusyProvider(providerId);
    setStatusBanner(null);
    try {
      const parsedQuota = Number(quotaDrafts[providerId]);
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          providerId,
          apiKey: keyDrafts[providerId],
          totalQuotaTokens: parsedQuota > 0 ? parsedQuota : undefined,
          baseUrl: providerId === "custom" ? baseUrlDrafts.custom : undefined,
          defaultModel: providerId === "custom" ? modelDrafts.custom : undefined,
        }),
      });
      const data = (await res.json()) as { testResult?: { message?: string } };
      setStatusBanner(data.testResult?.message || `Saved ${providerId} configuration.`);
      setKeyDrafts((prev) => ({ ...prev, [providerId]: "" }));
      await onRefreshState();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleResetUsage = async (providerId: string) => {
    setBusyProvider(providerId);
    try {
      await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_usage", providerId }),
      });
      setStatusBanner(`Reset consumed token counter for ${providerId}.`);
      await onRefreshState();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleTestProvider = async (providerId: string) => {
    setBusyProvider(providerId);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", providerId }),
      });
      const data = (await res.json()) as { result?: { message?: string } };
      setStatusBanner(data.result?.message || "Connection test complete.");
      await onRefreshState();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleToggleFallback = async (provider: ProviderConfig) => {
    await fetch("/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save",
        providerId: provider.id,
        autoFallback: !provider.autoFallback,
      }),
    });
    await onRefreshState();
  };

  const handleConnectColab = async (e: React.FormEvent) => {
    e.preventDefault();
    setColabBusy(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/colab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundleJson: bundleJson.trim() || undefined,
          tunnelUrl: tunnelUrl.trim() || undefined,
          authToken: colabToken.trim() || undefined,
          models: colabModelsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        ping?: { ok?: boolean; message?: string; latencyMs?: number };
      };
      if (!res.ok) {
        setStatusBanner(data.error || "Could not connect Colab node.");
      } else {
        setStatusBanner(
          data.ping?.ok
            ? `Colab GPU connected (${data.ping.latencyMs}ms)! Models are now live in the Chat switcher.`
            : `Colab saved, but ping reported: ${data.ping?.message}`
        );
        setBundleJson("");
      }
      await onRefreshState();
    } finally {
      setColabBusy(false);
    }
  };

  const copyColabSnippet = async () => {
    await navigator.clipboard.writeText(COLAB_QUICK_SNIPPET);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1800);
  };

  const cloudProviders = providers
    .filter((p) => p.id !== "colab")
    .sort((a, b) => (a.id === "custom" ? -1 : b.id === "custom" ? 1 : 0));
  const primaryColab = colabNodes[0];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="connectivity-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-[94vw] border-l border-[#E6E3DA] bg-[#FAF9F5] p-0 shadow-2xl sm:w-[540px]"
    >
      <div className="flex h-full flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E6E3DA] bg-white px-6 py-4">
          <div>
            <h1 id="connectivity-title" className="font-serif text-xl font-medium text-[#1A1918]">
              Connectivity &amp; Google Colab Bridge
            </h1>
            <p className="text-xs text-[#6B6860]">
              Server-side routing prevents browser CORS errors and auto-switches when a node sleeps.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connectivity drawer"
            className="cursor-pointer rounded-lg p-1.5 text-[#6B6860] hover:bg-[#F3F1EA]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#C96442]/30 bg-white px-4 py-2.5 text-xs font-medium text-[#1A1918]"
            >
              {statusBanner}
            </div>
          )}

          {/* Google Colab GPU Section */}
          <section className="rounded-2xl border border-[#E6E3DA] bg-white p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C96442]/10 text-[#C96442]">
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-serif text-base font-medium text-[#1A1918]">
                    Google Colab GPU Bridge
                  </h2>
                  <p className="text-xs text-[#6B6860]">
                    {primaryColab?.gpuName || "Tesla T4"} ·{" "}
                    {primaryColab?.status === "online"
                      ? `Online (${primaryColab.latencyMs ?? 0}ms)`
                      : "Offline — paste tunnel bundle below"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleTestProvider("colab")}
                disabled={busyProvider === "colab"}
                className="cursor-pointer flex items-center gap-1 rounded-full border border-[#E6E3DA] px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#C96442]"
              >
                <RefreshCw className={`h-3 w-3 ${busyProvider === "colab" ? "animate-spin" : ""}`} />
                <span>Ping</span>
              </button>
            </div>

            <form onSubmit={handleConnectColab} className="space-y-3 border-t border-[#E6E3DA] pt-3">
              <div>
                <label htmlFor="colab-bundle" className="block text-xs font-medium text-[#1A1918]">
                  Option A: Paste 1-Click JSON Bundle from Colab
                </label>
                <textarea
                  id="colab-bundle"
                  rows={2}
                  value={bundleJson}
                  onChange={(e) => setBundleJson(e.target.value)}
                  placeholder='{"tunnelUrl":"https://...trycloudflare.com","authToken":"vk-...","models":["Qwen/Qwen2.5-1.5B-Instruct"]}'
                  className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-3 py-2 font-mono text-xs text-[#1A1918] focus:border-[#C96442] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label htmlFor="colab-url" className="block text-xs font-medium text-[#6B6860]">
                    Or Tunnel URL
                  </label>
                  <input
                    id="colab-url"
                    type="url"
                    value={tunnelUrl}
                    onChange={(e) => setTunnelUrl(e.target.value)}
                    placeholder="https://xxxx.trycloudflare.com"
                    className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-3 py-1.5 font-mono text-xs focus:border-[#C96442] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="colab-secret" className="block text-xs font-medium text-[#6B6860]">
                    Bearer Secret (leave blank for Ollama)
                  </label>
                  <input
                    id="colab-secret"
                    type="password"
                    value={colabToken}
                    onChange={(e) => setColabToken(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-3 py-1.5 font-mono text-xs focus:border-[#C96442] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="colab-models" className="block text-xs font-medium text-[#6B6860]">
                  Loaded Colab Models (comma-separated)
                </label>
                <input
                  id="colab-models"
                  type="text"
                  value={colabModelsText}
                  onChange={(e) => setColabModelsText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-3 py-1.5 font-mono text-xs focus:border-[#C96442] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void copyColabSnippet()}
                  className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#E6E3DA] px-3 py-1.5 text-xs font-medium text-[#6B6860] hover:text-[#1A1918]"
                >
                  {copiedSnippet ? <Check className="h-3.5 w-3.5 text-[#2E7D5B]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedSnippet ? "Copied Colab Cell" : "Copy Colab Cell"}</span>
                </button>
                <button
                  type="submit"
                  disabled={colabBusy}
                  className="cursor-pointer rounded-full bg-[#C96442] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#b55636] disabled:opacity-50"
                >
                  {colabBusy ? "Connecting..." : "Connect & Verify Colab"}
                </button>
              </div>
            </form>
          </section>

          {/* Cloud & Open-Source API Providers */}
          <section className="space-y-3">
            <h2 className="font-serif text-base font-medium text-[#1A1918]">
              Cloud &amp; Hosted Open-Source Providers (BYOK)
            </h2>

            {cloudProviders.map((p) => {
              const pct = Math.min(
                100,
                Math.round((p.remainingTokens / Math.max(1, p.totalQuotaTokens)) * 100)
              );
              const badgeColor =
                p.status === "connected"
                  ? "bg-[#2E7D5B]/10 text-[#2E7D5B]"
                  : p.status === "degraded"
                    ? "bg-[#B45309]/10 text-[#B45309]"
                    : "bg-[#F3F1EA] text-[#6B6860]";

              return (
                <div key={p.id} className="rounded-2xl border border-[#E6E3DA] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#1A1918]">{p.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${badgeColor}`}>
                          {p.status}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#6B6860] tabular-nums">
                        {p.hasKey ? (
                          <>
                            <span className="text-[#C96442]">{p.usedTokens.toLocaleString()}</span> used ·{" "}
                            <span className="text-[#2E7D5B]">{p.remainingTokens.toLocaleString()}</span> left
                            {p.latencyMs ? ` · ${p.latencyMs}ms` : ""}
                          </>
                        ) : (
                          <span>No API key saved yet</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleTestProvider(p.id)}
                      disabled={busyProvider === p.id}
                      className="cursor-pointer rounded-full border border-[#E6E3DA] px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#C96442]"
                    >
                      {busyProvider === p.id ? "Testing..." : "Test"}
                    </button>
                  </div>

                  {/* Quota Bar */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3F1EA]">
                    <div
                      className="h-full rounded-full bg-[#2E7D5B]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {/* Custom / FreeLLM Base URL + Model ID */}
                  {p.id === "custom" && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label htmlFor="freellm-url" className="block text-[11px] font-medium text-[#6B6860]">
                          Base URL
                        </label>
                        <input
                          id="freellm-url"
                          type="url"
                          value={baseUrlDrafts.custom ?? p.baseUrl ?? ""}
                          onChange={(e) =>
                            setBaseUrlDrafts((prev) => ({ ...prev, custom: e.target.value }))
                          }
                          placeholder="https://api.example.com/v1"
                          className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs text-[#1A1918] focus:border-[#C96442] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="freellm-model" className="block text-[11px] font-medium text-[#6B6860]">
                          Model ID
                        </label>
                        <input
                          id="freellm-model"
                          type="text"
                          value={modelDrafts.custom ?? p.defaultModel ?? ""}
                          onChange={(e) =>
                            setModelDrafts((prev) => ({ ...prev, custom: e.target.value }))
                          }
                          placeholder="e.g. llama-3.3-70b"
                          className="mt-1 w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] px-2.5 py-1.5 font-mono text-xs text-[#1A1918] focus:border-[#C96442] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* API Key Input */}
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <KeyRound
                        className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#6B6860]"
                        aria-hidden="true"
                      />
                      <input
                        type="password"
                        aria-label={`${p.name} API key`}
                        value={keyDrafts[p.id] ?? ""}
                        onChange={(e) =>
                          setKeyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder={p.hasKey ? `Saved: ${p.apiKeyMasked}` : "Paste API key..."}
                        className="w-full rounded-lg border border-[#E6E3DA] bg-[#FAF9F5] py-1.5 pl-8 pr-3 font-mono text-xs text-[#1A1918] focus:border-[#C96442] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={
                        (p.id !== "custom" && !keyDrafts[p.id]?.trim()) ||
                        (p.id === "custom" &&
                          !keyDrafts[p.id]?.trim() &&
                          !baseUrlDrafts.custom?.trim() &&
                          !modelDrafts.custom?.trim()) ||
                        busyProvider === p.id
                      }
                      onClick={() => void handleSaveProvider(p.id)}
                      className="cursor-pointer rounded-lg bg-[#1A1918] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33312f] disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>

                  {/* Quota & Reset Row (shown when API key is configured) */}
                  {p.hasKey && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <label htmlFor={`quota-${p.id}`} className="text-[#6B6860]">
                        Key Quota:
                      </label>
                      <input
                        id={`quota-${p.id}`}
                        type="number"
                        min={1000}
                        step={10000}
                        value={quotaDrafts[p.id] ?? String(p.totalQuotaTokens)}
                        onChange={(e) =>
                          setQuotaDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className="w-28 rounded-md border border-[#E6E3DA] bg-[#FAF9F5] px-2 py-1 font-mono text-[11px] text-[#1A1918] focus:border-[#C96442] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveProvider(p.id)}
                        className="cursor-pointer rounded-md border border-[#E6E3DA] px-2 py-1 font-medium text-[#1A1918] hover:border-[#C96442]"
                      >
                        Set Quota
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResetUsage(p.id)}
                        className="cursor-pointer ml-auto text-[#6B6860] hover:text-[#C96442]"
                      >
                        Reset Counter
                      </button>
                    </div>
                  )}

                  {/* Auto-Fallback */}
                  <div className="flex items-center justify-between text-xs text-[#6B6860]">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2E7D5B]" aria-hidden="true" />
                      Auto-fallback if rate-limited ({models.find((m) => m.id === p.fallbackModelId)?.name || "Cloud Backup"})
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={p.autoFallback}
                      onClick={() => void handleToggleFallback(p)}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        p.autoFallback
                          ? "bg-[#2E7D5B]/12 text-[#2E7D5B]"
                          : "bg-[#F3F1EA] text-[#6B6860]"
                      }`}
                    >
                      {p.autoFallback ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      </div>
    </dialog>
  );
}
