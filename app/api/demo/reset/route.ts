import { NextResponse } from "next/server";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { assertValidDemoToken } from "@/lib/server/env";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";

export async function POST(request: Request) {
  try {
    assertValidDemoToken(request.headers.get("x-demo-token"));

    const snapshot = await getIntegratedRepository().resetIntegratedScenario();

    return NextResponse.json({
      snapshot,
      application: mapIntegratedSnapshotToApplication(snapshot),
      resetApplicationId: snapshot.application.id,
      resetAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demo reset failed.";

    return NextResponse.json(
      { error: message },
      { status: message.includes("token") ? 401 : 500 },
    );
  }
}
