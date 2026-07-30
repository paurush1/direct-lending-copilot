import { NextResponse } from "next/server";

import { getFoundationProductRequirementsView } from "@/lib/server/foundation/repository";

export async function GET() {
  try {
    return NextResponse.json({
      source: "supabase_normalized_foundation",
      productRequirements: await getFoundationProductRequirementsView(),
      safetyNote:
        "Public product fit is operational information only. It is separate from credit policy and does not approve or decline an application.",
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: "supabase_normalized_foundation",
        productRequirements: { products: [] },
        error: error instanceof Error ? error.message : "Product requirements unavailable.",
        safetyNote:
          "Public product fit is operational information only. It is separate from credit policy and does not approve or decline an application.",
      },
      { status: 503 },
    );
  }
}
