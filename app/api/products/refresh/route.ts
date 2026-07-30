import { NextResponse } from "next/server";

import { ingestCbaPublicProductsApi } from "@/lib/product-catalogue/cba-adapter";
import { ingestUnloanOfficialProductSource } from "@/lib/product-catalogue/unloan-adapter";
import { getSeededProductCatalogueRepository } from "@/lib/product-catalogue/store";

export const dynamic = "force-dynamic";

export async function POST() {
  return refreshProductCatalogue();
}

export async function GET() {
  return refreshProductCatalogue();
}

async function refreshProductCatalogue() {
  const repository = getSeededProductCatalogueRepository();
  const cbaRun = await ingestCbaPublicProductsApi(repository, {
    pageSize: 25,
    maxPages: 4,
  });
  const unloanRun = ingestUnloanOfficialProductSource(repository);
  const snapshot = repository.getSnapshot();

  return NextResponse.json({
    status:
      cbaRun.status === "failed"
        ? "partial"
        : "successful",
    runs: [cbaRun, unloanRun],
    rows: repository.getViewRows(),
    sourceFindings: snapshot.sourceFindings,
    safetyNote:
      "Manual refresh retrieves CommBank public CDR product data and separately reviews official Unloan published product information. Public product fit remains separate from credit policy.",
  });
}
