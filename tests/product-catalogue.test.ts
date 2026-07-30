import { describe, expect, it } from "vitest";

import { ingestCbaPublicProductsApi } from "@/lib/product-catalogue/cba-adapter";
import { ProductCatalogueRepository } from "@/lib/product-catalogue/repository";
import { createSeedProductCatalogueState } from "@/lib/product-catalogue/seed";
import {
  buildUnloanOfficialPublishedPayload,
  ingestUnloanOfficialProductSource,
  officialPublishedLabel,
  unloanProductId,
} from "@/lib/product-catalogue/unloan-adapter";

const now = "2026-07-29T10:00:00.000Z";

function cbaSummary(productId: string, name = "Digi Home Loan (Owner Occupied)") {
  return {
    productId,
    lastUpdated: "2026-07-29T01:15:03.000Z",
    productCategory: "RESIDENTIAL_MORTGAGES",
    name,
    description: "A digital home loan with a low variable rate",
    brand: "CBA",
    brandName: "CommBank",
    applicationUri: "https://www.commbank.com.au/home-loans/ready-to-apply.html",
    isTailored: false,
    additionalInformation: {
      overviewUri: "https://www.commbank.com.au/digi-fact-sheet.pdf",
      termsUri: "https://www.commbank.com.au/home-loan-terms.pdf",
      eligibilityUri: "https://www.commbank.com.au/digi-fact-sheet.pdf",
      feesAndPricingUri: "https://www.commbank.com.au/fees.pdf",
    },
  };
}

function cbaDetail(rate = "0.0614") {
  return {
    data: {
      features: [
        {
          featureType: "EXTRA_REPAYMENTS",
          additionalInfo: "Unlimited additional repayments without additional charge.",
        },
        {
          featureType: "REDRAW",
          additionalInfo: "Unlimited fee free redraw when done online.",
        },
      ],
      constraints: [
        {
          constraintType: "MIN_LIMIT",
          additionalValue: "100000.00",
          additionalInfo: "Minimum loan amount for new loans.",
        },
        {
          constraintType: "MAX_LVR",
          additionalValue: "0.80",
          additionalInfo: "The total LVR cannot exceed 80%.",
        },
      ],
      eligibility: [
        {
          eligibilityType: "MIN_AGE",
          additionalValue: "18",
          additionalInfo: "Individuals must be 18 years of age or above.",
          additionalInfoUri: "https://www.commbank.com.au/tmd.pdf",
        },
      ],
      fees: [
        {
          name: "Establishment Fee",
          feeType: "UPFRONT",
          feeMethodUType: "fixedAmount",
          fixedAmount: { amount: "300.00" },
          currency: "AUD",
          additionalInfo: "Payable at settlement unless waived.",
        },
      ],
      lendingRates: [
        {
          lendingRateType: "VARIABLE",
          rate,
          comparisonRate: "0.0627",
          repaymentType: "PRINCIPAL_AND_INTEREST",
          loanPurpose: "OWNER_OCCUPIED",
          tiers: [
            {
              name: "LVR",
              minimumValue: "0.7001",
              maximumValue: "0.80",
              additionalInfo: "For new lending at LVR 70.01%-80%.",
            },
          ],
        },
      ],
    },
  };
}

function jsonResponse(payload: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json",
      ...headers,
    },
  });
}

function createCbaFetch({
  pages,
  details,
}: {
  pages: unknown[];
  details: Record<string, unknown>;
}) {
  const calls: string[] = [];
  const fetcher = async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const productMatch = url.match(/\/products\/([^/?]+)/);

    if (productMatch) {
      return jsonResponse(details[productMatch[1]!] ?? cbaDetail(), {
        "x-request-id": `detail-${productMatch[1]}`,
      });
    }

    const pageMatch = url.match(/[?&]page=(\d+)/);
    const page = pageMatch ? Number(pageMatch[1]) : 1;
    return jsonResponse(pages[page - 1] ?? pages[0], {
      "x-request-id": `summary-page-${page}`,
    });
  };

  return { fetcher: fetcher as typeof fetch, calls };
}

describe("product catalogue", () => {
  it("preserves complete raw CBA API responses and follows detail endpoints", async () => {
    const repository = new ProductCatalogueRepository();
    const product = cbaSummary("CBA-DIGI-001");
    const detail = cbaDetail();
    const { fetcher } = createCbaFetch({
      pages: [{ data: { products: [product] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-DIGI-001": detail },
    });

    const run = await ingestCbaPublicProductsApi(repository, { fetcher, now });
    const snapshot = repository.getSnapshot();

    expect(run.status).toBe("successful");
    expect(snapshot.rawSourceRecords.some((record) => record.sourceEntityType === "PRODUCT_SUMMARY_PAGE")).toBe(true);
    expect(snapshot.rawSourceRecords.find((record) => record.sourceRecordId === "CBA-DIGI-001")?.payload).toEqual({
      summary: product,
      detail,
    });
    expect(snapshot.products.find((item) => item.sourceProductId === "CBA-DIGI-001")?.name).toBe(
      "Digi Home Loan (Owner Occupied)",
    );
  });

  it("handles CBA product pagination", async () => {
    const repository = new ProductCatalogueRepository();
    const { fetcher, calls } = createCbaFetch({
      pages: [
        {
          data: { products: [cbaSummary("CBA-PAGE-1")] },
          links: {},
          meta: { totalPages: 2 },
        },
        {
          data: { products: [cbaSummary("CBA-PAGE-2", "Standard Variable Rate Home Loan")] },
          links: {},
          meta: { totalPages: 2 },
        },
      ],
      details: {
        "CBA-PAGE-1": cbaDetail("0.0600"),
        "CBA-PAGE-2": cbaDetail("0.0650"),
      },
    });

    await ingestCbaPublicProductsApi(repository, { fetcher, now, maxPages: 2 });

    expect(calls.some((url) => url.includes("page=2"))).toBe(true);
    expect(repository.getSnapshot().products.map((product) => product.sourceProductId)).toEqual(
      expect.arrayContaining(["CBA-PAGE-1", "CBA-PAGE-2"]),
    );
  });

  it("keeps CBA retrieval idempotent for unchanged payloads", async () => {
    const repository = new ProductCatalogueRepository();
    const { fetcher } = createCbaFetch({
      pages: [{ data: { products: [cbaSummary("CBA-IDEMPOTENT")] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-IDEMPOTENT": cbaDetail("0.0610") },
    });

    await ingestCbaPublicProductsApi(repository, { fetcher, now });
    const afterFirst = repository.getSnapshot();
    await ingestCbaPublicProductsApi(repository, { fetcher, now });
    const afterSecond = repository.getSnapshot();

    expect(afterSecond.rawSourceRecords).toHaveLength(afterFirst.rawSourceRecords.length);
    expect(afterSecond.rates).toHaveLength(afterFirst.rates.length);
    expect(afterSecond.rates.filter((rate) => rate.isCurrent)).toHaveLength(1);
  });

  it("creates effective-dated rate history when CBA rates change", async () => {
    const repository = new ProductCatalogueRepository();
    const first = createCbaFetch({
      pages: [{ data: { products: [cbaSummary("CBA-RATE-CHANGE")] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-RATE-CHANGE": cbaDetail("0.0610") },
    });
    const second = createCbaFetch({
      pages: [{ data: { products: [cbaSummary("CBA-RATE-CHANGE")] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-RATE-CHANGE": cbaDetail("0.0620") },
    });

    await ingestCbaPublicProductsApi(repository, { fetcher: first.fetcher, now: "2026-07-29T10:00:00.000Z" });
    await ingestCbaPublicProductsApi(repository, { fetcher: second.fetcher, now: "2026-07-30T10:00:00.000Z" });
    const rates = repository.getSnapshot().rates;

    expect(rates).toHaveLength(2);
    expect(rates.find((rate) => !rate.isCurrent)?.effectiveTo).toBe("2026-07-30T10:00:00.000Z");
    expect(rates.find((rate) => rate.isCurrent)?.rateValue).toBe(0.062);
  });

  it("detects product changes and creates source lineage", async () => {
    const repository = new ProductCatalogueRepository();
    const { fetcher } = createCbaFetch({
      pages: [{ data: { products: [cbaSummary("CBA-LINEAGE")] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-LINEAGE": cbaDetail("0.0610") },
    });

    await ingestCbaPublicProductsApi(repository, { fetcher, now });
    const snapshot = repository.getSnapshot();
    const product = snapshot.products.find((item) => item.sourceProductId === "CBA-LINEAGE")!;

    expect(snapshot.productChanges.some((change) => change.productId === product.id)).toBe(true);
    expect(snapshot.sourceRecordLinks.some((link) => link.canonicalEntityType === "core.products" && link.canonicalEntityId === product.id)).toBe(true);
    expect(snapshot.fieldLineage.some((lineage) => lineage.canonicalEntityType === "core.product_rates" && lineage.canonicalField === "rate_value")).toBe(true);
  });

  it("records failed CBA API sync runs", async () => {
    const repository = new ProductCatalogueRepository();
    const fetcher = async () => new Response("nope", { status: 500 });
    const run = await ingestCbaPublicProductsApi(repository, { fetcher: fetcher as typeof fetch, now });

    expect(run.status).toBe("failed");
    expect(repository.getSnapshot().syncRuns[0]?.status).toBe("failed");
    expect(repository.getSnapshot().syncRuns[0]?.errorMessage).toContain("CBA Products API 500");
  });

  it("reports stale product-source data", () => {
    const repository = new ProductCatalogueRepository(createSeedProductCatalogueState());
    const rows = repository.getViewRows("2026-08-01T13:00:00.000Z");

    expect(rows.some((row) => row.isStale)).toBe(true);
    expect(rows[0]?.staleReason).toContain("older than 36 hours");
  });

  it("links applications to exact current product, variant and rate versions", () => {
    const repository = new ProductCatalogueRepository(createSeedProductCatalogueState());
    const snapshot = repository.getSnapshot();
    const selection = snapshot.applicationProductSelections.find(
      (item) => item.applicationId === "APP-INTEGRATION-DEMO-001",
    );

    expect(selection).toBeTruthy();
    expect(snapshot.products.some((product) => product.id === selection?.productId)).toBe(true);
    expect(snapshot.variants.some((variant) => variant.id === selection?.productVariantId)).toBe(true);
    expect(snapshot.rates.some((rate) => rate.id === selection?.productRateId && rate.isCurrent)).toBe(true);
  });

  it("keeps Unloan as official published information and does not fabricate API records", async () => {
    const repository = new ProductCatalogueRepository();
    ingestUnloanOfficialProductSource(repository, now);
    const snapshot = repository.getSnapshot();
    const unloan = snapshot.products.find((product) => product.sourceProductId === unloanProductId);

    expect(unloan?.sourceSystem).toBe("UNLOAN_OFFICIAL_PRODUCT_SOURCE");
    expect(unloan?.sourceLabel).toBe(officialPublishedLabel);
    expect(unloan?.sourceProductWasReturnedByApi).toBe(false);
    expect(snapshot.rawSourceRecords.every((record) => record.sourceSystem !== "CBA_PUBLIC_PRODUCTS_API" || !JSON.stringify(record.payload).toLowerCase().includes("unloan"))).toBe(true);
    expect(buildUnloanOfficialPublishedPayload(now).apiVersion).toBeUndefined();
  });

  it("records whether the CommBank public Products API returned Unloan", async () => {
    const repository = new ProductCatalogueRepository();
    const { fetcher } = createCbaFetch({
      pages: [{ data: { products: [cbaSummary("CBA-DIGI-NO-MATCH")] }, links: {}, meta: { totalPages: 1 } }],
      details: { "CBA-DIGI-NO-MATCH": cbaDetail("0.0610") },
    });

    await ingestCbaPublicProductsApi(repository, { fetcher, now });

    expect(repository.getSnapshot().sourceFindings.unloanReturnedByCbaApi).toBe(false);
    expect(repository.getSnapshot().sourceFindings.unloanFinding).toContain("not returned");
  });
});
