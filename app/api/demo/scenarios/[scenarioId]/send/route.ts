import { NextResponse } from "next/server";

import { deriveApplication } from "@/lib/demo-data";
import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";
import { buildScenarioEvent, getIntegrationDemoScenario } from "@/lib/server/integrations/scenarios";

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

    const repository = getIntegratedRepository();
    const event = buildScenarioEvent(scenarioId);
    const result = await repository.processSourceEvent(event);
    const snapshot = await repository.getIntegratedApplication(scenario.applicationId);

    return NextResponse.json({
      ...result,
      scenarioId: scenario.scenarioId,
      expectedOutcomeType: scenario.expectedOutcomeType,
      snapshot,
      application: snapshot ? deriveApplication(mapIntegratedSnapshotToApplication(snapshot)) : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Scenario event processing failed.";
    const status = message.includes("not found") ? 404 : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
