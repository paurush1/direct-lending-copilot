import { NextResponse } from "next/server";

import { previewJsonImport } from "@/lib/import";
import { assertValidDemoToken } from "@/lib/server/env";
import {
  getFoundationApplications,
  persistApplicationsToFoundation,
} from "@/lib/server/foundation/repository";

type AdminSourcePayloadRequest = {
  payload?: unknown;
  sourceName?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getPayload(body: unknown) {
  if (isRecord(body) && "payload" in body) {
    return (body as AdminSourcePayloadRequest).payload;
  }

  return body;
}

function toRawRecords(payload: unknown) {
  const records = Array.isArray(payload) ? payload : [payload];

  if (!records.every(isRecord)) {
    throw new Error("Payload must be a JSON object or an array of JSON objects.");
  }

  return records;
}

function collectValidationIssues(
  rows: Array<{ rowNumber: number; errors: string[] }>,
) {
  return rows.flatMap((row) =>
    row.errors.map((error) => `Row ${row.rowNumber}: ${error}`),
  );
}

export async function POST(request: Request) {
  let rawRecords: Array<Record<string, unknown>>;

  try {
    assertValidDemoToken(request.headers.get("x-demo-token"));
    const body = (await request.json()) as AdminSourcePayloadRequest | unknown;
    rawRecords = toRawRecords(getPayload(body));
  } catch (error) {
    return NextResponse.json(
      {
        committed: false,
        error:
          error instanceof Error
            ? error.message
            : "Payload must be valid JSON.",
      },
      { status: error instanceof Error && error.message.includes("token") ? 401 : 400 },
    );
  }

  const preview = previewJsonImport(JSON.stringify(rawRecords));
  const validationIssues = collectValidationIssues(preview.rows);

  if (validationIssues.length > 0 || preview.validApplications.length === 0) {
    return NextResponse.json(
      {
        committed: false,
        error: "The JSON payload did not match the required application source shape.",
        validationIssues,
        recordsReceived: rawRecords.length,
        validApplications: preview.validApplications.length,
      },
      { status: 400 },
    );
  }

  try {
    const existingApplications = await getFoundationApplications();
    const existingApplicationIds = new Set(
      existingApplications.map((application) => application.id),
    );
    const result = await persistApplicationsToFoundation({
      applications: preview.validApplications,
      source: "Uploaded JSON",
      rawRows: rawRecords,
    });

    if (!result.committed) {
      throw new Error("Supabase import did not commit.");
    }

    const importedApplicationIds =
      result.importedApplicationIds.length > 0
        ? result.importedApplicationIds
        : preview.validApplications.map((application) => application.id);
    const visibleApplications = await getFoundationApplications();
    const visibleApplicationIds = new Set(
      visibleApplications.map((application) => application.id),
    );
    const readBackApplicationIds = importedApplicationIds.filter((id) =>
      visibleApplicationIds.has(id),
    );
    const missingReadBackApplicationIds = importedApplicationIds.filter(
      (id) => !visibleApplicationIds.has(id),
    );

    return NextResponse.json({
      ...result,
      sourceSystem: "ADMIN_JSON_PAYLOAD",
      sourcePath: "Admin Source configuration JSON payload",
      canonicalSource: "Uploaded JSON",
      committed: true,
      recordsReceived: rawRecords.length,
      applicationsPersisted: importedApplicationIds.length,
      applicationsCreated: importedApplicationIds.filter(
        (id) => !existingApplicationIds.has(id),
      ).length,
      applicationsUpdated: importedApplicationIds.filter((id) =>
        existingApplicationIds.has(id),
      ).length,
      readBackApplicationIds,
      missingReadBackApplicationIds,
      visibleInWorkbench: missingReadBackApplicationIds.length === 0,
    });
  } catch (error) {
    return NextResponse.json(
      {
        committed: false,
        sourceSystem: "ADMIN_JSON_PAYLOAD",
        error:
          error instanceof Error
            ? error.message
            : "Admin JSON source payload import failed.",
      },
      { status: 500 },
    );
  }
}
