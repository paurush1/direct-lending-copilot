import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { createImportedApplication, normalizeApplications } from "@/lib/demo-data";
import type { SyntheticLosRecord } from "@/lib/server/data-hub/synthetic-los";
import { scoreFriction, scoreReadiness } from "@/lib/scoring";
import { getServerEnv } from "@/lib/server/env";
import type { BaseApplication, DataSource, ManualApplicationInput } from "@/lib/types";

type Row = Record<string, unknown>;

export interface FoundationImportResult {
  importBatchId: string;
  ingestionRunId?: string;
  committed?: boolean;
  importedApplicationIds: string[];
  rowCount: number;
  validRowCount: number;
  rawRecordsInserted?: number;
  databaseSchema?: string;
  supabaseProjectRef?: string;
}

export interface SyntheticPortfolioControlResult {
  affectedApplications: number;
  beforeActiveSyntheticCount: number;
  afterActiveSyntheticCount: number;
  action: "archived" | "deleted";
}

export interface SyntheticBatchMetadataResult {
  persisted: boolean;
  datasetId: string;
  batchId: string;
}

export interface SyntheticLosCommitResult {
  committed: boolean;
  ingestionRunId: string;
  importBatchId: string;
  rawRecordsInserted: number;
  applicationsPersisted: number;
  partiesCreated: number;
  documentsCreated: number;
  interactionsCreated: number;
  normalizedEntityCounts: Record<string, number>;
  syntheticDatasetId: string;
  syntheticBatchId: string;
  afterActiveSyntheticCount: number;
  error?: string;
}

export async function markSyntheticLosApplicationsActive(applicationReferences: string[]) {
  if (applicationReferences.length === 0) {
    return 0;
  }

  const client = getClient();
  const result = await client.rpc("foundation_mark_synthetic_los_active", {
    application_references: applicationReferences,
  });

  if (result.error) {
    throw new Error(result.error.message);
  }

  return numberValue((result.data as Row | null)?.affectedApplications);
}

export interface FoundationProductRequirementsView {
  products: Array<{
    id: string;
    lenderName: string;
    brandName: string;
    brandSourceStatus: string;
    productName: string;
    productCategory: string;
    sourceSystem: string;
    description: string;
    sourceVersions: Array<{
      id: string;
      sourceLabel: string;
      sourceUrl: string;
      sourceVersion: string;
      effectiveFrom: string;
      reviewedAt: string;
      retrievedAt: string;
      isCurrent: boolean;
    }>;
    variants: Array<{
      id: string;
      name: string;
      loanPurpose: string;
      repaymentType: string;
      rates: Array<{
        rateType: string;
        rateValue: number;
        comparisonRate: number | null;
        effectiveFrom: string;
        isCurrent: boolean;
      }>;
      fees: Array<{
        feeName: string;
        amount: number | null;
        description: string;
      }>;
      features: Array<{
        featureType: string;
        featureValue: Record<string, unknown>;
      }>;
      limits: Array<{
        limitType: string;
        operator: string;
        value: number | null;
        unit: string;
        description: string;
      }>;
      requirements: Array<{
        category: string;
        operator: string;
        value: unknown;
        unit: string;
        sourceUrl: string;
        effectiveDate: string;
        reviewedDate: string;
        ruleEngineUsage: string;
        disclaimer: string;
      }>;
      linkedApplicationCount: number;
    }>;
  }>;
}

function getClient(): SupabaseClient {
  const env = getServerEnv();

  if (env.dataMode === "local") {
    throw new Error("Supabase product workflows require DIRECT_LENDING_DATA_MODE=hybrid and cannot run in local mode.");
  }

  const missing = [
    env.NEXT_PUBLIC_SUPABASE_URL ? null : "NEXT_PUBLIC_SUPABASE_URL",
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ? null : "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    env.SUPABASE_SECRET_KEY ? null : "SUPABASE_SECRET_KEY",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new Error(`Supabase is not configured. Missing: ${missing.join(", ")}.`);
  }

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL as string;
  const supabaseSecretKey = env.SUPABASE_SECRET_KEY as string;

  return createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function maskedSupabaseProjectReference() {
  const env = getServerEnv();

  if (!env.NEXT_PUBLIC_SUPABASE_URL) {
    return "not-configured";
  }

  try {
    const host = new URL(env.NEXT_PUBLIC_SUPABASE_URL).host;
    const projectRef = host.split(".")[0] ?? "";

    if (projectRef.length <= 8) {
      return `${projectRef.slice(0, 2)}***`;
    }

    return `${projectRef.slice(0, 4)}...${projectRef.slice(-4)}`;
  } catch {
    return "invalid-url";
  }
}

export function getFoundationDatabaseProofContext() {
  return {
    databaseSchema: "platform, ingestion, core, lineage, audit via public foundation RPCs",
    supabaseProjectRef: maskedSupabaseProjectReference(),
  };
}

async function queryOrThrow<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await promise;

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

function text(value: unknown, fallback = "") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toDateOnly(value: unknown, fallback = "2026-07-28") {
  const candidate = text(value, fallback).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : fallback;
}

function stageFromFoundation(row: Row): ManualApplicationInput["stage"] {
  const queue = text(row.operating_queue).toLowerCase();
  const lifecycle = text(row.lifecycle_stage).toLowerCase();

  if (queue.includes("valuation")) {
    return "Valuation pending";
  }

  if (queue.includes("ready") || lifecycle.includes("ready")) {
    return "Assessment ready";
  }

  if (queue.includes("settlement") || lifecycle.includes("settlement")) {
    return "Settlement preparation";
  }

  if (queue.includes("document")) {
    return "Documents pending";
  }

  if (queue.includes("rescue") || queue.includes("human")) {
    return "Customer action required";
  }

  return "In progress";
}

function loanPurposeFromFoundation(row: Row): ManualApplicationInput["loanPurpose"] {
  const purpose = text(row.loan_purpose, "Refinance");
  const allowed: ManualApplicationInput["loanPurpose"][] = [
    "Refinance",
    "Purchase",
    "First-home buyer",
    "Investment refinance",
    "Owner-occupied refinance",
    "Top-up",
  ];

  return allowed.includes(purpose as ManualApplicationInput["loanPurpose"])
    ? (purpose as ManualApplicationInput["loanPurpose"])
    : purpose.toLowerCase().includes("investment")
      ? "Investment refinance"
      : "Refinance";
}

function valuationStatusFromFoundation(row: Row): ManualApplicationInput["valuationStatus"] {
  const value = text(row.valuation_status, "Not required");
  const allowed: ManualApplicationInput["valuationStatus"][] = [
    "Not required",
    "Pending",
    "Booked",
    "Received",
    "Reviewed",
  ];

  return allowed.includes(value as ManualApplicationInput["valuationStatus"])
    ? (value as ManualApplicationInput["valuationStatus"])
    : "Not required";
}

function sourceTagFromFoundation(row: Row): DataSource {
  const sourceSystem = text(row.source_system);
  const applicationReference = text(row.application_reference);

  if (sourceSystem === "SYNTHETIC_LOS" || applicationReference.startsWith("synlos-")) {
    return "Synthetic LOS";
  }

  if (sourceSystem === "UPLOAD_CSV") {
    return "Uploaded CSV";
  }

  if (sourceSystem === "MANUAL_ENTRY") {
    return "Manual entry";
  }

  if (sourceSystem === "SYNTHETIC_SEED") {
    return "Synthetic demo data";
  }

  return "Uploaded JSON";
}

function inputFromFoundationRow(row: Row): ManualApplicationInput {
  const primaryBlocker = text(row.primary_blocker, "No primary blocker recorded.");

  return {
    customerName: text(row.customer_name, "Unknown customer"),
    applicantType: "Single",
    loanPurpose: loanPurposeFromFoundation(row),
    requestedAmount: numberValue(row.requested_amount, 650000),
    propertyValue: numberValue(row.estimated_property_value, 900000),
    lvr: Math.round(numberValue(row.estimated_lvr, 0.72) * 100),
    stage: stageFromFoundation(row),
    daysInStage: numberValue(row.days_in_status, 0),
    lastActivityDate: toDateOnly(row.updated_at),
    ownerTeam: text(row.owner_team, "Direct lending operations"),
    readinessScore: numberValue(row.readiness_score, 0),
    frictionScore: numberValue(row.friction_score, 0),
    valuationStatus: valuationStatusFromFoundation(row),
    primaryBlocker,
    nextBestAction: recommendedActionFromFoundationRow(row),
    missingDocuments: primaryBlocker.toLowerCase().includes("missing")
      ? primaryBlocker.replace(/ missing$/i, "")
      : "",
    supportNotes: primaryBlocker === "No primary blocker recorded."
      ? "Latest source update has no primary blocker recorded."
      : primaryBlocker,
    contactCount: numberValue(row.contact_count, 1),
  };
}

function recommendedActionFromFoundationRow(row: Row) {
  const operatingQueue = text(row.operating_queue);
  const operationalStatus = text(row.operational_status);
  const primaryBlocker = text(row.primary_blocker);

  if (operatingQueue.toLowerCase().includes("ready for lending review")) {
    return "Confirm the evidence pack and hand the file to lending review.";
  }

  if (operatingQueue.toLowerCase().includes("rescue")) {
    return "Prioritise customer follow-up to resolve the blocker and protect application momentum.";
  }

  if (operatingQueue.toLowerCase().includes("documents")) {
    return "Send targeted evidence guidance and confirm the outstanding documents.";
  }

  if (operatingQueue.toLowerCase().includes("customer action")) {
    return "Clarify the customer action required and provide a concise next-step message.";
  }

  if (operatingQueue.toLowerCase().includes("valuation")) {
    return "Confirm valuation timing and explain the next operational milestone to the customer.";
  }

  if (operationalStatus.toLowerCase().includes("ready")) {
    return "Prepare the file for the next lending operations handoff.";
  }

  if (primaryBlocker) {
    return `Resolve blocker: ${primaryBlocker}.`;
  }

  return "Review the file and confirm the next customer or lending-team action.";
}

function mapFoundationRowToApplication(row: Row): BaseApplication {
  const application = createImportedApplication(
    inputFromFoundationRow(row),
    "Uploaded JSON",
  );

  return {
    ...application,
    id: text(row.application_reference, application.id),
    lifecycleStage: text(row.lifecycle_stage, application.lifecycleStage) as BaseApplication["lifecycleStage"],
    operationalStatus: text(row.operational_status, application.operationalStatus) as BaseApplication["operationalStatus"],
    ownerTeam: text(row.owner_team, application.ownerTeam),
    primaryBlocker: text(row.primary_blocker, application.primaryBlocker),
    sourceTag: sourceTagFromFoundation(row),
    persistedOperatingState: {
      readinessScore: numberValue(row.readiness_score, application.persistedOperatingState?.readinessScore ?? 0),
      frictionScore: numberValue(row.friction_score, application.persistedOperatingState?.frictionScore ?? 0),
      operatingQueue: text(row.operating_queue, application.persistedOperatingState?.operatingQueue ?? "All active applications"),
      recommendedAction: recommendedActionFromFoundationRow(row),
    },
    integratedMetadata: {
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
      lastSyncedAt: text(row.updated_at, new Date().toISOString()),
    },
  };
}

export async function getFoundationApplications() {
  const client = getClient();
  const rows = await queryOrThrow(
    client
      .from("foundation_application_current_view")
      .select("*")
      .eq("workspace_key", "synthetic-demo")
      .order("updated_at", { ascending: false }),
  );

  const foundationRows = ((rows ?? []) as Row[]);

  return normalizeApplications(foundationRows.map(mapFoundationRowToApplication));
}

export async function getFoundationDashboardMetrics() {
  const client = getClient();
  const metrics = await queryOrThrow(
    client
      .from("foundation_dashboard_metrics_view")
      .select("*")
      .eq("workspace_key", "synthetic-demo")
      .maybeSingle(),
  );

  return metrics ?? null;
}

export async function getFoundationOperationalCounts() {
  const client = getClient();
  const counts = await queryOrThrow(
    client.rpc("foundation_operational_counts"),
  ) as Row;

  return {
    applications: numberValue(counts.applications),
    documents: numberValue(counts.documents),
    customerInteractions: numberValue(counts.customerInteractions),
    sourceEvents: numberValue(counts.sourceEvents),
    auditEvents: numberValue(counts.auditEvents),
  };
}

export async function getFoundationImportHistory() {
  const client = getClient();
  const batches = await queryOrThrow(
    client
      .from("foundation_import_history_view")
      .select("*")
      .eq("workspace_key", "synthetic-demo")
      .order("created_at", { ascending: false })
      .limit(20),
  );

  return batches ?? [];
}

export async function getFoundationProductRequirementsView(): Promise<FoundationProductRequirementsView> {
  const client = getClient();
  const [
    lenders,
    brands,
    products,
    sourceVersions,
    variants,
    rates,
    fees,
    features,
    limits,
    requirements,
    selections,
  ] = await Promise.all([
    queryOrThrow(client.from("foundation_lenders").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_brands").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_products").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_product_source_versions").select("*").eq("workspace_key", "synthetic-demo").order("retrieved_at", { ascending: false })),
    queryOrThrow(client.from("foundation_product_variants").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_product_rates").select("*").eq("workspace_key", "synthetic-demo").order("retrieved_at", { ascending: false })),
    queryOrThrow(client.from("foundation_product_fees").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_product_features").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_product_limits").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_product_requirements").select("*").eq("workspace_key", "synthetic-demo")),
    queryOrThrow(client.from("foundation_application_product_selections").select("*").eq("workspace_key", "synthetic-demo")),
  ]);
  const lenderRows = (lenders ?? []) as Row[];
  const brandRows = (brands ?? []) as Row[];
  const productRows = (products ?? []) as Row[];
  const sourceVersionRows = (sourceVersions ?? []) as Row[];
  const variantRows = (variants ?? []) as Row[];
  const rateRows = (rates ?? []) as Row[];
  const feeRows = (fees ?? []) as Row[];
  const featureRows = (features ?? []) as Row[];
  const limitRows = (limits ?? []) as Row[];
  const requirementRows = (requirements ?? []) as Row[];
  const selectionRows = (selections ?? []) as Row[];

  return {
    products: productRows.map((product) => {
      const productId = text(product.id);
      const lender = lenderRows.find((item) => item.id === product.lender_id);
      const brand = brandRows.find((item) => item.id === product.brand_id);
      const productVariants = variantRows.filter((variant) => variant.product_id === product.id);

      return {
        id: productId,
        lenderName: text(lender?.name, "Unknown lender"),
        brandName: text(brand?.name, "Unknown brand"),
        brandSourceStatus: text(brand?.source_status),
        productName: text(product.name),
        productCategory: text(product.product_category),
        sourceSystem: text(product.source_system),
        description: text(product.description),
        sourceVersions: sourceVersionRows
          .filter((sourceVersion) => sourceVersion.product_id === product.id)
          .map((sourceVersion) => ({
            id: text(sourceVersion.id),
            sourceLabel: text(sourceVersion.source_label),
            sourceUrl: text(sourceVersion.source_url),
            sourceVersion: text(sourceVersion.source_version),
            effectiveFrom: toDateOnly(sourceVersion.effective_from),
            reviewedAt: toDateOnly(sourceVersion.reviewed_at),
            retrievedAt: text(sourceVersion.retrieved_at),
            isCurrent: Boolean(sourceVersion.is_current),
          })),
        variants: productVariants.map((variant) => {
          const variantId = text(variant.id);

          return {
            id: variantId,
            name: text(variant.name),
            loanPurpose: text(variant.loan_purpose),
            repaymentType: text(variant.repayment_type),
            rates: rateRows
              .filter((rate) => rate.product_variant_id === variant.id)
              .map((rate) => ({
                rateType: text(rate.rate_type),
                rateValue: numberValue(rate.rate_value),
                comparisonRate:
                  rate.comparison_rate === null || rate.comparison_rate === undefined
                    ? null
                    : numberValue(rate.comparison_rate),
                effectiveFrom: toDateOnly(rate.effective_from),
                isCurrent: Boolean(rate.is_current),
              })),
            fees: feeRows
              .filter((fee) => fee.product_variant_id === variant.id)
              .map((fee) => ({
                feeName: text(fee.fee_name),
                amount: fee.amount === null || fee.amount === undefined ? null : numberValue(fee.amount),
                description: text(fee.description),
              })),
            features: featureRows
              .filter((feature) => feature.product_variant_id === variant.id)
              .map((feature) => ({
                featureType: text(feature.feature_type),
                featureValue: (feature.feature_value ?? {}) as Record<string, unknown>,
              })),
            limits: limitRows
              .filter((limit) => limit.product_variant_id === variant.id)
              .map((limit) => ({
                limitType: text(limit.limit_type),
                operator: text(limit.operator),
                value: limit.value === null || limit.value === undefined ? null : numberValue(limit.value),
                unit: text(limit.unit),
                description: text(limit.description),
              })),
            requirements: requirementRows
              .filter((requirement) => requirement.product_variant_id === variant.id || requirement.product_id === product.id)
              .map((requirement) => ({
                category: text(requirement.requirement_category),
                operator: text(requirement.structured_operator),
                value: requirement.structured_value,
                unit: text(requirement.unit),
                sourceUrl: text(requirement.source_url),
                effectiveDate: toDateOnly(requirement.effective_date),
                reviewedDate: toDateOnly(requirement.reviewed_date),
                ruleEngineUsage: text(requirement.rule_engine_usage),
                disclaimer: text(requirement.public_guidance_disclaimer),
              })),
            linkedApplicationCount: selectionRows.filter((selection) => selection.product_variant_id === variant.id).length,
          };
        }),
      };
    }),
  };
}

export async function persistApplicationsToFoundation({
  applications,
  source,
  rawRows = [],
}: {
  applications: BaseApplication[];
  source: DataSource;
  rawRows?: Array<Record<string, unknown>>;
}): Promise<FoundationImportResult> {
  const client = getClient();
  const enrichedApplications = applications.map((application) => {
    const readiness = scoreReadiness(application);
    const friction = scoreFriction(application);

    return {
      ...application,
      readiness,
      friction,
      persistedImportScores: {
        readinessScore: readiness.percentage,
        frictionScore: friction.score,
      },
    };
  });
  const result = await queryOrThrow(
    client.rpc("foundation_import_applications", {
      import_source: source,
      applications_payload: enrichedApplications,
      raw_rows_payload: rawRows,
    }),
  );
  const resultRow = result as Row;
  const proof = getFoundationDatabaseProofContext();
  const importBatchId = text(resultRow.importBatchId);
  const importHistoryRow = importBatchId
    ? await queryOrThrow(
        client
          .from("foundation_import_history_view")
          .select("ingestion_run_id")
          .eq("id", importBatchId)
          .maybeSingle(),
      )
    : null;

  return {
    importBatchId,
    ingestionRunId: text((importHistoryRow as Row | null)?.ingestion_run_id),
    committed: true,
    importedApplicationIds: Array.isArray(resultRow.importedApplicationIds)
      ? resultRow.importedApplicationIds.map((id) => text(id))
      : [],
    rowCount: numberValue(resultRow.rowCount, applications.length),
    validRowCount: numberValue(resultRow.validRowCount, applications.length),
    rawRecordsInserted: numberValue(resultRow.rowCount, applications.length),
    ...proof,
  };
}

export async function persistSyntheticLosBatchToFoundation({
  applications,
  records,
  rawRows,
  scenario,
  seed,
  targetSize,
  generationMode,
}: {
  applications: BaseApplication[];
  records: SyntheticLosRecord[];
  rawRows: Array<Record<string, unknown>>;
  scenario: string;
  seed: string;
  targetSize: number;
  generationMode: string;
}): Promise<SyntheticLosCommitResult> {
  if (applications.length === 0 || records.length === 0) {
    throw new Error("No valid Synthetic LOS records are available to persist.");
  }

  const client = getClient();
  const enrichedApplications = applications.map((application) => {
    const readiness = scoreReadiness(application);
    const friction = scoreFriction(application);

    return {
      ...application,
      readiness,
      friction,
      persistedImportScores: {
        readinessScore: readiness.percentage,
        frictionScore: friction.score,
      },
    };
  });
  const result = await queryOrThrow(
    client.rpc("foundation_ingest_synthetic_los_batch", {
      applications_payload: enrichedApplications,
      raw_rows_payload: rawRows,
      scenario,
      seed,
      target_size: targetSize,
      generation_mode: generationMode,
    }),
  );
  const row = (result ?? {}) as Row;

  if (!row.committed) {
    throw new Error(text(row.error, "Synthetic LOS ingestion failed before commit."));
  }

  return {
    committed: true,
    ingestionRunId: text(row.ingestionRunId),
    importBatchId: text(row.importBatchId),
    rawRecordsInserted: numberValue(row.rawRecordsInserted, records.length),
    applicationsPersisted: numberValue(row.applicationsPersisted, applications.length),
    partiesCreated: numberValue(row.partiesCreated, applications.length),
    documentsCreated: numberValue(row.documentsCreated),
    interactionsCreated: numberValue(row.interactionsCreated),
    normalizedEntityCounts: (row.normalizedEntityCounts ?? {}) as Record<string, number>,
    syntheticDatasetId: text(row.syntheticDatasetId),
    syntheticBatchId: text(row.syntheticBatchId),
    afterActiveSyntheticCount: numberValue(row.afterActiveSyntheticCount),
  };
}

export async function persistSyntheticLosNormalizedDetails(records: SyntheticLosRecord[]) {
  if (records.length === 0) {
    return {
      persons: 0,
      contacts: 0,
      addresses: 0,
      employments: 0,
      incomeSources: 0,
      liabilities: 0,
      properties: 0,
      valuations: 0,
      interactions: 0,
    };
  }

  const client = getClient();
  const rpcResult = await client.rpc("foundation_persist_synthetic_los_details", {
    records_payload: records,
  });

  if (!rpcResult.error) {
    const counts = (rpcResult.data ?? {}) as Row;

    return {
      persons: numberValue(counts.persons),
      contacts: numberValue(counts.contacts),
      addresses: numberValue(counts.addresses),
      employments: numberValue(counts.employments),
      incomeSources: numberValue(counts.incomeSources),
      liabilities: numberValue(counts.liabilities),
      properties: numberValue(counts.properties),
      valuations: numberValue(counts.valuations),
      interactions: numberValue(counts.interactions),
    };
  }

  throw new Error(rpcResult.error.message);
}

export async function recordSyntheticLosBatchMetadata({
  importBatchId,
  records,
  scenario,
  seed,
  targetSize,
  generationMode,
  activeApplicationCount,
}: {
  importBatchId: string;
  records: SyntheticLosRecord[];
  scenario: string;
  seed: string;
  targetSize: number;
  generationMode: string;
  activeApplicationCount: number;
}): Promise<SyntheticBatchMetadataResult> {
  const datasetId = "demo-synthetic-los";
  const batchId = `synlos-${importBatchId || seed}-${Date.now()}`;

  if (records.length === 0) {
    throw new Error("No Synthetic LOS records are available for batch metadata persistence.");
  }

  const client = getClient();

  const workspace = await queryOrThrow(
    client
      .from("foundation_workspaces")
      .select("id")
      .eq("workspace_key", "synthetic-demo")
      .maybeSingle(),
  );
  const workspaceId = text((workspace as Row | null)?.id);

  if (!workspaceId) {
    throw new Error("Synthetic demo workspace was not found.");
  }

  const connection = await queryOrThrow(
    client
      .schema("platform")
      .from("source_connections")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("source_system", "SYNTHETIC_LOS")
      .maybeSingle(),
  );
  const importBatch = importBatchId
    ? await queryOrThrow(
        client
          .schema("ingestion")
          .from("import_batches")
          .select("ingestion_run_id")
          .eq("id", importBatchId)
          .maybeSingle(),
      )
    : null;
  const dataset = await queryOrThrow(
    client
      .schema("ingestion")
      .from("synthetic_datasets")
      .upsert({
        workspace_id: workspaceId,
        dataset_id: datasetId,
        name: "LOS Source Simulator demo portfolio",
        scenario,
        seed,
        target_size: targetSize,
        status: "active",
        archived_at: null,
      }, { onConflict: "workspace_id,dataset_id" })
      .select("id")
      .single(),
  );
  const syntheticDatasetId = text((dataset as Row).id);
  const batch = await queryOrThrow(
    client
      .schema("ingestion")
      .from("synthetic_batches")
      .insert({
        workspace_id: workspaceId,
        synthetic_dataset_id: syntheticDatasetId,
        batch_id: batchId,
        name: `${scenario} ${generationMode}`,
        scenario,
        seed,
        target_size: targetSize,
        generation_mode: generationMode,
        active_application_count: activeApplicationCount,
        status: "active",
        ingestion_run_id: text((importBatch as Row | null)?.ingestion_run_id) || null,
        source_connection_id: text((connection as Row | null)?.id) || null,
      })
      .select("id")
      .single(),
  );
  const syntheticBatchId = text((batch as Row).id);
  const applicationReferences = records.map((record) => record.sourceApplicationId);
  const sourceRecordIds = records.map((record) => `SYNTHETIC_LOS-${record.sourceApplicationId}`);

  await Promise.all([
    queryOrThrow(
      client
        .schema("core")
        .from("applications")
        .update({
          synthetic_dataset_id: syntheticDatasetId,
          synthetic_batch_id: syntheticBatchId,
          data_environment: "synthetic",
        })
        .eq("workspace_id", workspaceId)
        .in("application_reference", applicationReferences),
    ),
    queryOrThrow(
      client
        .schema("ingestion")
        .from("raw_source_records")
        .update({
          synthetic_dataset_id: syntheticDatasetId,
          synthetic_batch_id: syntheticBatchId,
          data_environment: "synthetic",
        })
        .eq("workspace_id", workspaceId)
        .eq("source_system", "SYNTHETIC_LOS")
        .in("source_record_id", sourceRecordIds),
    ),
  ]);

  return { persisted: true, datasetId, batchId };
}

export async function getSyntheticLosApplicationCount() {
  const client = getClient();
  const rows = await queryOrThrow(
    client
      .from("foundation_application_current_view")
      .select("application_id, application_reference")
      .eq("workspace_key", "synthetic-demo")
      .ilike("application_reference", "synlos-%"),
  );

  return ((rows ?? []) as Row[]).length;
}

export async function clearSyntheticLosApplications({
  action,
}: {
  action: "archive" | "delete";
}): Promise<SyntheticPortfolioControlResult> {
  const client = getClient();
  const beforeActiveSyntheticCount = await getSyntheticLosApplicationCount();
  const workspace = await queryOrThrow(
    client
      .from("foundation_workspaces")
      .select("id")
      .eq("workspace_key", "synthetic-demo")
      .maybeSingle(),
  );
  const workspaceId = text((workspace as Row | null)?.id);

  if (!workspaceId) {
    throw new Error("Synthetic demo workspace was not found.");
  }

  const rpcResult = await client.rpc("foundation_clear_synthetic_los", { control_action: action });

  if (!rpcResult.error) {
    const result = (rpcResult.data ?? {}) as Row;

    return {
      affectedApplications: numberValue(result.affectedApplications),
      beforeActiveSyntheticCount,
      afterActiveSyntheticCount: numberValue(result.afterActiveSyntheticCount),
      action: action === "archive" ? "archived" : "deleted",
    };
  }

  throw new Error(rpcResult.error.message);
}
