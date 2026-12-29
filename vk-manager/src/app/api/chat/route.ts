import { NextRequest, NextResponse } from "next/server";
import { getDb, listAgents, listModels, listOutputs, listTasks } from "@/lib/db";
import { runModelWithFallback, type CompletionMessage } from "@/lib/providers";

export const dynamic = "force-dynamic";

interface ChatRequestBody {
  threadId?: string;
  prompt: string;
  modelId: string;
  agentId?: string | null;
  assignAsTask?: boolean;
  compareModels?: boolean;
  compareModelId?: string | null;
  refineOutputId?: string | null;
}

function encodeSse(event: string, data: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function inferOutputType(prompt: string): "report" | "strategy" | "code" | "copy" | "research" {
  const lower = prompt.toLowerCase();
  if (/(code|api|script|sql|function|bug|python|react|typescript)/.test(lower)) return "code";
  if (/(strategy|plan|roadmap|launch|growth)/.test(lower)) return "strategy";
  if (/(email|copy|post|tweet|announcement|landing|pitch)/.test(lower)) return "copy";
  if (/(research|compare|analyze|audit|benchmark)/.test(lower)) return "research";
  return "report";
}

export async function POST(req: NextRequest) {
  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json({ error: "Prompt cannot be empty" }, { status: 400 });
  }

  const threadId = body.threadId || "thread-main";
  const db = getDb();
  const agents = listAgents();
  const models = listModels();

  // Detect /assign command or toggle
  const isSlashAssign = prompt.startsWith("/assign ");
  const cleanPrompt = isSlashAssign ? prompt.slice(8).trim() : prompt;
  const assignAsTask = Boolean(body.assignAsTask || isSlashAssign);

  // Detect @handle mention in prompt
  const mentionMatch = cleanPrompt.match(/@([a-zA-Z0-9_-]+)/);
  const mentionedAgent = mentionMatch
    ? agents.find((a) => a.handle.toLowerCase() === mentionMatch[1].toLowerCase())
    : null;
  const activeAgent =
    mentionedAgent ||
    (body.agentId ? agents.find((a) => a.id === body.agentId) || null : null);

  // Determine model (explicit user selection > agent preferred model > default)
  const selectedModelId =
    body.modelId || activeAgent?.preferredModelId || models[0]?.id || "gemini:gemini-3.5-flash-lite";

  // Save user message immediately
  const now = new Date().toISOString();
  const userMsgId = `msg-${Date.now()}-u`;
  db.prepare(`
    INSERT INTO messages (id, thread_id, role, content, model_id, model_name, agent_id, agent_name, tokens_used, latency_ms, output_id, task_id, fallback_notice, is_demo, compare_partner_json, created_at)
    VALUES (?, ?, 'user', ?, ?, NULL, ?, ?, 0, 0, NULL, NULL, NULL, 0, NULL, ?)
  `).run(
    userMsgId,
    threadId,
    prompt,
    selectedModelId,
    activeAgent?.id || null,
    activeAgent?.name || null,
    now
  );

  // Fetch recent conversation history for context
  const historyRows = db
    .prepare("SELECT role, content FROM messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 10")
    .all(threadId) as Array<{ role: string; content: string }>;
  const history = historyRows
    .reverse()
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  const completionMessages: CompletionMessage[] = [];
  const systemParts: string[] = [
    "You are inside VK Manager, a calm, minimalist workspace. Format responses with clean Markdown headings, bullet lists, or code blocks.",
  ];
  if (activeAgent) {
    systemParts.push(
      `Act as ${activeAgent.name} (${activeAgent.role}). ${activeAgent.systemPrompt}`
    );
  }
  if (assignAsTask) {
    systemParts.push(
      "The user assigned this as a structured Deliverable Task. Produce a thorough, polished, ready-to-save document with a clear title heading (# Title) and actionable sections."
    );
  }
  if (body.refineOutputId) {
    const existing = listOutputs().find((o) => o.id === body.refineOutputId);
    if (existing) {
      systemParts.push(
        `The user is refining the existing deliverable "${existing.title}":\n\n${existing.content.slice(0, 3000)}`
      );
    }
  }
  completionMessages.push({ role: "system", content: systemParts.join("\n\n") });
  completionMessages.push(...history);

  const stream = new ReadableStream({
    async start(controller) {
      try {
        let taskId: string | null = null;
        if (assignAsTask) {
          taskId = `task-${Date.now()}`;
          const taskAgent = activeAgent || agents[0];
          const taskTitle = cleanPrompt.slice(0, 64) + (cleanPrompt.length > 64 ? "..." : "");
          db.prepare(`
            INSERT INTO tasks (id, title, prompt, agent_id, agent_name, model_id, status, progress, step_label, output_id, colab_node_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'running', 35, 'Synthesizing deliverable...', NULL, NULL, ?, ?)
          `).run(
            taskId,
            taskTitle,
            cleanPrompt,
            taskAgent.id,
            taskAgent.name,
            selectedModelId,
            now,
            now
          );
          controller.enqueue(
            encodeSse("task", {
              id: taskId,
              title: taskTitle,
              agentName: taskAgent.name,
              status: "running",
              progress: 35,
              stepLabel: "Synthesizing deliverable...",
            })
          );
        }

        // Run primary completion (and optional Compare Model in parallel)
        const primaryPromise = runModelWithFallback({
          requestedModelId: selectedModelId,
          messages: completionMessages,
          agentId: activeAgent?.id || null,
          agentName: activeAgent?.name || null,
          agentHandle: activeAgent?.handle || null,
          assignAsTask,
        });

        const compareTargetId =
          body.compareModels && body.compareModelId && body.compareModelId !== selectedModelId
            ? body.compareModelId
            : body.compareModels
              ? models.find((m) => m.id !== selectedModelId)?.id || null
              : null;

        const comparePromise = compareTargetId
          ? runModelWithFallback({
              requestedModelId: compareTargetId,
              messages: completionMessages,
              agentId: activeAgent?.id || null,
              agentName: activeAgent?.name || null,
              agentHandle: activeAgent?.handle || null,
              assignAsTask: false,
            })
          : Promise.resolve(null);

        const [primaryRes, compareRes] = await Promise.all([primaryPromise, comparePromise]);

        // Stream tokens progressively so UI feels responsive and alive
        const words = primaryRes.content.split(/(\s+)/);
        const chunkSize = 6;
        for (let i = 0; i < words.length; i += chunkSize) {
          const chunk = words.slice(i, i + chunkSize).join("");
          controller.enqueue(encodeSse("delta", { text: chunk }));
          await new Promise((r) => setTimeout(r, 12));
        }

        // Save deliverable if Assign as Task was active
        let outputId: string | null = null;
        if (assignAsTask && taskId) {
          outputId = `out-${Date.now()}`;
          const taskAgent = activeAgent || agents[0];
          const firstHeading = primaryRes.content.match(/^#\s+(.+)$/m)?.[1]?.trim();
          const title =
            firstHeading ||
            cleanPrompt.slice(0, 60) + (cleanPrompt.length > 60 ? "..." : "");
          const summary = primaryRes.content
            .replace(/[#>*`]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 150);

          const finishedAt = new Date().toISOString();
          db.prepare(`
            INSERT INTO outputs (id, title, type, agent_id, agent_name, model_name, status, content, summary, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
          `).run(
            outputId,
            title,
            inferOutputType(cleanPrompt),
            taskAgent.id,
            taskAgent.name,
            primaryRes.modelName,
            primaryRes.content,
            summary || "Completed deliverable generated in VK Manager.",
            finishedAt
          );

          db.prepare(`
            UPDATE tasks
            SET status = 'completed', progress = 100, step_label = 'Saved to Outputs', output_id = ?, updated_at = ?
            WHERE id = ?
          `).run(outputId, finishedAt, taskId);

          db.prepare(`
            UPDATE agents
            SET tasks_completed = tasks_completed + 1
            WHERE id = ?
          `).run(taskAgent.id);
        }

        const assistantMsgId = `msg-${Date.now()}-a`;
        const totalTokens = primaryRes.tokensIn + primaryRes.tokensOut;
        const comparePartner = compareRes
          ? {
              modelId: compareRes.modelId,
              modelName: compareRes.modelName,
              content: compareRes.content,
              tokensUsed: compareRes.tokensIn + compareRes.tokensOut,
              latencyMs: compareRes.latencyMs,
            }
          : null;

        db.prepare(`
          INSERT INTO messages (id, thread_id, role, content, model_id, model_name, agent_id, agent_name, tokens_used, latency_ms, output_id, task_id, fallback_notice, is_demo, compare_partner_json, created_at)
          VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          assistantMsgId,
          threadId,
          primaryRes.content,
          primaryRes.modelId,
          primaryRes.modelName,
          activeAgent?.id || null,
          activeAgent?.name || null,
          totalTokens,
          primaryRes.latencyMs,
          outputId,
          taskId,
          primaryRes.fallbackNotice,
          primaryRes.isDemo ? 1 : 0,
          comparePartner ? JSON.stringify(comparePartner) : null,
          new Date().toISOString()
        );

        db.prepare("UPDATE threads SET active_model_id = ?, updated_at = ? WHERE id = ?").run(
          selectedModelId,
          new Date().toISOString(),
          threadId
        );

        controller.enqueue(
          encodeSse("done", {
            messageId: assistantMsgId,
            modelId: primaryRes.modelId,
            modelName: primaryRes.modelName,
            agentId: activeAgent?.id || null,
            agentName: activeAgent?.name || null,
            tokensUsed: totalTokens,
            latencyMs: primaryRes.latencyMs,
            outputId,
            taskId,
            fallbackNotice: primaryRes.fallbackNotice,
            isDemo: primaryRes.isDemo,
            comparePartner,
            tasks: listTasks(),
            outputs: listOutputs(),
          })
        );
      } catch (err) {
        controller.enqueue(
          encodeSse("error", {
            message: err instanceof Error ? err.message : "Unexpected chat error",
          })
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
