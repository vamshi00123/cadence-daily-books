"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, MessageSquare, X } from "lucide-react";
import { MarkdownView } from "@/lib/markdown";
import type { OutputDeliverable } from "@/lib/types";

interface ArtifactDrawerProps {
  output: OutputDeliverable | null;
  onClose: () => void;
  onRefineInChat: (output: OutputDeliverable) => void;
  onApproveOutput: (outputId: string) => Promise<void>;
}

export function ArtifactDrawer({
  output,
  onClose,
  onRefineInChat,
  onApproveOutput,
}: ArtifactDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (output && !dialog.open) {
      dialog.showModal();
    } else if (!output && dialog.open) {
      dialog.close();
    }
  }, [output]);

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!output) return;
    const blob = new Blob([output.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${output.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="artifact-reader-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-[92vw] border-l border-[#E6E3DA] bg-[#FAF9F5] p-0 shadow-2xl sm:w-[45vw] sm:min-w-[440px]"
    >
      {output && (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#E6E3DA] bg-white px-6 py-4">
            <div className="min-w-0">
              <div className="text-xs font-medium uppercase tracking-wider text-[#C96442]">
                {output.type} · {output.agentName}
              </div>
              <h1
                id="artifact-reader-title"
                className="mt-1 font-serif text-xl font-medium text-[#1A1918]"
              >
                {output.title}
              </h1>
              <div className="mt-1 text-xs text-[#6B6860]">
                Generated with {output.modelName} ·{" "}
                {new Date(output.createdAt).toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close artifact reader"
              className="cursor-pointer rounded-lg p-1.5 text-[#6B6860] hover:bg-[#F3F1EA] hover:text-[#1A1918]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#E6E3DA] bg-[#F3F1EA]/70 px-6 py-2.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#E6E3DA] bg-white px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#C96442]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#2E7D5B]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#E6E3DA] bg-white px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#C96442]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .md</span>
            </button>
            {output.status !== "approved" && (
              <button
                type="button"
                onClick={() => void onApproveOutput(output.id)}
                className="cursor-pointer flex items-center gap-1.5 rounded-full border border-[#2E7D5B]/30 bg-[#2E7D5B]/10 px-3 py-1 text-xs font-medium text-[#2E7D5B] hover:bg-[#2E7D5B]/20"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Mark Approved</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRefineInChat(output);
                onClose();
              }}
              className="cursor-pointer ml-auto flex items-center gap-1.5 rounded-full bg-[#C96442] px-3.5 py-1 text-xs font-medium text-white hover:bg-[#b55636]"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Refine in Chat</span>
            </button>
          </div>

          {/* Markdown Body */}
          <div className="flex-1 overflow-y-auto px-6 py-6">
            <div className="rounded-2xl border border-[#E6E3DA] bg-white p-6">
              <MarkdownView content={output.content} />
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
