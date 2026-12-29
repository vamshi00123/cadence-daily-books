import { NextRequest, NextResponse } from "next/server";
import { getBootstrapPayload } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const threadId = req.nextUrl.searchParams.get("threadId") || "thread-main";
    const payload = getBootstrapPayload(threadId);
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load VK Manager state" },
      { status: 500 }
    );
  }
}
