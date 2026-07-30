import type {
  ApplicationProductSelection,
  FieldLineage,
  ProductBrand,
  ProductCatalogueState,
  ProductCatalogueSyncRun,
  ProductCatalogueViewRow,
  ProductDocument,
  ProductEligibilityCriterion,
  ProductFeature,
  ProductFee,
  ProductLender,
  ProductLimit,
  ProductRate,
  ProductRecord,
  ProductSourceSystem,
  ProductTerm,
  ProductVariant,
  RawSourceRecord,
  SourceRecordLink,
} from "@/lib/product-catalogue/types";

const officialPublishedLabel =
  "Official published product information — reviewed and versioned";

export function createEmptyProductCatalogueState(): ProductCatalogueState {
  return {
    lenders: [],
    brands: [],
    products: [],
    variants: [],
    rates: [],
    fees: [],
    features: [],
    limits: [],
    eligibilityCriteria: [],
    terms: [],
    documents: [],
    applicationProductSelections: [],
    rawSourceRecords: [],
    sourceRecordLinks: [],
    fieldLineage: [],
    syncRuns: [],
    productChanges: [],
    sourceFindings: {
      unloanReturnedByCbaApi: false,
      unloanFinding: "CommBank public Products API has not been checked in this runtime.",
    },
  };
}

export interface NormalizedProductPayload {
  sourceSystem: ProductSourceSystem;
  sourceEntityType: string;
  sourceRecordId: string;
  sourceUpdatedAt?: string;
  apiVersion?: string;
  interactionId?: string;
  retrievedAt: string;
  payload: unknown;
  lender: {
    lenderCode: string;
    name: string;
  };
  brand: {
    brandCode: string;
    name: string;
  };
  product: {
    sourceProductId: string;
    productCategory: string;
    name: string;
    description: string;
    applicationUri?: string;
    sourceLabel?: string;
    sourceProductWasReturnedByApi: boolean;
  };
  variants: Array<{
    variantCode: string;
    name: string;
    loanPurpose?: string;
    repaymentType?: string;
    rateType?: string;
    lvrMin?: number;
    lvrMax?: number;
    rates: Array<{
      rateType: string;
      rateValue: number;
      comparisonRate?: number;
      discountValue?: number;
      referenceRate?: number;
      sourceJsonPath: string;
    }>;
  }>;
  fees: Array<{
    name: string;
    feeType: string;
    amount?: number;
    currency?: string;
    frequency?: string;
    description: string;
    sourceJsonPath: string;
  }>;
  features: Array<{
    featureType: string;
    redraw?: boolean;
    offset?: boolean;
    additionalRepayments?: boolean;
    repaymentFrequency?: string;
    loyaltyDiscount?: boolean;
    digitalApplication?: boolean;
    feeFreeAttributes?: string[];
    description: string;
    sourceJsonPath: string;
  }>;
  limits: Array<{
    minimumLoanAmount?: number;
    maximumLoanAmount?: number;
    minimumLvr?: number;
    maximumLvr?: number;
    maximumTermMonths?: number;
    occupancyRestrictions?: string[];
    repaymentTypeRestrictions?: string[];
    description: string;
    sourceJsonPath: string;
  }>;
  eligibilityCriteria: Array<{
    criterionType: string;
    criterionValue?: string;
    description: string;
    sourceUrl?: string;
    sourceJsonPath: string;
  }>;
  terms: Array<{
    termType: string;
    description: string;
    sourceUrl?: string;
    sourceJsonPath: string;
  }>;
  documents: Array<{
    documentType: string;
    documentName: string;
    documentUrl: string;
    sourceJsonPath: string;
  }>;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
    .join(",")}}`;
}

export function payloadHash(payload: unknown) {
  let hash = 2166136261;
  const input = stableStringify(payload);

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function makeId(prefix: string, ...parts: Array<string | number | undefined>) {
  const raw = parts.filter((part) => part !== undefined).join(":");
  return `${prefix}_${payloadHash(raw).replace("fnv1a-", "")}`;
}

function cloneState(state: ProductCatalogueState): ProductCatalogueState {
  return JSON.parse(JSON.stringify(state)) as ProductCatalogueState;
}

function currentIso() {
  return new Date().toISOString();
}

function upsertById<T extends { id: string }>(records: T[], record: T) {
  const index = records.findIndex((item) => item.id === record.id);

  if (index === -1) {
    records.push(record);
    return true;
  }

  records[index] = { ...records[index], ...record };
  return false;
}

function createSourceLink({
  payload,
  rawRecord,
  canonicalEntityType,
  canonicalEntityId,
}: {
  payload: NormalizedProductPayload;
  rawRecord: RawSourceRecord;
  canonicalEntityType: string;
  canonicalEntityId: string;
}): SourceRecordLink {
  return {
    id: makeId("link", rawRecord.id, canonicalEntityType, canonicalEntityId),
    sourceSystem: payload.sourceSystem,
    sourceEntityType: payload.sourceEntityType,
    sourceRecordId: payload.sourceRecordId,
    rawSourceRecordId: rawRecord.id,
    canonicalEntityType,
    canonicalEntityId,
  };
}

function createFieldLineage({
  canonicalEntityType,
  canonicalEntityId,
  canonicalField,
  rawRecord,
  sourceJsonPath,
  transformationRule,
  now,
}: {
  canonicalEntityType: string;
  canonicalEntityId: string;
  canonicalField: string;
  rawRecord: RawSourceRecord;
  sourceJsonPath: string;
  transformationRule: string;
  now: string;
}): FieldLineage {
  return {
    id: makeId("field", rawRecord.id, canonicalEntityType, canonicalEntityId, canonicalField, sourceJsonPath),
    canonicalEntityType,
    canonicalEntityId,
    canonicalField,
    rawSourceRecordId: rawRecord.id,
    sourceJsonPath,
    transformationRule,
    capturedAt: rawRecord.retrievedAt,
    transformedAt: now,
  };
}

export class ProductCatalogueRepository {
  private state: ProductCatalogueState;

  constructor(initialState = createEmptyProductCatalogueState()) {
    this.state = cloneState(initialState);
  }

  getSnapshot() {
    return cloneState(this.state);
  }

  replaceState(state: ProductCatalogueState) {
    this.state = cloneState(state);
  }

  recordSyncRun(run: ProductCatalogueSyncRun) {
    upsertById(this.state.syncRuns, run);
  }

  recordSourceFinding(finding: ProductCatalogueState["sourceFindings"]) {
    this.state.sourceFindings = finding;
  }

  preserveRawSourceRecord(record: Omit<RawSourceRecord, "id" | "payloadHash" | "processingStatus">) {
    const hash = payloadHash(record.payload);
    const existing = this.state.rawSourceRecords.find(
      (item) =>
        item.sourceSystem === record.sourceSystem &&
        item.sourceEntityType === record.sourceEntityType &&
        item.sourceRecordId === record.sourceRecordId &&
        item.payloadHash === hash,
    );

    if (existing) {
      return existing;
    }

    const rawRecord: RawSourceRecord = {
      ...record,
      id: makeId("raw", record.sourceSystem, record.sourceEntityType, record.sourceRecordId, hash),
      payloadHash: hash,
      processingStatus: "processed",
    };
    this.state.rawSourceRecords.push(rawRecord);
    return rawRecord;
  }

  ingestPayloads(payloads: NormalizedProductPayload[]) {
    let recordsChanged = 0;

    for (const payload of payloads) {
      recordsChanged += this.ingestPayload(payload);
    }

    return { recordsChanged };
  }

  linkApplicationToCurrentProduct({
    applicationId,
    productSourceProductId,
    selectedBy = "System",
    note,
    selectedAt = currentIso(),
  }: {
    applicationId: string;
    productSourceProductId: string;
    selectedBy?: string;
    note: string;
    selectedAt?: string;
  }): ApplicationProductSelection {
    const product = this.state.products.find(
      (item) => item.sourceProductId === productSourceProductId,
    );

    if (!product) {
      throw new Error(`Product ${productSourceProductId} was not found.`);
    }

    const variant = this.state.variants.find((item) => item.productId === product.id);
    const rate = variant
      ? this.state.rates.find((item) => item.productVariantId === variant.id && item.isCurrent)
      : undefined;

    if (!variant) {
      throw new Error(`Product ${productSourceProductId} does not have a variant.`);
    }

    const selection: ApplicationProductSelection = {
      id: makeId("selection", applicationId, product.id, variant.id, rate?.id),
      applicationId,
      productId: product.id,
      productVariantId: variant.id,
      productRateId: rate?.id,
      selectedAt,
      selectedBy,
      selectionContext: "operational_product_fit",
      note,
    };

    upsertById(this.state.applicationProductSelections, selection);
    return selection;
  }

  getViewRows(now = currentIso()): ProductCatalogueViewRow[] {
    const staleCutoffMs = 36 * 60 * 60 * 1000;

    return this.state.variants.map((variant) => {
      const product = this.state.products.find((item) => item.id === variant.productId)!;
      const brand = this.state.brands.find((item) => item.id === product.brandId)!;
      const lender = this.state.lenders.find((item) => item.id === product.lenderId)!;
      const currentRates = this.state.rates.filter(
        (item) => item.productVariantId === variant.id && item.isCurrent,
      );
      const sourceRecord = this.state.rawSourceRecords
        .filter((item) => item.sourceRecordId === product.sourceProductId)
        .sort((left, right) => right.retrievedAt.localeCompare(left.retrievedAt))[0];
      const ageMs = sourceRecord
        ? new Date(now).getTime() - new Date(sourceRecord.retrievedAt).getTime()
        : Number.POSITIVE_INFINITY;
      const isStale = ageMs > staleCutoffMs;

      return {
        lender,
        brand,
        product,
        variant,
        currentRates,
        fees: this.state.fees.filter((item) => item.productVariantId === variant.id && item.isCurrent),
        features: this.state.features.filter((item) => item.productVariantId === variant.id && item.isCurrent),
        limits: this.state.limits.filter((item) => item.productVariantId === variant.id && item.isCurrent),
        eligibilityCriteria: this.state.eligibilityCriteria.filter(
          (item) => item.productVariantId === variant.id && item.isCurrent,
        ),
        terms: this.state.terms.filter((item) => item.productVariantId === variant.id && item.isCurrent),
        documents: this.state.documents.filter((item) => item.productId === product.id && item.isCurrent),
        sourceRecord,
        changes: this.state.productChanges.filter(
          (item) => item.productId === product.id && (!item.productVariantId || item.productVariantId === variant.id),
        ),
        isStale,
        staleReason: isStale ? "Last product-source refresh is older than 36 hours." : undefined,
        applicationSelections: this.state.applicationProductSelections.filter(
          (item) => item.productVariantId === variant.id,
        ),
      };
    });
  }

  private ingestPayload(payload: NormalizedProductPayload) {
    const hash = payloadHash(payload.payload);
    const existingRawRecord = this.state.rawSourceRecords.find(
      (record) =>
        record.sourceSystem === payload.sourceSystem &&
        record.sourceEntityType === payload.sourceEntityType &&
        record.sourceRecordId === payload.sourceRecordId &&
        record.payloadHash === hash,
    );

    if (existingRawRecord) {
      return 0;
    }

    const now = payload.retrievedAt;
    const rawRecord: RawSourceRecord = {
      id: makeId("raw", payload.sourceSystem, payload.sourceEntityType, payload.sourceRecordId, hash),
      sourceSystem: payload.sourceSystem,
      sourceEntityType: payload.sourceEntityType,
      sourceRecordId: payload.sourceRecordId,
      sourceUpdatedAt: payload.sourceUpdatedAt,
      apiVersion: payload.apiVersion,
      interactionId: payload.interactionId,
      retrievedAt: payload.retrievedAt,
      payload: payload.payload,
      payloadHash: hash,
      processingStatus: "processed",
    };
    this.state.rawSourceRecords.push(rawRecord);

    const lender: ProductLender = {
      id: makeId("lender", payload.lender.lenderCode),
      lenderCode: payload.lender.lenderCode,
      name: payload.lender.name,
    };
    const isNewLender = upsertById(this.state.lenders, lender);

    const brand: ProductBrand = {
      id: makeId("brand", lender.id, payload.brand.brandCode),
      lenderId: lender.id,
      brandCode: payload.brand.brandCode,
      name: payload.brand.name,
      sourceSystem: payload.sourceSystem,
    };
    const isNewBrand = upsertById(this.state.brands, brand);

    const product: ProductRecord = {
      id: makeId("product", payload.sourceSystem, payload.product.sourceProductId),
      lenderId: lender.id,
      brandId: brand.id,
      sourceSystem: payload.sourceSystem,
      sourceProductId: payload.product.sourceProductId,
      productCategory: payload.product.productCategory,
      name: payload.product.name,
      description: payload.product.description,
      applicationUri: payload.product.applicationUri,
      lastRefreshAt: payload.retrievedAt,
      sourceLabel:
        payload.product.sourceLabel ??
        (payload.sourceSystem === "UNLOAN_OFFICIAL_PRODUCT_SOURCE"
          ? officialPublishedLabel
          : "CommBank public Products API"),
      sourceProductWasReturnedByApi: payload.product.sourceProductWasReturnedByApi,
    };
    const isNewProduct = upsertById(this.state.products, product);

    for (const [entityType, entityId] of [
      ["core.lenders", lender.id],
      ["core.brands", brand.id],
      ["core.products", product.id],
    ] as const) {
      upsertById(
        this.state.sourceRecordLinks,
        createSourceLink({
          payload,
          rawRecord,
          canonicalEntityType: entityType,
          canonicalEntityId: entityId,
        }),
      );
    }

    for (const field of ["name", "description", "productCategory"] as const) {
      upsertById(
        this.state.fieldLineage,
        createFieldLineage({
          canonicalEntityType: "core.products",
          canonicalEntityId: product.id,
          canonicalField: field,
          rawRecord,
          sourceJsonPath: `$.data.${field}`,
          transformationRule: `Normalize ${field} from source product detail.`,
          now,
        }),
      );
    }

    if (isNewLender || isNewBrand || isNewProduct) {
      this.state.productChanges.push({
        id: makeId("change", product.id, "created", rawRecord.id),
        productId: product.id,
        changeType: "created",
        changedAt: now,
        summary: `${product.name} was added to the versioned catalogue.`,
        sourceRecordId: rawRecord.id,
      });
    }

    const variants =
      payload.variants.length > 0
        ? payload.variants
        : [{ variantCode: "default", name: product.name, rates: [] }];

    for (const variantPayload of variants) {
      const variant: ProductVariant = {
        id: makeId("variant", product.id, variantPayload.variantCode),
        productId: product.id,
        variantCode: variantPayload.variantCode,
        name: variantPayload.name,
        loanPurpose: variantPayload.loanPurpose,
        repaymentType: variantPayload.repaymentType,
        rateType: variantPayload.rateType,
        lvrMin: variantPayload.lvrMin,
        lvrMax: variantPayload.lvrMax,
      };
      upsertById(this.state.variants, variant);
      upsertById(
        this.state.sourceRecordLinks,
        createSourceLink({
          payload,
          rawRecord,
          canonicalEntityType: "core.product_variants",
          canonicalEntityId: variant.id,
        }),
      );

      for (const ratePayload of variantPayload.rates) {
        this.upsertVersionedRate({
          product,
          variant,
          ratePayload,
          rawRecord,
          retrievedAt: payload.retrievedAt,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
        });
      }

      for (const feePayload of payload.fees) {
        upsertById(this.state.fees, {
          id: makeId("fee", variant.id, feePayload.name, feePayload.feeType, rawRecord.id),
          productVariantId: variant.id,
          name: feePayload.name,
          feeType: feePayload.feeType,
          amount: feePayload.amount,
          currency: feePayload.currency,
          frequency: feePayload.frequency,
          description: feePayload.description,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
          sourceRecordId: rawRecord.id,
          isCurrent: true,
        } satisfies ProductFee);
      }

      for (const featurePayload of payload.features) {
        upsertById(this.state.features, {
          id: makeId("feature", variant.id, featurePayload.featureType, rawRecord.id),
          productVariantId: variant.id,
          featureType: featurePayload.featureType,
          redraw: featurePayload.redraw,
          offset: featurePayload.offset,
          additionalRepayments: featurePayload.additionalRepayments,
          repaymentFrequency: featurePayload.repaymentFrequency,
          loyaltyDiscount: featurePayload.loyaltyDiscount,
          digitalApplication: featurePayload.digitalApplication,
          feeFreeAttributes: featurePayload.feeFreeAttributes ?? [],
          description: featurePayload.description,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
          sourceRecordId: rawRecord.id,
          isCurrent: true,
        } satisfies ProductFeature);
      }

      for (const limitPayload of payload.limits) {
        upsertById(this.state.limits, {
          id: makeId("limit", variant.id, limitPayload.sourceJsonPath, rawRecord.id),
          productVariantId: variant.id,
          minimumLoanAmount: limitPayload.minimumLoanAmount,
          maximumLoanAmount: limitPayload.maximumLoanAmount,
          minimumLvr: limitPayload.minimumLvr,
          maximumLvr: limitPayload.maximumLvr,
          maximumTermMonths: limitPayload.maximumTermMonths,
          occupancyRestrictions: limitPayload.occupancyRestrictions ?? [],
          repaymentTypeRestrictions: limitPayload.repaymentTypeRestrictions ?? [],
          description: limitPayload.description,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
          sourceRecordId: rawRecord.id,
          isCurrent: true,
        } satisfies ProductLimit);
      }

      for (const eligibilityPayload of payload.eligibilityCriteria) {
        upsertById(this.state.eligibilityCriteria, {
          id: makeId("eligibility", variant.id, eligibilityPayload.criterionType, eligibilityPayload.description, rawRecord.id),
          productVariantId: variant.id,
          criterionType: eligibilityPayload.criterionType,
          criterionValue: eligibilityPayload.criterionValue,
          description: eligibilityPayload.description,
          sourceUrl: eligibilityPayload.sourceUrl,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
          sourceRecordId: rawRecord.id,
          isCurrent: true,
        } satisfies ProductEligibilityCriterion);
      }

      for (const termPayload of payload.terms) {
        upsertById(this.state.terms, {
          id: makeId("term", variant.id, termPayload.termType, termPayload.description, rawRecord.id),
          productVariantId: variant.id,
          termType: termPayload.termType,
          description: termPayload.description,
          sourceUrl: termPayload.sourceUrl,
          effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
          sourceRecordId: rawRecord.id,
          isCurrent: true,
        } satisfies ProductTerm);
      }
    }

    for (const documentPayload of payload.documents) {
      upsertById(this.state.documents, {
        id: makeId("document", product.id, documentPayload.documentType, documentPayload.documentUrl, rawRecord.id),
        productId: product.id,
        documentType: documentPayload.documentType,
        documentName: documentPayload.documentName,
        documentUrl: documentPayload.documentUrl,
        effectiveFrom: payload.sourceUpdatedAt ?? payload.retrievedAt,
        sourceRecordId: rawRecord.id,
        isCurrent: true,
      } satisfies ProductDocument);
    }

    return 1;
  }

  private upsertVersionedRate({
    product,
    variant,
    ratePayload,
    rawRecord,
    retrievedAt,
    effectiveFrom,
  }: {
    product: ProductRecord;
    variant: ProductVariant;
    ratePayload: NormalizedProductPayload["variants"][number]["rates"][number];
    rawRecord: RawSourceRecord;
    retrievedAt: string;
    effectiveFrom: string;
  }) {
    const current = this.state.rates.find(
      (rate) =>
        rate.productVariantId === variant.id &&
        rate.rateType === ratePayload.rateType &&
        rate.isCurrent,
    );

    if (
      current &&
      current.rateValue === ratePayload.rateValue &&
      current.comparisonRate === ratePayload.comparisonRate &&
      current.discountValue === ratePayload.discountValue &&
      current.referenceRate === ratePayload.referenceRate
    ) {
      return;
    }

    if (current) {
      current.isCurrent = false;
      current.effectiveTo = retrievedAt;
    }

    const nextRate: ProductRate = {
      id: makeId("rate", variant.id, ratePayload.rateType, ratePayload.rateValue, ratePayload.comparisonRate, rawRecord.id),
      productVariantId: variant.id,
      rateType: ratePayload.rateType,
      rateValue: ratePayload.rateValue,
      comparisonRate: ratePayload.comparisonRate,
      discountValue: ratePayload.discountValue,
      referenceRate: ratePayload.referenceRate,
      effectiveFrom,
      retrievedAt,
      sourceRecordId: rawRecord.id,
      isCurrent: true,
    };

    this.state.rates.push(nextRate);
    this.state.productChanges.push({
      id: makeId("change", product.id, variant.id, "rate", nextRate.id),
      productId: product.id,
      productVariantId: variant.id,
      changeType: current ? "rate_changed" : "created",
      changedAt: retrievedAt,
      summary: current
        ? `${variant.name} ${ratePayload.rateType} changed from ${formatPercent(current.rateValue)} to ${formatPercent(ratePayload.rateValue)}.`
        : `${variant.name} ${ratePayload.rateType} rate version created at ${formatPercent(ratePayload.rateValue)}.`,
      sourceRecordId: rawRecord.id,
    });
    upsertById(
      this.state.fieldLineage,
      createFieldLineage({
        canonicalEntityType: "core.product_rates",
        canonicalEntityId: nextRate.id,
        canonicalField: "rate_value",
        rawRecord,
        sourceJsonPath: ratePayload.sourceJsonPath,
        transformationRule: "Normalize decimal CDR lending rate into product-rate version.",
        now: retrievedAt,
      }),
    );
  }
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(2)}%`;
}

let catalogueRepository = new ProductCatalogueRepository();

export function getProductCatalogueRepository() {
  return catalogueRepository;
}

export function resetProductCatalogueRepository(state = createEmptyProductCatalogueState()) {
  catalogueRepository = new ProductCatalogueRepository(state);
  return catalogueRepository;
}

export { officialPublishedLabel };
