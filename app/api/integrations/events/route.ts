import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import { assertValidDemoToken } from "@/lib/server/env";
import { getIntegratedRepository } from "@/lib/server/integrations/repository";
import { integrationEventSchema } from "@/lib/server/integrations/schema";

export async function POST(request: Request) {
  try {
    assertValidDemoToken(request.headers.get("x-demo-token"));

    const body = await request.json();
    const event = integrationEventSchema.parse(body);
    const repository = getIntegratedRepository();
    const result = await repository.processSourceEvent(event);
    const snapshot = await repository.getIntegratedApplication(event.applicationId);

    return NextResponse.json({
      ...result,
      snapshot,
      application: snapshot ? mapIntegratedSnapshotToApplication(snapshot) : null,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Invalid integration event payload.",
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    const message = error instanceof Error ? error.message : "Integration event processing failed.";
    const status = message.includes("token") ? 401 : message.includes("not found") ? 404 : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
