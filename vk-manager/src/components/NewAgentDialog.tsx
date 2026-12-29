"use client";

import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ModelOption } from "@/lib/types";

interface NewAgentDialogProps {
  open: boolean;
  onClose: () => void;
  models: ModelOption[];
  onCreateAgent: (payload: {
    name: string;
    role: string;
    systemPrompt: string;
    preferredModelId: string;
    dailyTokenCap: number;
  }) => Promise<void>;
}

export function NewAgentDialog({
  open,
  onClose,
  models,
  onCreateAgent,
}: NewAgentDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [preferredModelId, setPreferredModelId] = useState(
    models[0]?.id || "gemini:gemini-3.5-flash-lite"
  );
  const [dailyTokenCap, setDailyTokenCap] = useState(150000);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !role.trim()) return;
    setSubmitting(true);
    try {
      await onCreateAgent({
        name: name.trim(),
        role: role.trim(),
        systemPrompt: systemPrompt.trim(),
        preferredModelId,
        dailyTokenCap,
      });
      setName("");
      setRole("");
      setSystemPrompt("");
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="new-agent-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-[#E6E3DA] bg-[#FAF9F5] p-0 shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-[#E6E3DA] bg-white px-6 py-4">
        <h1 id="new-agent-title" className="font-serif text-xl font-medium text-[#1A1918]">
          Create Custom Agent
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close new agent modal"
          className="cursor-pointer rounded-lg p-1.5 text-[#6B6860] hover:bg-[#F3F1EA]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-6">
        <div>
          <label htmlFor="agent-name" className="block text-xs font-medium text-[#1A1918]">
            Agent Name
          </label>
          <input
            id="agent-name"
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Literature Reviewer"
            className="mt-1.5 w-full rounded-xl border border-[#E6E3DA] bg-white px-3.5 py-2 text-sm text-[#1A1918] focus:border-[#C96442] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="agent-role" className="block text-xs font-medium text-[#1A1918]">
            Role / Specialty
          </label>
          <input
            id="agent-role"
            type="text"
            required
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="e.g., Summarizes papers & extracts structured claims"
            className="mt-1.5 w-full rounded-xl border border-[#E6E3DA] bg-white px-3.5 py-2 text-sm text-[#1A1918] focus:border-[#C96442] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="agent-model" className="block text-xs font-medium text-[#1A1918]">
              Preferred Model
            </label>
            <select
              id="agent-model"
              value={preferredModelId}
              onChange={(e) => setPreferredModelId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#E6E3DA] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#C96442] focus:outline-none"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="agent-cap" className="block text-xs font-medium text-[#1A1918]">
              Daily Token Cap
            </label>
            <input
              id="agent-cap"
              type="number"
              min={10000}
              step={10000}
              value={dailyTokenCap}
              onChange={(e) => setDailyTokenCap(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border border-[#E6E3DA] bg-white px-3.5 py-2 font-mono text-sm text-[#1A1918] focus:border-[#C96442] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="agent-prompt" className="block text-xs font-medium text-[#1A1918]">
            System Instructions
          </label>
          <textarea
            id="agent-prompt"
            rows={4}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="Describe how this agent reasons, formats outputs, and when it should ask for approval..."
            className="mt-1.5 w-full rounded-xl border border-[#E6E3DA] bg-white px-3.5 py-2 text-sm text-[#1A1918] focus:border-[#C96442] focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border border-[#E6E3DA] bg-white px-4 py-2 text-xs font-medium text-[#6B6860] hover:text-[#1A1918]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="cursor-pointer rounded-full bg-[#C96442] px-5 py-2 text-xs font-medium text-white hover:bg-[#b55636] disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create Agent"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
