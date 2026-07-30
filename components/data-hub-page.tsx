"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { previewCsvImport, previewJsonImport, sampleCsvTemplate, sampleJsonTemplate } from "@/lib/import";
import type { ImportPreview } from "@/lib/types";
import { ui } from "@/lib/ui";
import { cn, formatDate } from "@/lib/utils";

type DataHubTab = "sources" | "ingest" | "runs" | "quality";
type GenerationMode = "replace_demo_portfolio" | "add_new_applications" | "update_existing_applications";
type UpdateScenario =
  | "document_received"
  | "document_rejected"
  | "valuation_completed"
  | "customer_contact_added"
  | "unresolved_question_resolved"
  | "stage_advanced"
  | "application_withdrawn";

type GenerationResult = {
  sourceSystem: string;
  sourceType?: string;
  workspaceScope?: string;
  generationMode?: GenerationMode;
  dataset?: string;
  seed?: string;
  importBatchId?: string;
  ingestionRunId?: string;
  committed?: boolean;
  rawRecordsInserted?: number;
  partiesCreated?: number;
  documentsCreated?: number;
  interactionsCreated?: number;
  databaseSchema?: string;
  supabaseProjectRef?: string;
  recordsReceived?: number;
  importedSuccessfully?: number;
  importedWithWarnings?: number;
  rejected?: number;
  applicationsCreated?: number;
  applicationsUpdated?: number;
  duplicatesIgnored?: number;
  dataQualityIssuesCreated?: number;
  beforeAfter?: Array<{
    applicationId: string;
    before: { stage: string; valuationStatus: string; contactCount: number; missingDocuments: string[] } | null;
    after: { stage: string; valuationStatus: string; contactCount: number; missingDocuments: string[] };
  }>;
  validationIssues?: Array<{
    sourceApplicationId: string;
    issueType: string;
    severity: "warning" | "error";
    summary: string;
  }>;
  beforeActiveSyntheticCount?: number;
  afterActiveSyntheticCount?: number;
  affectedApplications?: number;
  action?: "archived" | "deleted";
  normalizedEntityCounts?: Record<string, number>;
  viewUpdatedApplicationsHref?: string;
};

type ImportHistoryRow = {
  id?: string;
  source_type?: string;
  status?: string;
  created_at?: string;
  confirmed_at?: string;
  row_count?: number;
  valid_row_count?: number;
  invalid_row_count?: number;
};

const emptyPreview: ImportPreview = { source: "Uploaded CSV", validApplications: [], rows: [] };
const portfolioSizes = [5, 10, 15, 25, 50, 100] as const;
const presets = [
  "Balanced portfolio",
  "Document-heavy",
  "Customer-friction-heavy",
  "Valuation delays",
  "Review-ready portfolio",
  "Data-quality test",
] as const;
const updateScenarios = [
  { value: "document_received", label: "Document received" },
  { value: "document_rejected", label: "Document rejected" },
  { value: "valuation_completed", label: "Valuation completed" },
  { value: "customer_contact_added", label: "Customer contact added" },
  { value: "unresolved_question_resolved", label: "Unresolved question resolved" },
  { value: "stage_advanced", label: "Stage advanced" },
  { value: "application_withdrawn", label: "Application withdrawn" },
] as const;
const generationModes = [
  { value: "replace_demo_portfolio", label: "Replace demo portfolio" },
  { value: "add_new_applications", label: "Add new applications" },
  { value: "update_existing_applications", label: "Update existing applications" },
] as const;

export function DataHubPage() {
  const { hydrated, importApplications, refreshIntegratedApplication, integrationStatus, rawApplications } = useApplicationStore();
  const [activeTab, setActiveTab] = useState<DataHubTab>("sources");
  const [portfolioSize, setPortfolioSize] = useState<(typeof portfolioSizes)[number]>(15);
  const [preset, setPreset] = useState<(typeof presets)[number]>("Balanced portfolio");
  const [generationMode, setGenerationMode] = useState<GenerationMode>("replace_demo_portfolio");
  const [updateScenario, setUpdateScenario] = useState<UpdateScenario>("document_received");
  const [seed, setSeed] = useState("pilot-demo-001");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [qualityRate, setQualityRate] = useState(0.05);
  const [generationResult, setGenerationResult] = useState<GenerationResult | null>(null);
  const [generationError, setGenerationError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [history, setHistory] = useState<ImportHistoryRow[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [preview, setPreview] = useState<ImportPreview>(emptyPreview);
  const [csvText, setCsvText] = useState(sampleCsvTemplate);
  const [jsonText, setJsonText] = useState(sampleJsonTemplate);
  const [uploadMessage, setUploadMessage] = useState("");

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    void fetch("/api/imports", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload) => {
        setHistory((payload.imports ?? []) as ImportHistoryRow[]);
        setHistoryError(payload.error ?? "");
      })
      .catch((error: unknown) => {
        setHistoryError(error instanceof Error ? error.message : "Import history unavailable.");
      });
  }, [hydrated, generationResult]);

  const latestImport = history[0] ?? null;
  const syntheticApplicationCount = rawApplications.filter((application) => application.sourceTag === "Synthetic LOS" || application.id.startsWith("synlos-")).length;
  const warningCount = generationResult?.validationIssues?.filter((issue) => issue.severity === "warning").length ?? 0;
  const attentionCount =
    (generationResult?.rejected ?? 0) +
    warningCount +
    Number(integrationStatus?.latestFailedEvent ? 1 : 0);
  const connectedSourceCount = 4;

  if (!hydrated) {
    return <LoadingPanel label="Loading Data Hub..." />;
  }

  async function generateSyntheticLosData() {
    setGenerating(true);
    setGenerationError("");

    const response = await fetch("/api/data/synthetic-los", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        portfolioSize,
        preset,
        seed,
        generationMode,
        updateScenario,
        advanced: {
          dataQualityIssueRate: qualityRate,
        },
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setGenerationError(payload.error ?? "Synthetic LOS generation failed.");
      setGenerating(false);
      return;
    }

    setGenerationResult(payload as GenerationResult);
    await refreshIntegratedApplication();
    setGenerating(false);
  }

  async function runSyntheticControlAction(
    controlAction: "restore_curated_demo" | "archive_synthetic_batch" | "delete_synthetic_batch" | "reset_synthetic_workspace",
  ) {
    if (controlAction === "delete_synthetic_batch") {
      const confirmed = window.confirm("Delete the active synthetic batch? This preserves non-synthetic records but cannot be undone.");

      if (!confirmed) {
        return;
      }
    }

    setGenerating(true);
    setGenerationError("");

    const response = await fetch("/api/data/synthetic-los", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        portfolioSize,
        preset,
        seed,
        generationMode,
        updateScenario,
        controlAction,
        confirmation: controlAction === "delete_synthetic_batch" ? "DELETE SYNTHETIC BATCH" : undefined,
        advanced: {
          dataQualityIssueRate: qualityRate,
        },
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      setGenerationError(payload.error ?? "Synthetic LOS control action failed.");
      setGenerating(false);
      return;
    }

    setGenerationResult(payload as GenerationResult);
    await refreshIntegratedApplication();
    setGenerating(false);
  }

  async function importPreview() {
    if (!preview.validApplications.length) {
      setUploadMessage("No valid records are ready to import yet.");
      return;
    }

    try {
      await importApplications(
        preview.validApplications,
        preview.source,
        preview.rows.filter((row) => row.errors.length === 0).map((row) => row.record),
      );
      setUploadMessage(`${preview.validApplications.length} application(s) persisted to Supabase.`);
      setPreview(emptyPreview);
      await refreshIntegratedApplication();
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : "Supabase import failed.");
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Data Hub"
        title="Bring source data into the operating workspace"
        description="Operate source ingestion, controlled demo data and data-quality checks from one Supabase-backed workspace."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Connected sources" value={String(connectedSourceCount)} detail="Synthetic LOS, CSV/JSON import, CRM demo, public products" />
          <SummaryCard label="Latest ingestion" value={latestImport?.source_type ?? "No run yet"} detail={latestImport?.created_at ? formatDate(latestImport.created_at) : "Generate or upload data to start"} />
          <SummaryCard label="Active synthetic records" value={String(generationResult?.afterActiveSyntheticCount ?? syntheticApplicationCount)} detail="Demo workspace only" />
          <SummaryCard label="Records requiring attention" value={String(attentionCount)} detail="Warnings, rejected rows, failed events" />
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => setActiveTab("ingest")} className={ui.buttonPrimary}>
            Open LOS Source Simulator
          </button>
          <button type="button" onClick={() => setActiveTab("ingest")} className={ui.buttonSecondary}>
            Upload CSV or JSON
          </button>
          <button type="button" onClick={() => setActiveTab("runs")} className={ui.buttonSecondary}>
            View runs
          </button>
        </div>
      </SectionCard>

      <div className="flex flex-wrap gap-2">
        {[
          ["sources", "Sources"],
          ["ingest", "Ingest"],
          ["runs", "Runs"],
          ["quality", "Data quality"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id as DataHubTab)}
            className={activeTab === id ? ui.tabActive : ui.tabInactive}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "sources" ? (
        <SourcesPanel
          generationResult={generationResult}
          history={history}
          integrationStatus={integrationStatus}
          syntheticApplicationCount={syntheticApplicationCount}
        />
      ) : null}

      {activeTab === "ingest" ? (
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <SectionCard
            eyebrow="Synthetic source"
            title="LOS Source Simulator"
            description="Demo workspace only. Generates source-shaped LOS records and sends them through the same Supabase ingestion and normalization path as external records."
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Generation mode">
                <select value={generationMode} onChange={(event) => setGenerationMode(event.target.value as GenerationMode)} className="input">
                  {generationModes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </Field>
              <Field label="Portfolio size">
                <select value={portfolioSize} onChange={(event) => setPortfolioSize(Number(event.target.value) as typeof portfolioSize)} className="input">
                  {portfolioSizes.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </Field>
              <Field label="Scenario preset">
                <select value={preset} onChange={(event) => setPreset(event.target.value as typeof preset)} className="input">
                  {presets.map((item) => <option key={item}>{item}</option>)}
                </select>
              </Field>
              <Field label="Deterministic random seed">
                <input value={seed} onChange={(event) => setSeed(event.target.value)} className="input" />
              </Field>
              <Field label="Update scenario">
                <select
                  value={updateScenario}
                  onChange={(event) => setUpdateScenario(event.target.value as UpdateScenario)}
                  className="input"
                  disabled={generationMode !== "update_existing_applications"}
                >
                  {updateScenarios.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </Field>
            </div>
            <div className="mt-4 rounded-[1.5rem] border border-teal-200 bg-teal-50 px-4 py-3 text-sm leading-6 text-teal-950">
              Replace mode archives only active synthetic demo records, preserves uploaded/API/non-synthetic records, and creates a fresh controlled batch.
            </div>

            <button
              type="button"
              onClick={() => setAdvancedOpen((current) => !current)}
              className={`mt-4 ${ui.buttonSubtle}`}
            >
              {advancedOpen ? "Hide advanced inputs" : "Show optional advanced inputs"}
            </button>

            {advancedOpen ? (
              <div className="mt-4 rounded-[1.5rem] border border-slate-300 bg-slate-50 p-4">
                <Field label={`Data-quality issue rate (${Math.round(qualityRate * 100)}%)`}>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.01}
                    value={qualityRate}
                    onChange={(event) => setQualityRate(Number(event.target.value))}
                    className="w-full accent-teal-700"
                  />
                </Field>
                <p className="mt-3 text-sm leading-6 text-slate-700">
                  Other mix controls are kept server-side for this release; presets provide purchase/refinance, occupancy, applicant and employment variation.
                </p>
              </div>
            ) : null}

            <button type="button" onClick={() => void generateSyntheticLosData()} disabled={generating} className={`mt-5 ${ui.buttonPrimary}`}>
              {generating ? "Running..." : "Run LOS Source Simulator"}
            </button>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => void runSyntheticControlAction("restore_curated_demo")} disabled={generating} className={ui.buttonSecondary}>
                Restore curated 15-application demo
              </button>
              <button type="button" onClick={() => void runSyntheticControlAction("archive_synthetic_batch")} disabled={generating} className={ui.buttonSecondary}>
                Archive synthetic batch
              </button>
              <button type="button" onClick={() => void runSyntheticControlAction("delete_synthetic_batch")} disabled={generating} className={ui.buttonSecondary}>
                Delete synthetic batch
              </button>
              <button type="button" onClick={() => void runSyntheticControlAction("reset_synthetic_workspace")} disabled={generating} className={ui.buttonSecondary}>
                Reset synthetic workspace
              </button>
            </div>
            {generationError ? (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
                {generationError}
              </p>
            ) : null}
          </SectionCard>

          <SectionCard
            eyebrow="Generation result"
            title="Ingestion summary"
            description="Created and updated records are shown immediately after the server-side import completes."
          >
            {generationResult ? (
              <GenerationSummary result={generationResult} />
            ) : (
              <EmptyState
                title="No generated run yet"
                description="Choose a generation mode, portfolio size, preset and seed, then run the simulator."
              />
            )}
          </SectionCard>

          <SectionCard
            eyebrow="CSV or JSON"
            title="Upload data"
            description="File uploads remain available inside Data Hub and continue using the persistent Supabase import path."
          >
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="text-sm font-semibold text-slate-950">CSV</p>
                <textarea value={csvText} onChange={(event) => { setCsvText(event.target.value); setPreview(previewCsvImport(event.target.value)); }} rows={8} className="mt-2 w-full rounded-[1.5rem] border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-700" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-950">JSON</p>
                <textarea value={jsonText} onChange={(event) => { setJsonText(event.target.value); setPreview(previewJsonImport(event.target.value)); }} rows={8} className="mt-2 w-full rounded-[1.5rem] border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-teal-700" />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <StatusPill label={`${preview.validApplications.length} valid`} tone="green" />
              <StatusPill label={`${preview.rows.filter((row) => row.errors.length).length} warnings/errors`} tone="amber" />
              <button type="button" onClick={() => void importPreview()} className={ui.buttonPrimary}>
                Import valid records
              </button>
            </div>
            {uploadMessage ? <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">{uploadMessage}</p> : null}
          </SectionCard>
        </div>
      ) : null}

      {activeTab === "runs" ? <HistoryPanel history={history} error={historyError} /> : null}
      {activeTab === "quality" ? <QualityPanel result={generationResult} /> : null}
    </div>
  );
}

function GenerationSummary({ result }: { result: GenerationResult }) {
  const rows = [
    ["Database commit", result.committed ? "Committed" : result.action ? "Control action" : "Not committed"],
    ["Ingestion run", result.ingestionRunId ? result.ingestionRunId.slice(0, 12) : "Not available"],
    ["Raw records inserted", result.rawRecordsInserted ?? 0],
    ["Records received", result.recordsReceived ?? 0],
    ["Imported successfully", result.importedSuccessfully ?? 0],
    ["Imported with warnings", result.importedWithWarnings ?? 0],
    ["Rejected", result.rejected ?? 0],
    ["Applications created", result.applicationsCreated ?? 0],
    ["Applications updated", result.applicationsUpdated ?? 0],
    ["Parties created", result.partiesCreated ?? 0],
    ["Documents created", result.documentsCreated ?? 0],
    ["Interactions created", result.interactionsCreated ?? 0],
    ["Duplicates ignored", result.duplicatesIgnored ?? 0],
    ["Data-quality issues created", result.dataQualityIssuesCreated ?? 0],
  ];

  return (
    <div>
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map(([label, value]) => (
          <SummaryCard key={label} label={String(label)} value={String(value)} detail={result.sourceSystem} />
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        {result.viewUpdatedApplicationsHref ? (
          <Link href={result.viewUpdatedApplicationsHref} className={ui.buttonPrimary}>
            View updated applications
          </Link>
        ) : null}
        <StatusPill label={`Run ${result.importBatchId || result.action || "not persisted"}`} tone="blue" />
        {result.supabaseProjectRef ? <StatusPill label={`Supabase ${result.supabaseProjectRef}`} tone="teal" /> : null}
        {result.committed ? <StatusPill label="Committed" tone="green" /> : null}
      </div>
      {result.databaseSchema ? (
        <p className="mt-4 rounded-[1.5rem] border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Database schema: {result.databaseSchema}
        </p>
      ) : null}
      {result.beforeAfter?.length ? (
        <div className={`mt-5 ${ui.tableShell}`}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className={ui.tableHead}>
                <tr>
                  {["Application", "Before", "After"].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.beforeAfter.slice(0, 8).map((row) => (
                  <tr key={row.applicationId} className={ui.tableRow}>
                    <td className="px-4 py-4 font-mono text-xs text-slate-700">{row.applicationId}</td>
                    <td className="px-4 py-4 text-slate-700">
                      {row.before ? `${row.before.stage}; ${row.before.valuationStatus}; ${row.before.contactCount} contact(s)` : "New application"}
                    </td>
                    <td className="px-4 py-4 text-slate-700">
                      {row.after.stage}; {row.after.valuationStatus}; {row.after.contactCount} contact(s)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : result.action ? (
        <p className="mt-5 rounded-[1.5rem] border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Control action {result.action} {result.affectedApplications ?? 0} synthetic application(s).
        </p>
      ) : null}
    </div>
  );
}

function SourcesPanel({
  generationResult,
  history,
  integrationStatus,
  syntheticApplicationCount,
}: {
  generationResult: GenerationResult | null;
  history: ImportHistoryRow[];
  integrationStatus: Record<string, unknown> | null;
  syntheticApplicationCount: number;
}) {
  const latestRun = history[0] ?? null;
  const latestRunDate = latestRun?.confirmed_at ?? latestRun?.created_at ?? "";
  const sourceRows = [
    {
      name: "SYNTHETIC_LOS",
      type: "Synthetic source",
      health: generationResult?.rejected ? "Warnings" : "Healthy",
      activeRecords: generationResult?.afterActiveSyntheticCount ?? syntheticApplicationCount,
      lastSuccessfulRun: generationResult?.importBatchId ? "Latest simulator run" : latestRunDate ? formatDate(latestRunDate) : "No run yet",
      received: generationResult?.recordsReceived ?? 0,
      created: generationResult?.applicationsCreated ?? 0,
      updated: generationResult?.applicationsUpdated ?? 0,
      warnings: generationResult?.importedWithWarnings ?? 0,
      failures: generationResult?.rejected ?? 0,
    },
    {
      name: "UPLOAD_CSV_JSON",
      type: "Manual file import",
      health: latestRun?.status === "confirmed" ? "Healthy" : "Ready",
      activeRecords: "Included in workspace",
      lastSuccessfulRun: latestRunDate ? formatDate(latestRunDate) : "No upload yet",
      received: latestRun?.row_count ?? 0,
      created: latestRun?.valid_row_count ?? 0,
      updated: 0,
      warnings: latestRun?.invalid_row_count ?? 0,
      failures: 0,
    },
    {
      name: "CRM_DEMO_WEBHOOK",
      type: "Event API",
      health: integrationStatus?.latestFailedEvent ? "Warning" : "Healthy",
      activeRecords: String(integrationStatus?.counts ? (integrationStatus.counts as Record<string, unknown>).applications ?? 0 : 0),
      lastSuccessfulRun: String(integrationStatus?.lastHealthCheckAt ?? "Not checked"),
      received: Number((integrationStatus?.counts as Record<string, unknown> | undefined)?.sourceEvents ?? 0),
      created: 0,
      updated: 0,
      warnings: integrationStatus?.latestFailedEvent ? 1 : 0,
      failures: integrationStatus?.latestFailedEvent ? 1 : 0,
    },
    {
      name: "CBA_PUBLIC_PRODUCTS_API",
      type: "Public product API",
      health: "Configured",
      activeRecords: "Product catalogue",
      lastSuccessfulRun: "See product catalogue refresh history",
      received: 0,
      created: 0,
      updated: 0,
      warnings: 0,
      failures: 0,
    },
  ];

  return (
    <SectionCard eyebrow="Sources" title="Source operations" description="Operational diagnostics for source health, ingestion counts and demo-data controls. Credentials and schedules remain under Admin.">
      <div className={ui.tableShell}>
        <table className="min-w-full text-left text-sm">
          <thead className={ui.tableHead}>
            <tr>
              {["Source", "Type", "Health", "Active records", "Latest successful run", "Received", "Created", "Updated", "Warnings", "Failures"].map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sourceRows.map((source) => (
              <tr key={source.name} className={ui.tableRow}>
                <td className="px-4 py-4 font-semibold text-slate-950">{source.name}</td>
                <td className="px-4 py-4 text-slate-700">{source.type}</td>
                <td className="px-4 py-4">
                  <StatusPill
                    label={source.health}
                    tone={source.failures ? "red" : source.warnings ? "amber" : source.health === "Configured" ? "blue" : "green"}
                  />
                </td>
                <td className="px-4 py-4 text-slate-700">{source.activeRecords}</td>
                <td className="px-4 py-4 text-slate-700">{source.lastSuccessfulRun}</td>
                <td className="px-4 py-4 text-slate-700">{source.received}</td>
                <td className="px-4 py-4 text-slate-700">{source.created}</td>
                <td className="px-4 py-4 text-slate-700">{source.updated}</td>
                <td className="px-4 py-4 text-slate-700">{source.warnings}</td>
                <td className="px-4 py-4 text-slate-700">{source.failures}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-5 rounded-[1.5rem] border border-slate-300 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
        Advanced source diagnostics are intentionally retained here in Data Hub; authentication, credentials, endpoint configuration, schedules and permissions belong in Admin.
      </p>
    </SectionCard>
  );
}

function HistoryPanel({ history, error }: { history: ImportHistoryRow[]; error: string }) {
  return (
    <SectionCard eyebrow="Ingestion history" title="Recent ingestion runs" description="Raw payloads are preserved server-side but are not displayed by default.">
      {error ? <p className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">{error}</p> : null}
      <div className={ui.tableShell}>
        <table className="min-w-full text-left text-sm">
          <thead className={ui.tableHead}>
            <tr>
              {["Run", "Source", "Channel", "Started", "Completed", "Received", "Created/updated", "Warnings", "Status"].map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {history.map((run, index) => (
              <tr key={run.id ?? index} className={ui.tableRow}>
                <td className="px-4 py-4 font-mono text-xs text-slate-700">{String(run.id ?? `run-${index + 1}`).slice(0, 12)}</td>
                <td className="px-4 py-4 text-slate-700">{run.source_type ?? "Unknown"}</td>
                <td className="px-4 py-4 text-slate-700">{run.source_type?.includes("CSV") ? "file" : run.source_type?.includes("Synthetic") ? "generator" : "manual"}</td>
                <td className="px-4 py-4 text-slate-700">{run.created_at ? formatDate(run.created_at) : "Unknown"}</td>
                <td className="px-4 py-4 text-slate-700">{run.confirmed_at ? formatDate(run.confirmed_at) : "Pending"}</td>
                <td className="px-4 py-4 text-slate-700">{run.row_count ?? 0}</td>
                <td className="px-4 py-4 text-slate-700">{run.valid_row_count ?? 0}</td>
                <td className="px-4 py-4 text-slate-700">{run.invalid_row_count ?? 0}</td>
                <td className="px-4 py-4"><StatusPill label={run.status ?? "unknown"} tone={run.status === "confirmed" ? "green" : "amber"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}

function QualityPanel({ result }: { result: GenerationResult | null }) {
  const issues = result?.validationIssues ?? [];

  return (
    <SectionCard eyebrow="Data quality" title="Records requiring attention" description="Corrections preserve the original source record; technical details are expandable in later admin workflows.">
      {issues.length === 0 ? (
        <EmptyState title="No data-quality issues in the latest generated run" description="Use the Data-quality test preset or increase the issue rate to demonstrate the queue." />
      ) : (
        <div className={ui.tableShell}>
          <table className="min-w-full text-left text-sm">
            <thead className={ui.tableHead}>
              <tr>
                {["Application/source record", "Issue type", "Severity", "Summary", "Status", "Action"].map((heading) => (
                  <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {issues.map((issue, index) => (
                <tr key={`${issue.sourceApplicationId}-${issue.issueType}-${index}`} className={ui.tableRow}>
                  <td className="px-4 py-4 font-mono text-xs text-slate-700">{issue.sourceApplicationId}</td>
                  <td className="px-4 py-4 text-slate-700">{issue.issueType}</td>
                  <td className="px-4 py-4"><StatusPill label={issue.severity} tone={issue.severity === "error" ? "red" : "amber"} /></td>
                  <td className="px-4 py-4 text-slate-700">{issue.summary}</td>
                  <td className="px-4 py-4 text-slate-700">Open</td>
                  <td className="px-4 py-4 text-slate-700">Assign or dismiss in Data Hub workflow</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

function SummaryCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-300 bg-white p-4">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 break-words text-2xl font-semibold text-slate-950">{value}</p>
      <p className="mt-2 text-sm leading-6 text-slate-600">{detail}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-semibold text-slate-950">
      {label}
      <div className={cn("mt-2")}>{children}</div>
    </label>
  );
}
