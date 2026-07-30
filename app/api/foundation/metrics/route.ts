import { NextResponse } from "next/server";

import { getFoundationDashboardMetrics } from "@/lib/server/foundation/repository";

export async function GET() {
  try {
    return NextResponse.json({
      source: "supabase_normalized_foundation",
      metrics: await getFoundationDashboardMetrics(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: "supabase_normalized_foundation",
        metrics: null,
        error: error instanceof Error ? error.message : "Foundation metrics unavailable.",
      },
      { status: 503 },
    );
  }
}
