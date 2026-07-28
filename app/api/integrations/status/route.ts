import { NextResponse } from "next/server";

import { getServerEnv } from "@/lib/server/env";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";

export async function GET() {
  try {
    const status = await getIntegratedRepository().getIntegrationStatus();
    const env = getServerEnv();

    return NextResponse.json({
      ...status,
      openAiConfigured: env.openAiConfigured,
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
      { status: 200 },
    );
  }
}
