import { NextResponse } from "next/server";

import { buildScenarioEvent, integrationDemoScenarios } from "@/lib/server/integrations/scenarios";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";

export async function GET() {
  const repository = getIntegratedRepository();
  const snapshots = await repository.getIntegratedApplications();
  const snapshotsByApplicationId = new Map(
    snapshots.map((snapshot) => [snapshot.application.id, snapshot]),
  );

  return NextResponse.json({
    scenarios: integrationDemoScenarios.map((scenario) => {
      const currentSnapshot = snapshotsByApplicationId.get(scenario.applicationId);

      return {
        scenarioId: scenario.scenarioId,
        applicationId: scenario.applicationId,
        customerName: scenario.customerName,
        title: scenario.title,
        description: scenario.description,
        sourceSystem: scenario.sourceSystem,
        eventType: scenario.eventType,
        expectedOutcomeType: scenario.expectedOutcomeType,
        startingState: scenario.initialState.application,
        startingDocuments: scenario.initialState.documents,
        previewEvent: buildScenarioEvent(scenario.scenarioId, "2026-07-28T10:00:00.000Z"),
        currentState: currentSnapshot?.application ?? scenario.initialState.application,
        currentDocuments: currentSnapshot?.documents ?? scenario.initialState.documents,
        currentSourceEvents: currentSnapshot?.sourceEvents ?? [],
      };
    }),
  });
}
