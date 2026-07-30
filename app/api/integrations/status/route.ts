import { NextResponse } from "next/server";

import { getServerEnv } from "@/lib/server/env";
import {
  getFoundationDashboardMetrics,
  getFoundationOperationalCounts,
} from "@/lib/server/foundation/repository";

export async function GET() {
  try {
    const env = getServerEnv();
    const [foundationMetrics, counts] = await Promise.all([
      getFoundationDashboardMetrics(),
      getFoundationOperationalCounts(),
    ]);

    return NextResponse.json({
      dataMode: env.dataMode,
      supabaseConfigured: env.supabaseConfigured,
      demoEventApiEnabled: env.demoEventApiEnabled,
      databaseHealth: "healthy",
      configurationState: "Supabase normalized foundation is configured.",
      source: "supabase_normalized_foundation",
      counts,
      foundationMetrics,
      openAiConfigured: env.openAiConfigured,
      latestProcessedEvent: null,
      latestFailedEvent: null,
      lastHealthCheckAt: new Date().toISOString(),
    });
  } catch (error) {
    const env = getServerEnv();

    return NextResponse.json(
      {
        dataMode: env.dataMode,
        supabaseConfigured: env.supabaseConfigured,
        demoEventApiEnabled: env.demoEventApiEnabled,
        openAiConfigured: env.openAiConfigured,
        databaseHealth: "unhealthy",
        configurationState:
          error instanceof Error ? error.message : "Integration status check failed.",
        counts: {
          applications: 0,
          documents: 0,
          customerInteractions: 0,
          sourceEvents: 0,
          auditEvents: 0,
        },
        latestProcessedEvent: null,
        latestFailedEvent: null,
        lastHealthCheckAt: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
