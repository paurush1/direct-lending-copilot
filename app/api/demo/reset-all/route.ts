import { NextResponse } from "next/server";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";

export async function POST() {
  try {
    const snapshots = await getIntegratedRepository().resetAllIntegratedScenarios();

    return NextResponse.json({
      snapshots,
      applications: snapshots.map(mapIntegratedSnapshotToApplication),
      resetApplicationIds: snapshots.map((snapshot) => snapshot.application.id),
      resetAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demo reset failed.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
