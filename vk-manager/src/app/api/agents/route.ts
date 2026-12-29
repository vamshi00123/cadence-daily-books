import { NextRequest, NextResponse } from "next/server";
import { getDb, getOrCreateAgentThread, listAgents } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ agents: listAgents() });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    name: string;
    role: string;
    systemPrompt: string;
    preferredModelId: string;
    dailyTokenCap?: number;
  };

  if (!body.name?.trim() || !body.role?.trim()) {
    return NextResponse.json({ error: "Agent name and role are required" }, { status: 400 });
  }

  const db = getDb();
  const baseHandle = body.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "agent";
  const handle = `${baseHandle}-${Math.random().toString(36).slice(2, 5)}`;
  const id = `agent-${Date.now()}`;

  db.prepare(`
    INSERT INTO agents (id, name, handle, role, system_prompt, preferred_model_id, status, daily_token_cap, tokens_used_today, tasks_completed, avg_turnaround_sec, pending_approval_json)
    VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, 0, 0, 15, NULL)
  `).run(
    id,
    body.name.trim(),
    handle,
    body.role.trim(),
    body.systemPrompt?.trim() || `You are ${body.name.trim()}, specializing in ${body.role.trim()}.`,
    body.preferredModelId || "gemini:gemini-3.5-flash-lite",
    Number(body.dailyTokenCap) || 150000
  );

  getOrCreateAgentThread(id);

  return NextResponse.json({ agents: listAgents() }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as {
    agentId: string;
    action: "approve" | "revise" | "toggle_status";
  };
  const db = getDb();

  if (body.action === "approve") {
    db.prepare(`
      UPDATE agents
      SET pending_approval_json = NULL,
          status = 'active',
          tasks_completed = tasks_completed + 1
      WHERE id = ?
    `).run(body.agentId);
  } else if (body.action === "revise") {
    db.prepare(`
      UPDATE agents
      SET pending_approval_json = NULL,
          status = 'idle'
      WHERE id = ?
    `).run(body.agentId);
  } else if (body.action === "toggle_status") {
    db.prepare(`
      UPDATE agents
      SET status = CASE WHEN status = 'active' THEN 'idle' ELSE 'active' END
      WHERE id = ?
    `).run(body.agentId);
  }

  return NextResponse.json({ agents: listAgents() });
}
