import { NextResponse } from "next/server";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const snapshot = await getIntegratedRepository().getIntegratedApplication(id);

  if (!snapshot) {
    return NextResponse.json({ error: `Application ${id} was not found.` }, { status: 404 });
  }

  return NextResponse.json({
    snapshot,
    application: mapIntegratedSnapshotToApplication(snapshot),
  });
}
