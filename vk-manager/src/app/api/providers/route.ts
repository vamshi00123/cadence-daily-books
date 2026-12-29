import { NextRequest, NextResponse } from "next/server";
import { getDb, listProviders } from "@/lib/db";
import { testProviderPing } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ providers: listProviders() });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    action?: "save" | "test" | "reset_usage";
    providerId: string;
    apiKey?: string;
    baseUrl?: string;
    defaultModel?: string;
    totalQuotaTokens?: number;
    autoFallback?: boolean;
    fallbackModelId?: string;
    enabled?: boolean;
  };

  const db = getDb();

  if (body.action === "test") {
    const result = await testProviderPing(body.providerId);
    return NextResponse.json({ result, providers: listProviders() });
  }

  if (body.action === "reset_usage") {
    db.prepare("DELETE FROM usage_logs WHERE provider_id = ?").run(body.providerId);
    db.prepare(
      "UPDATE providers SET used_tokens = 0, remaining_tokens = total_quota_tokens WHERE id = ?"
    ).run(body.providerId);
    return NextResponse.json({ providers: listProviders() });
  }

  if (typeof body.totalQuotaTokens === "number" && body.totalQuotaTokens > 0) {
    const quota = Math.round(body.totalQuotaTokens);
    db.prepare(`
      UPDATE providers
      SET total_quota_tokens = ?,
          remaining_tokens = MAX(0, ? - used_tokens)
      WHERE id = ?
    `).run(quota, quota, body.providerId);
  }

  if (typeof body.baseUrl === "string") {
    db.prepare("UPDATE providers SET base_url = ? WHERE id = ?").run(
      body.baseUrl.trim(),
      body.providerId
    );
  }

  if (typeof body.defaultModel === "string") {
    db.prepare("UPDATE providers SET default_model = ? WHERE id = ?").run(
      body.defaultModel.trim(),
      body.providerId
    );
  }

  if (typeof body.apiKey === "string") {
    const trimmed = body.apiKey.trim();
    db.prepare(`
      UPDATE providers
      SET api_key = ?,
          status = CASE WHEN ? != '' THEN 'connected' ELSE 'unconfigured' END
      WHERE id = ?
    `).run(trimmed, trimmed, body.providerId);
  }

  if (typeof body.autoFallback === "boolean") {
    db.prepare("UPDATE providers SET auto_fallback = ? WHERE id = ?").run(
      body.autoFallback ? 1 : 0,
      body.providerId
    );
  }

  if (typeof body.fallbackModelId === "string") {
    db.prepare("UPDATE providers SET fallback_model_id = ? WHERE id = ?").run(
      body.fallbackModelId,
      body.providerId
    );
  }

  if (typeof body.enabled === "boolean") {
    db.prepare("UPDATE providers SET enabled = ? WHERE id = ?").run(
      body.enabled ? 1 : 0,
      body.providerId
    );
  }

  // Test connection right after saving a new key
  let testResult = null;
  if (typeof body.apiKey === "string" && body.apiKey.trim()) {
    testResult = await testProviderPing(body.providerId);
  }

  return NextResponse.json({ providers: listProviders(), testResult });
}
