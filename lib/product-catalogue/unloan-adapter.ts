import {
  officialPublishedLabel,
  type NormalizedProductPayload,
  type ProductCatalogueRepository,
} from "@/lib/product-catalogue/repository";
import type { ProductCatalogueSyncRun } from "@/lib/product-catalogue/types";

const unloanProductId = "UNLOAN-OFFICIAL-VARIABLE-HOME-LOAN";
const unloanReviewedDate = "2026-07-29T00:00:00.000Z";

export function buildUnloanOfficialPublishedPayload(
  retrievedAt = new Date().toISOString(),
): NormalizedProductPayload {
  const payload = {
    sourceLabel: officialPublishedLabel,
    reviewedAt: unloanReviewedDate,
    officialPages: [
      "https://www.unloan.com.au/",
      "https://www.unloan.com.au/home-loan",
      "https://www.unloan.com.au/eligibility",
      "https://www.unloan.com.au/refinance",
      "https://www.unloan.com.au/faqs",
    ],
    facts: {
      ownership: "100% owned and funded by CommBank",
      sourceMode: "Published website review, not a live API response",
      loanAmount: "$10,000 to $10,000,000",
      lvr: "Up to 80% LVR",
      rate: "5.89% p.a. variable rate",
      comparisonRate: "5.80% p.a. comparison rate",
      loyaltyDiscount: "0.01% p.a. loyalty discount in year 1, increasing annually up to 0.30% p.a.",
      redraw: "Fee-free redraw",
      offset: "Offset accounts are not currently offered",
      fees: "No Unloan fees",
    },
  };

  return {
    sourceSystem: "UNLOAN_OFFICIAL_PRODUCT_SOURCE",
    sourceEntityType: "PUBLISHED_PRODUCT_REVIEW",
    sourceRecordId: unloanProductId,
    sourceUpdatedAt: unloanReviewedDate,
    retrievedAt,
    payload,
    lender: {
      lenderCode: "CBA",
      name: "Commonwealth Bank of Australia",
    },
    brand: {
      brandCode: "UNLOAN",
      name: "Unloan",
    },
    product: {
      sourceProductId: unloanProductId,
      productCategory: "RESIDENTIAL_MORTGAGES",
      name: "Unloan Variable Home Loan",
      description:
        "Direct digital variable-rate home loan sourced from official Unloan published product pages.",
      applicationUri: "https://www.unloan.com.au/",
      sourceLabel: officialPublishedLabel,
      sourceProductWasReturnedByApi: false,
    },
    variants: [
      {
        variantCode: "VARIABLE-OWNER-OCCUPIED-PI-LVR-80",
        name: "Variable home loan · Owner occupied/refinance · Principal and interest · up to 80% LVR",
        loanPurpose: "OWNER_OCCUPIED",
        repaymentType: "PRINCIPAL_AND_INTEREST",
        rateType: "VARIABLE",
        lvrMin: 0,
        lvrMax: 0.8,
        rates: [
          {
            rateType: "VARIABLE",
            rateValue: 0.0589,
            comparisonRate: 0.058,
            discountValue: 0.0001,
            sourceJsonPath: "$.facts.rate",
          },
        ],
      },
    ],
    fees: [
      {
        name: "Unloan fees",
        feeType: "NO_UNLOAN_FEES",
        amount: 0,
        currency: "AUD",
        description: "Official Unloan pages state no Unloan fees.",
        sourceJsonPath: "$.facts.fees",
      },
    ],
    features: [
      {
        featureType: "REDRAW",
        redraw: true,
        additionalRepayments: true,
        feeFreeAttributes: ["fee-free redraw", "unlimited extra repayments"],
        description: "Fee-free redraw and additional repayments are available.",
        sourceJsonPath: "$.facts.redraw",
      },
      {
        featureType: "OFFSET",
        offset: false,
        feeFreeAttributes: [],
        description: "Unloan states offset accounts are not currently offered.",
        sourceJsonPath: "$.facts.offset",
      },
      {
        featureType: "LOYALTY_DISCOUNT",
        loyaltyDiscount: true,
        feeFreeAttributes: [],
        description:
          "Published loyalty discount starts at 0.01% p.a. and can increase annually up to 0.30% p.a.",
        sourceJsonPath: "$.facts.loyaltyDiscount",
      },
      {
        featureType: "DIGITAL_APPLICATION",
        digitalApplication: true,
        feeFreeAttributes: [],
        description: "Unloan is positioned as a direct digital home-loan application.",
        sourceJsonPath: "$.facts.sourceMode",
      },
    ],
    limits: [
      {
        minimumLoanAmount: 10000,
        maximumLoanAmount: 10000000,
        minimumLvr: 0,
        maximumLvr: 0.8,
        maximumTermMonths: 360,
        occupancyRestrictions: ["Published fit must be checked against current Unloan eligibility."],
        repaymentTypeRestrictions: ["Principal and interest represented in this reviewed variant."],
        description: "Published loan amount and LVR limits from official Unloan pages.",
        sourceJsonPath: "$.facts.loanAmount",
      },
    ],
    eligibilityCriteria: [
      {
        criterionType: "MIN_AGE",
        criterionValue: "18",
        description: "Applicant is at least 18 years old.",
        sourceUrl: "https://www.unloan.com.au/eligibility",
        sourceJsonPath: "$.officialPages[2]",
      },
      {
        criterionType: "RESIDENCE_AND_MOBILE",
        description: "Applicant lives in Australia and has an Australian mobile number.",
        sourceUrl: "https://www.unloan.com.au/eligibility",
        sourceJsonPath: "$.officialPages[2]",
      },
      {
        criterionType: "MAX_BORROWERS",
        criterionValue: "2",
        description: "Application is by one borrower or with one co-borrower.",
        sourceUrl: "https://www.unloan.com.au/eligibility",
        sourceJsonPath: "$.officialPages[2]",
      },
      {
        criterionType: "PUBLIC_PRODUCT_FIT_ONLY",
        description:
          "Public product fit remains separate from lender credit policy and does not produce approval or decline.",
        sourceUrl: "https://www.unloan.com.au/eligibility",
        sourceJsonPath: "$.facts.sourceMode",
      },
    ],
    terms: [
      {
        termType: "SOURCE_BOUNDARY",
        description:
          "Official published product information is reviewed and versioned; it is not a live API response.",
        sourceUrl: "https://www.unloan.com.au/",
        sourceJsonPath: "$.sourceLabel",
      },
    ],
    documents: [
      {
        documentType: "PRODUCT_PAGE",
        documentName: "Unloan home loan product page",
        documentUrl: "https://www.unloan.com.au/home-loan",
        sourceJsonPath: "$.officialPages[1]",
      },
      {
        documentType: "ELIGIBILITY_PAGE",
        documentName: "Unloan eligibility page",
        documentUrl: "https://www.unloan.com.au/eligibility",
        sourceJsonPath: "$.officialPages[2]",
      },
    ],
  };
}

export function ingestUnloanOfficialProductSource(
  repository: ProductCatalogueRepository,
  retrievedAt = new Date().toISOString(),
) {
  const run: ProductCatalogueSyncRun = {
    id: `sync-unloan-${retrievedAt}`,
    sourceSystem: "UNLOAN_OFFICIAL_PRODUCT_SOURCE",
    status: "successful",
    startedAt: retrievedAt,
    completedAt: retrievedAt,
    recordsRetrieved: 1,
    recordsChanged: repository.ingestPayloads([
      buildUnloanOfficialPublishedPayload(retrievedAt),
    ]).recordsChanged,
    metadata: {
      sourceLabel: officialPublishedLabel,
      liveApiResponse: false,
    },
  };

  repository.recordSyncRun(run);
  return run;
}

export { officialPublishedLabel, unloanProductId };
