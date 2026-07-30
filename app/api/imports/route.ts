import { NextResponse } from "next/server";

import { persistApplicationsToFoundation } from "@/lib/server/foundation/repository";
import type { BaseApplication, DataSource } from "@/lib/types";

export async function GET() {
  const { getFoundationImportHistory } = await import("@/lib/server/foundation/repository");

  try {
    return NextResponse.json({
      imports: await getFoundationImportHistory(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        imports: [],
        error: error instanceof Error ? error.message : "Import history unavailable.",
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const payload = (await request.json()) as {
    source: DataSource;
    applications: BaseApplication[];
    rawRows?: Array<Record<string, unknown>>;
  };

  if (!Array.isArray(payload.applications) || payload.applications.length === 0) {
    return NextResponse.json(
      { error: "No valid applications were provided for import." },
      { status: 400 },
    );
  }

  try {
    const result = await persistApplicationsToFoundation({
      applications: payload.applications,
      source: payload.source,
      rawRows: payload.rawRows,
    });

    if (!result.committed) {
      throw new Error("Supabase import did not commit.");
    }

    return NextResponse.json({
      ...result,
      persisted: true,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Supabase import failed.",
        persisted: false,
      },
      { status: 500 },
    );
  }
}
