export type ProductSourceSystem =
  | "CBA_PUBLIC_PRODUCTS_API"
  | "UNLOAN_OFFICIAL_PRODUCT_SOURCE";

export type ProductSyncStatus = "successful" | "partial" | "failed";

export interface ProductCatalogueSyncRun {
  id: string;
  sourceSystem: ProductSourceSystem;
  status: ProductSyncStatus;
  startedAt: string;
  completedAt: string;
  apiVersion?: string;
  interactionId?: string;
  recordsRetrieved: number;
  recordsChanged: number;
  errorMessage?: string;
  metadata: Record<string, unknown>;
}

export interface RawSourceRecord {
  id: string;
  sourceSystem: ProductSourceSystem;
  sourceEntityType: string;
  sourceRecordId: string;
  sourceUpdatedAt?: string;
  apiVersion?: string;
  interactionId?: string;
  retrievedAt: string;
  payload: unknown;
  payloadHash: string;
  processingStatus: "processed" | "unchanged" | "failed";
  processingError?: string;
}

export interface ProductLender {
  id: string;
  lenderCode: string;
  name: string;
}

export interface ProductBrand {
  id: string;
  lenderId: string;
  brandCode: string;
  name: string;
  sourceSystem: ProductSourceSystem;
}

export interface ProductRecord {
  id: string;
  lenderId: string;
  brandId: string;
  sourceSystem: ProductSourceSystem;
  sourceProductId: string;
  productCategory: string;
  name: string;
  description: string;
  applicationUri?: string;
  lastRefreshAt: string;
  sourceLabel: string;
  sourceProductWasReturnedByApi: boolean;
}

export interface ProductVariant {
  id: string;
  productId: string;
  variantCode: string;
  name: string;
  loanPurpose?: string;
  repaymentType?: string;
  rateType?: string;
  lvrMin?: number;
  lvrMax?: number;
}

export interface ProductRate {
  id: string;
  productVariantId: string;
  rateType: string;
  rateValue: number;
  comparisonRate?: number;
  discountValue?: number;
  referenceRate?: number;
  effectiveFrom: string;
  effectiveTo?: string;
  retrievedAt: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductFee {
  id: string;
  productVariantId: string;
  name: string;
  feeType: string;
  amount?: number;
  currency?: string;
  frequency?: string;
  description: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductFeature {
  id: string;
  productVariantId: string;
  featureType: string;
  redraw?: boolean;
  offset?: boolean;
  additionalRepayments?: boolean;
  repaymentFrequency?: string;
  loyaltyDiscount?: boolean;
  digitalApplication?: boolean;
  feeFreeAttributes: string[];
  description: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductLimit {
  id: string;
  productVariantId: string;
  minimumLoanAmount?: number;
  maximumLoanAmount?: number;
  minimumLvr?: number;
  maximumLvr?: number;
  maximumTermMonths?: number;
  occupancyRestrictions: string[];
  repaymentTypeRestrictions: string[];
  description: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductEligibilityCriterion {
  id: string;
  productVariantId: string;
  criterionType: string;
  criterionValue?: string;
  description: string;
  sourceUrl?: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductTerm {
  id: string;
  productVariantId: string;
  termType: string;
  description: string;
  sourceUrl?: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ProductDocument {
  id: string;
  productId: string;
  documentType: string;
  documentName: string;
  documentUrl: string;
  effectiveFrom: string;
  sourceRecordId: string;
  isCurrent: boolean;
}

export interface ApplicationProductSelection {
  id: string;
  applicationId: string;
  productId: string;
  productVariantId: string;
  productRateId?: string;
  selectedAt: string;
  selectedBy: string;
  selectionContext: "operational_product_fit";
  note: string;
}

export interface SourceRecordLink {
  id: string;
  sourceSystem: ProductSourceSystem;
  sourceEntityType: string;
  sourceRecordId: string;
  rawSourceRecordId: string;
  canonicalEntityType: string;
  canonicalEntityId: string;
}

export interface FieldLineage {
  id: string;
  canonicalEntityType: string;
  canonicalEntityId: string;
  canonicalField: string;
  rawSourceRecordId: string;
  sourceJsonPath: string;
  transformationRule: string;
  capturedAt: string;
  transformedAt: string;
}

export interface ProductChangeEvent {
  id: string;
  productId: string;
  productVariantId?: string;
  changeType: "created" | "rate_changed" | "details_changed" | "source_refresh_failed";
  changedAt: string;
  summary: string;
  sourceRecordId?: string;
}

export interface ProductCatalogueState {
  lenders: ProductLender[];
  brands: ProductBrand[];
  products: ProductRecord[];
  variants: ProductVariant[];
  rates: ProductRate[];
  fees: ProductFee[];
  features: ProductFeature[];
  limits: ProductLimit[];
  eligibilityCriteria: ProductEligibilityCriterion[];
  terms: ProductTerm[];
  documents: ProductDocument[];
  applicationProductSelections: ApplicationProductSelection[];
  rawSourceRecords: RawSourceRecord[];
  sourceRecordLinks: SourceRecordLink[];
  fieldLineage: FieldLineage[];
  syncRuns: ProductCatalogueSyncRun[];
  productChanges: ProductChangeEvent[];
  sourceFindings: {
    cbaPublicProductsApiCheckedAt?: string;
    unloanReturnedByCbaApi: boolean;
    unloanFinding: string;
  };
}

export interface ProductCatalogueViewRow {
  lender: ProductLender;
  brand: ProductBrand;
  product: ProductRecord;
  variant: ProductVariant;
  currentRates: ProductRate[];
  fees: ProductFee[];
  features: ProductFeature[];
  limits: ProductLimit[];
  eligibilityCriteria: ProductEligibilityCriterion[];
  terms: ProductTerm[];
  documents: ProductDocument[];
  sourceRecord?: RawSourceRecord;
  changes: ProductChangeEvent[];
  isStale: boolean;
  staleReason?: string;
  applicationSelections: ApplicationProductSelection[];
}
