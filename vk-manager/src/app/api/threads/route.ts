import { NextRequest, NextResponse } from "next/server";
import { getDb, getOrCreateAgentThread, listMessages, listThreads } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const agentId = req.nextUrl.searchParams.get("agentId");
  const requestedThreadId = req.nextUrl.searchParams.get("threadId");

  if (agentId) {
    const thread = getOrCreateAgentThread(agentId);
    const threadId = thread?.id || "thread-main";
    return NextResponse.json({
      thread,
      threads: listThreads(),
      messages: listMessages(threadId),
    });
  }

  const threads = listThreads();
  const threadId = requestedThreadId || "thread-main";
  const thread = threads.find((t) => t.id === threadId) || null;
  return NextResponse.json({
    thread,
    threads,
    messages: listMessages(threadId),
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    title?: string;
    activeModelId?: string;
    activeAgentId?: string | null;
  };
  const db = getDb();
  const id = `thread-${Date.now()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO threads (id, title, active_model_id, active_agent_id, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    id,
    body.title?.trim() || "New Conversation",
    body.activeModelId || "gemini:gemini-3.5-flash-lite",
    body.activeAgentId || null,
    now
  );

  const threads = listThreads();
  const thread = threads.find((t) => t.id === id) || null;
  return NextResponse.json({
    threadId: id,
    thread,
    threads,
    messages: listMessages(id),
  });
}
