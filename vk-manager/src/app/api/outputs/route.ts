import { NextRequest, NextResponse } from "next/server";
import { getDb, listOutputs } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ outputs: listOutputs() });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json()) as { id: string; status: "ready" | "draft" | "approved" };
  getDb().prepare("UPDATE outputs SET status = ? WHERE id = ?").run(body.status, body.id);
  return NextResponse.json({ outputs: listOutputs() });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    getDb().prepare("DELETE FROM outputs WHERE id = ?").run(id);
  }
  return NextResponse.json({ outputs: listOutputs() });
}
