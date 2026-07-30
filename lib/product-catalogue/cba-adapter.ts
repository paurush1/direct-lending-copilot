import {
  type NormalizedProductPayload,
  type ProductCatalogueRepository,
} from "@/lib/product-catalogue/repository";
import type {
  ProductCatalogueSyncRun,
  ProductSourceSystem,
} from "@/lib/product-catalogue/types";

const cbaSourceSystem: ProductSourceSystem = "CBA_PUBLIC_PRODUCTS_API";
const defaultBaseUrl = "https://api.commbank.com.au/public/cds-au/v1/banking";
const summaryApiVersion = "4";
const detailApiVersion = "7";

type FetchLike = typeof fetch;

interface CbaSummaryProduct {
  productId: string;
  lastUpdated?: string;
  productCategory?: string;
  name?: string;
  description?: string;
  brand?: string;
  brandName?: string;
  applicationUri?: string;
  isTailored?: boolean;
  additionalInformation?: Record<string, string>;
}

interface CbaProductsResponse {
  data?: {
    products?: CbaSummaryProduct[];
  };
  links?: {
    next?: string | null;
  };
  meta?: {
    totalPages?: number;
  };
}

interface CbaDetailResponse {
  data?: {
    features?: Array<Record<string, unknown>>;
    constraints?: Array<Record<string, unknown>>;
    eligibility?: Array<Record<string, unknown>>;
    fees?: Array<Record<string, unknown>>;
    lendingRates?: Array<Record<string, unknown>>;
  };
}

export interface CbaIngestionOptions {
  fetcher?: FetchLike;
  baseUrl?: string;
  now?: string;
  pageSize?: number;
  maxPages?: number;
}

export async function ingestCbaPublicProductsApi(
  repository: ProductCatalogueRepository,
  options: CbaIngestionOptions = {},
) {
  const fetcher = options.fetcher ?? fetch;
  const startedAt = options.now ?? new Date().toISOString();
  const run: ProductCatalogueSyncRun = {
    id: `sync-cba-${startedAt}`,
    sourceSystem: cbaSourceSystem,
    status: "successful",
    startedAt,
    completedAt: startedAt,
    apiVersion: `${summaryApiVersion}/${detailApiVersion}`,
    recordsRetrieved: 0,
    recordsChanged: 0,
    metadata: {
      productCategory: "RESIDENTIAL_MORTGAGES",
      summaryApiVersion,
      detailApiVersion,
    },
  };

  try {
    const retrieved = await retrieveCbaProducts({ fetcher, ...options, now: startedAt });
    const normalized = retrieved.details.map((item) =>
      normalizeCbaProduct({
        summary: item.summary,
        detail: item.detail,
        retrievedAt: startedAt,
        interactionId: item.interactionId,
      }),
    );
    for (const page of retrieved.summaryPages) {
      repository.preserveRawSourceRecord({
        sourceSystem: cbaSourceSystem,
        sourceEntityType: "PRODUCT_SUMMARY_PAGE",
        sourceRecordId: page.sourceRecordId,
        sourceUpdatedAt: startedAt,
        apiVersion: summaryApiVersion,
        interactionId: page.interactionId,
        retrievedAt: startedAt,
        payload: page.payload,
      });
    }

    const result = repository.ingestPayloads(normalized);
    const unloanReturned = retrieved.details.some(({ summary, detail }) =>
      stableIncludesUnloan(summary) || stableIncludesUnloan(detail),
    );

    repository.recordSourceFinding({
      cbaPublicProductsApiCheckedAt: startedAt,
      unloanReturnedByCbaApi: unloanReturned,
      unloanFinding: unloanReturned
        ? "Unloan was returned by the CommBank public Products API in this retrieval."
        : "Unloan was not returned as a distinct product or brand by the CommBank public Products API in this retrieval.",
    });

    run.recordsRetrieved = retrieved.details.length;
    run.recordsChanged = result.recordsChanged;
    run.interactionId = retrieved.details[0]?.interactionId ?? retrieved.summaryPages[0]?.interactionId;
    run.completedAt = startedAt;
    repository.recordSyncRun(run);

    return run;
  } catch (error) {
    const failedRun: ProductCatalogueSyncRun = {
      ...run,
      status: "failed",
      completedAt: new Date().toISOString(),
      errorMessage: error instanceof Error ? error.message : "Unknown CBA product sync error.",
    };
    repository.recordSyncRun(failedRun);
    return failedRun;
  }
}

export async function retrieveCbaProducts({
  fetcher,
  baseUrl = defaultBaseUrl,
  now = new Date().toISOString(),
  pageSize = 25,
  maxPages = 5,
}: Required<Pick<CbaIngestionOptions, "fetcher">> &
  Pick<CbaIngestionOptions, "baseUrl" | "now" | "pageSize" | "maxPages">) {
  const summaryPages: Array<{
    page: number;
    sourceRecordId: string;
    interactionId?: string;
    payload: CbaProductsResponse;
  }> = [];
  const details: Array<{
    summary: CbaSummaryProduct;
    detail: CbaDetailResponse;
    interactionId?: string;
  }> = [];
  let nextUrl = `${baseUrl}/products?page=1&page-size=${pageSize}&product-category=RESIDENTIAL_MORTGAGES`;
  let page = 1;

  while (nextUrl && page <= maxPages) {
    const summaryResponse = await fetchWithRetry(fetcher, nextUrl, summaryApiVersion);
    const summary = (await summaryResponse.json()) as CbaProductsResponse;
    const products = summary.data?.products ?? [];
    const interactionId = responseInteractionId(summaryResponse);
    summaryPages.push({
      page,
      sourceRecordId: `cba-products-page-${page}`,
      interactionId,
      payload: summary,
    });

    for (const product of products) {
      const detailResponse = await fetchWithRetry(
        fetcher,
        `${baseUrl}/products/${product.productId}`,
        detailApiVersion,
      );
      details.push({
        summary: product,
        detail: (await detailResponse.json()) as CbaDetailResponse,
        interactionId: responseInteractionId(detailResponse),
      });
    }

    nextUrl = summary.links?.next ?? "";

    if (!nextUrl && summary.meta?.totalPages && page < summary.meta.totalPages) {
      page += 1;
      nextUrl = `${baseUrl}/products?page=${page}&page-size=${pageSize}&product-category=RESIDENTIAL_MORTGAGES`;
    } else {
      page += 1;
    }
  }

  return { retrievedAt: now, summaryPages, details };
}

async function fetchWithRetry(fetcher: FetchLike, url: string, apiVersion: string) {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetcher(url, {
      headers: {
        "x-v": apiVersion,
      },
    });

    if (response.ok) {
      return response;
    }

    lastError = new Error(`CBA Products API ${response.status} for ${url}`);

    if (response.status !== 429 && response.status < 500) {
      break;
    }
  }

  throw lastError ?? new Error(`CBA Products API request failed for ${url}`);
}

function responseInteractionId(response: Response) {
  return (
    response.headers.get("x-fapi-interaction-id") ??
    response.headers.get("correlationid") ??
    response.headers.get("x-request-id") ??
    undefined
  );
}

function numberFromDecimal(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeCbaProduct({
  summary,
  detail,
  retrievedAt,
  interactionId,
}: {
  summary: CbaSummaryProduct;
  detail: CbaDetailResponse;
  retrievedAt: string;
  interactionId?: string;
}): NormalizedProductPayload {
  const lendingRates = detail.data?.lendingRates ?? [];
  const variants = lendingRates.map((rate, index) => {
    const tier = Array.isArray(rate.tiers) ? (rate.tiers[0] as Record<string, unknown> | undefined) : undefined;
    const lvrMin = numberFromDecimal(tier?.minimumValue);
    const lvrMax = numberFromDecimal(tier?.maximumValue);
    const loanPurpose = String(rate.loanPurpose ?? "");
    const repaymentType = String(rate.repaymentType ?? "");
    const rateType = String(rate.lendingRateType ?? "LENDING_RATE");

    return {
      variantCode: [
        rateType,
        loanPurpose,
        repaymentType,
        lvrMin ?? "na",
        lvrMax ?? "na",
        index,
      ].join("-"),
      name: [summary.name, loanPurpose, repaymentType, tier?.additionalInfo].filter(Boolean).join(" · "),
      loanPurpose,
      repaymentType,
      rateType,
      lvrMin,
      lvrMax,
      rates: [
        {
          rateType,
          rateValue: numberFromDecimal(rate.rate) ?? 0,
          comparisonRate: numberFromDecimal(rate.comparisonRate),
          discountValue: numberFromDecimal(rate.discountValue),
          referenceRate: numberFromDecimal(rate.referenceRate),
          sourceJsonPath: `$.data.lendingRates[${index}].rate`,
        },
      ],
    };
  });

  const defaultVariant = {
    variantCode: "default",
    name: summary.name ?? summary.productId,
    rates: [],
  };

  return {
    sourceSystem: cbaSourceSystem,
    sourceEntityType: "PRODUCT_DETAIL",
    sourceRecordId: summary.productId,
    sourceUpdatedAt: summary.lastUpdated,
    apiVersion: detailApiVersion,
    interactionId,
    retrievedAt,
    payload: { summary, detail },
    lender: {
      lenderCode: "CBA",
      name: "Commonwealth Bank of Australia",
    },
    brand: {
      brandCode: summary.brand ?? "CBA",
      name: summary.brandName ?? "CommBank",
    },
    product: {
      sourceProductId: summary.productId,
      productCategory: summary.productCategory ?? "RESIDENTIAL_MORTGAGES",
      name: summary.name ?? summary.productId,
      description: summary.description ?? "CommBank public product.",
      applicationUri: summary.applicationUri,
      sourceProductWasReturnedByApi: true,
    },
    variants: variants.length > 0 ? variants : [defaultVariant],
    fees: (detail.data?.fees ?? []).map((fee, index) => ({
      name: String(fee.name ?? fee.feeType ?? `Fee ${index + 1}`),
      feeType: String(fee.feeType ?? "OTHER"),
      amount: numberFromDecimal((fee.fixedAmount as Record<string, unknown> | undefined)?.amount),
      currency: String(fee.currency ?? "AUD"),
      frequency: fee.additionalValue ? String(fee.additionalValue) : undefined,
      description: String(fee.additionalInfo ?? fee.name ?? "Fee disclosed in CDR product detail."),
      sourceJsonPath: `$.data.fees[${index}]`,
    })),
    features: (detail.data?.features ?? []).map((feature, index) => {
      const featureType = String(feature.featureType ?? "OTHER");
      const description = String(feature.additionalInfo ?? featureType);

      return {
        featureType,
        redraw: featureType === "REDRAW",
        offset: featureType === "OFFSET",
        additionalRepayments: featureType === "EXTRA_REPAYMENTS",
        digitalApplication: description.toLowerCase().includes("apply in minutes"),
        feeFreeAttributes: description.toLowerCase().includes("fee free") ? ["fee-free"] : [],
        description,
        sourceJsonPath: `$.data.features[${index}]`,
      };
    }),
    limits: (detail.data?.constraints ?? []).map((constraint, index) => ({
      minimumLoanAmount:
        constraint.constraintType === "MIN_LIMIT"
          ? numberFromDecimal(constraint.additionalValue)
          : undefined,
      maximumLoanAmount:
        constraint.constraintType === "MAX_LIMIT"
          ? numberFromDecimal(constraint.additionalValue)
          : undefined,
      minimumLvr:
        constraint.constraintType === "MIN_LVR"
          ? numberFromDecimal(constraint.additionalValue)
          : undefined,
      maximumLvr:
        constraint.constraintType === "MAX_LVR"
          ? numberFromDecimal(constraint.additionalValue)
          : undefined,
      occupancyRestrictions: [],
      repaymentTypeRestrictions: [],
      description: String(constraint.additionalInfo ?? constraint.constraintType ?? "Product constraint."),
      sourceJsonPath: `$.data.constraints[${index}]`,
    })),
    eligibilityCriteria: (detail.data?.eligibility ?? []).map((criterion, index) => ({
      criterionType: String(criterion.eligibilityType ?? "OTHER"),
      criterionValue: criterion.additionalValue ? String(criterion.additionalValue) : undefined,
      description: String(criterion.additionalInfo ?? criterion.eligibilityType ?? "Eligibility criterion."),
      sourceUrl: criterion.additionalInfoUri ? String(criterion.additionalInfoUri) : undefined,
      sourceJsonPath: `$.data.eligibility[${index}]`,
    })),
    terms: [
      ...(summary.additionalInformation?.termsUri
        ? [
            {
              termType: "TERMS_AND_CONDITIONS",
              description: "Terms and conditions document linked from CDR product summary.",
              sourceUrl: summary.additionalInformation.termsUri,
              sourceJsonPath: "$.summary.additionalInformation.termsUri",
            },
          ]
        : []),
    ],
    documents: Object.entries(summary.additionalInformation ?? {}).map(([key, uri]) => ({
      documentType: key,
      documentName: key.replace(/Uri$/, "").replace(/[A-Z]/g, (match) => ` ${match}`).trim(),
      documentUrl: uri,
      sourceJsonPath: `$.summary.additionalInformation.${key}`,
    })),
  };
}

function stableIncludesUnloan(value: unknown) {
  return JSON.stringify(value).toLowerCase().includes("unloan");
}
