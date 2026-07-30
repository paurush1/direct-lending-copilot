import { NextResponse } from "next/server";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";
import { getIntegrationDemoScenario } from "@/lib/server/integrations/scenarios";

export async function POST(
  _request: Request,
  context: { params: Promise<{ scenarioId: string }> },
) {
  try {
    const { scenarioId } = await context.params;
    const scenario = getIntegrationDemoScenario(scenarioId);

    if (!scenario) {
      return NextResponse.json(
        { error: `Scenario ${scenarioId} was not found.` },
        { status: 404 },
      );
    }

    const snapshot = await getIntegratedRepository().resetIntegratedScenario(scenario.applicationId);

    return NextResponse.json({
      scenarioId: scenario.scenarioId,
      snapshot,
      application: mapIntegratedSnapshotToApplication(snapshot),
      resetApplicationId: snapshot.application.id,
      resetAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scenario reset failed.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
