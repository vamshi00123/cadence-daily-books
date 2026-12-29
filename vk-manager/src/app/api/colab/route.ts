import { NextRequest, NextResponse } from "next/server";
import { getDb, listColabNodes, listModels, listProviders } from "@/lib/db";
import { testProviderPing } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    colabNodes: listColabNodes(),
    models: listModels(),
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    nodeId?: string;
    name?: string;
    bundleJson?: string;
    tunnelUrl?: string;
    authToken?: string;
    gpuName?: string;
    vramGb?: number;
    models?: string[];
  };

  let tunnelUrl = (body.tunnelUrl || "").trim();
  let authToken = (body.authToken || "").trim();
  let gpuName = body.gpuName || "Tesla T4 (16 GB)";
  let vramGb = Number(body.vramGb) || 16;
  let models = body.models;

  // Support pasting the 1-click JSON bundle printed by vk_colab_bridge.py
  if (body.bundleJson?.trim()) {
    try {
      const parsed = JSON.parse(body.bundleJson.trim()) as {
        tunnelUrl?: string;
        authToken?: string;
        gpuName?: string;
        vramGb?: number;
        models?: string[];
      };
      if (parsed.tunnelUrl) tunnelUrl = parsed.tunnelUrl.trim();
      if (parsed.authToken) authToken = parsed.authToken.trim();
      if (parsed.gpuName) gpuName = parsed.gpuName;
      if (parsed.vramGb) vramGb = Number(parsed.vramGb);
      if (Array.isArray(parsed.models) && parsed.models.length > 0) models = parsed.models;
    } catch {
      return NextResponse.json(
        { error: "Invalid Colab JSON bundle. Paste the exact JSON printed by vk_colab_bridge.py." },
        { status: 400 }
      );
    }
  }

  if (!tunnelUrl) {
    return NextResponse.json({ error: "Tunnel URL is required to connect Colab." }, { status: 400 });
  }

  try {
    const parsedUrl = new URL(tunnelUrl);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return NextResponse.json({ error: "Tunnel URL must start with https:// or http://" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Tunnel URL is not a valid URL." }, { status: 400 });
  }

  const nodeId = body.nodeId || "colab-primary";
  const db = getDb();
  const now = new Date().toISOString();

  const existing = db.prepare("SELECT id FROM colab_nodes WHERE id = ?").get(nodeId);
  if (existing) {
    db.prepare(`
      UPDATE colab_nodes
      SET tunnel_url = ?,
          auth_token = ?,
          gpu_name = ?,
          vram_gb = ?,
          loaded_models = CASE WHEN ? IS NOT NULL THEN ? ELSE loaded_models END,
          last_heartbeat_at = ?
      WHERE id = ?
    `).run(
      tunnelUrl,
      authToken,
      gpuName,
      vramGb,
      models ? 1 : null,
      models ? JSON.stringify(models) : null,
      now,
      nodeId
    );
  } else {
    db.prepare(`
      INSERT INTO colab_nodes (id, name, tunnel_url, auth_token, gpu_name, vram_gb, loaded_models, loaded_agents, status, latency_ms, last_heartbeat_at, active_jobs)
      VALUES (?, ?, ?, ?, ?, ?, ?, '["@research","@architect"]', 'offline', NULL, ?, 0)
    `).run(
      nodeId,
      body.name || "Colab GPU Node",
      tunnelUrl,
      authToken,
      gpuName,
      vramGb,
      JSON.stringify(models || ["Qwen/Qwen2.5-1.5B-Instruct"]),
      now
    );
  }

  // Immediately verify health endpoint server-side
  const ping = await testProviderPing("colab");

  return NextResponse.json({
    ping,
    colabNodes: listColabNodes(),
    models: listModels(),
    providers: listProviders(),
  });
}
