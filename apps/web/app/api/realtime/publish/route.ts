import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";

// Broadcasts originate from authorized mutations and database triggers.
export async function POST() {
  if (!(await getUserId())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ error: "Client publishing is disabled" }, { status: 403 });
}
