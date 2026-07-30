import { NextResponse } from "next/server";

import { getFoundationApplications } from "@/lib/server/foundation/repository";

export async function GET() {
  try {
    const applications = await getFoundationApplications();

    return NextResponse.json({
      source: "supabase_normalized_foundation",
      snapshots: [],
      applications,
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: "supabase_normalized_foundation",
        snapshots: [],
        applications: [],
        error: error instanceof Error ? error.message : "Supabase applications repository failed.",
      },
      { status: 503 },
    );
  }
}
