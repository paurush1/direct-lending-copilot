"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { ui } from "@/lib/ui";
import { formatDate } from "@/lib/utils";

type IntegrationStatusCounts = {
  applications?: number;
  documents?: number;
  customerInteractions?: number;
  sourceEvents?: number;
  auditEvents?: number;
};

type AdminSourcePayloadResponse = {
  committed?: boolean;
  ingestionRunId?: string;
  importBatchId?: string;
  sourceSystem?: string;
  canonicalSource?: string;
  recordsReceived?: number;
  rawRecordsInserted?: number;
  applicationsPersisted?: number;
  applicationsCreated?: number;
  applicationsUpdated?: number;
  readBackApplicationIds?: string[];
  missingReadBackApplicationIds?: string[];
  visibleInWorkbench?: boolean;
  databaseSchema?: string;
  supabaseProjectRef?: string;
  error?: string;
  validationIssues?: string[];
};

const adminJsonPayloadTemplate = JSON.stringify(
  [
    {
      customer_name: "API Demo Taylor Chen",
      applicant_type: "Single",
      loan_purpose: "Refinance",
      requested_amount: 685000,
      property_value: 950000,
      lvr: 72,
      stage: "Assessment ready",
      days_in_stage: 1,
      last_activity_date: "2026-07-30",
      owner_team: "Direct lending operations",
      readiness_score: 84,
      friction_score: 28,
      missing_documents: "",
      support_notes: "API payload confirms final payslip and payout statement received.",
      contact_count: 2,
      valuation_status: "Reviewed",
      primary_blocker: "No current blocker",
      next_best_action: "Move file to lending review handoff",
    },
  ],
  null,
  2,
);

function statusCount(
  status: Record<string, unknown> | null,
  key: keyof IntegrationStatusCounts,
) {
  const counts = status?.counts as IntegrationStatusCounts | undefined;
  return counts?.[key] ?? 0;
}

export function ConnectedSystemsPage() {
  const {
    hydrated,
    integrationStatus,
    refreshIntegratedApplication,
    activeRuleSimulation,
    clearRuleSimulation,
  } = useApplicationStore();
  const [simulationClearNotice, setSimulationClearNotice] = useState<string | null>(null);
  const [sourcePayloadToken, setSourcePayloadToken] = useState("");
  const [sourcePayloadText, setSourcePayloadText] = useState(adminJsonPayloadTemplate);
  const [sourcePayloadResult, setSourcePayloadResult] = useState<AdminSourcePayloadResponse | null>(null);
  const [sourcePayloadError, setSourcePayloadError] = useState<string | null>(null);
  const [sourcePayloadIssues, setSourcePayloadIssues] = useState<string[]>([]);
  const [sourcePayloadSending, setSourcePayloadSending] = useState(false);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    void refreshIntegratedApplication();
  }, [hydrated, refreshIntegratedApplication]);

  if (!hydrated) {
    return <LoadingPanel label="Loading source configuration..." />;
  }

  async function sendSourcePayload() {
    setSourcePayloadSending(true);
    setSourcePayloadError(null);
    setSourcePayloadIssues([]);
    setSourcePayloadResult(null);

    let parsedPayload: unknown;

    try {
      parsedPayload = JSON.parse(sourcePayloadText);
    } catch {
      setSourcePayloadError("Payload must be valid JSON before it can be sent.");
      setSourcePayloadSending(false);
      return;
    }

    if (activeRuleSimulation) {
      clearRuleSimulation();
      setSimulationClearNotice(
        "Simulation mode was exited because the Admin JSON payload changed the persisted application dataset.",
      );
    }

    try {
      const response = await fetch("/api/admin/source-payload", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-demo-token": sourcePayloadToken,
        },
        body: JSON.stringify({
          sourceName: "Admin Source configuration JSON payload",
          payload: parsedPayload,
        }),
      });
      const payload = (await response.json()) as AdminSourcePayloadResponse;

      if (!response.ok) {
        setSourcePayloadError(payload.error ?? "Admin JSON payload import failed.");
        setSourcePayloadIssues(payload.validationIssues ?? []);
        return;
      }

      setSourcePayloadResult(payload);
      await refreshIntegratedApplication();
    } catch (error) {
      setSourcePayloadError(
        error instanceof Error ? error.message : "Admin JSON payload import failed.",
      );
    } finally {
      setSourcePayloadSending(false);
    }
  }

  return (
    <div className="space-y-8">
      {simulationClearNotice ? (
        <div className="rounded-[1.5rem] border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
          {simulationClearNotice}
        </div>
      ) : null}

      <SectionCard
        eyebrow="Credential status"
        title="Runtime and Supabase status"
        description="This status is returned by the live server API. The browser never reads or displays Supabase secret keys."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
          <MetricTile label="Data mode" value={String(integrationStatus?.dataMode ?? "Checking")} />
          <MetricTile label="Database health" value={String(integrationStatus?.databaseHealth ?? "Checking")} />
          <MetricTile
            label="Payload API guard"
            value={integrationStatus?.demoEventApiEnabled ? "Token configured" : "Token missing"}
          />
          <MetricTile label="Applications" value={String(statusCount(integrationStatus, "applications"))} />
          <MetricTile label="Source events" value={String(statusCount(integrationStatus, "sourceEvents"))} />
          <MetricTile
            label="Last health check"
            value={
              typeof integrationStatus?.lastHealthCheckAt === "string"
                ? formatDate(integrationStatus.lastHealthCheckAt)
                : "Not checked"
            }
          />
        </div>
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
          {String(integrationStatus?.configurationState ?? "Waiting for integration status.")}
        </p>
      </SectionCard>

      <SectionCard
        eyebrow="Admin source configuration"
        title="Send JSON source payload"
        description="Use this to demonstrate a source-shaped JSON message being validated, committed to Supabase, and read back by the Applications Workbench."
      >
        <div className="grid gap-6 xl:grid-cols-[1fr_0.9fr]">
          <div>
            <div className="rounded-[1.5rem] border border-slate-200 bg-slate-950 p-5 text-sm text-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-white">Editable API payload</p>
                  <p className="mt-1 text-slate-300">
                    Flat JSON source fields are mapped through the normalized foundation import path.
                  </p>
                </div>
                <StatusPill label="Preview-only source console" tone="blue" />
              </div>
              <textarea
                value={sourcePayloadText}
                onChange={(event) => setSourcePayloadText(event.target.value)}
                rows={18}
                spellCheck={false}
                className="mt-4 w-full rounded-[1.25rem] border border-slate-700 bg-slate-900 px-4 py-3 font-mono text-xs leading-6 text-slate-100 outline-none transition placeholder:text-slate-400 focus:border-teal-300 focus:ring-2 focus:ring-teal-300/30"
                aria-label="Admin JSON source payload"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <label className="w-full max-w-md text-sm font-semibold text-slate-950" htmlFor="source-payload-token">
                Demo admin token
                <input
                  id="source-payload-token"
                  type="password"
                  value={sourcePayloadToken}
                  onChange={(event) => setSourcePayloadToken(event.target.value)}
                  placeholder="Enter demo admin token"
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-teal-700 focus:ring-4 focus:ring-teal-100"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void sendSourcePayload()}
                disabled={sourcePayloadSending || !sourcePayloadToken}
                className={ui.buttonPrimary}
              >
                {sourcePayloadSending ? "Sending payload..." : "Send API payload"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourcePayloadText(adminJsonPayloadTemplate);
                  setSourcePayloadError(null);
                  setSourcePayloadIssues([]);
                }}
                disabled={sourcePayloadSending}
                className={ui.buttonSecondary}
              >
                Reset sample payload
              </button>
              <Link className={ui.buttonSecondary} href="/applications">
                Open Applications Workbench
              </Link>
            </div>

            {sourcePayloadError ? (
              <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                <p className="font-semibold">{sourcePayloadError}</p>
                {sourcePayloadIssues.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {sourcePayloadIssues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="rounded-[1.5rem] border border-teal-200 bg-teal-50 p-5">
              <StatusPill label="Supabase foundation path" tone="teal" />
              <p className="mt-4 text-sm font-semibold text-slate-950">What this demonstrates</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                The payload is sent to a Next.js API route, validated as an application source
                record, written as raw source data, normalized into foundation tables, and then
                refreshed into the Workbench from Supabase.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-teal-900">
                Canonical source: Uploaded JSON / source demo: Admin JSON payload
              </p>
            </div>

            <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
              <p className="text-sm font-semibold text-slate-950">Database commit proof</p>
              {sourcePayloadResult ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <MetricTile
                    label="Commit status"
                    value={sourcePayloadResult.committed ? "Committed" : "Not committed"}
                  />
                  <MetricTile label="Ingestion run" value={sourcePayloadResult.ingestionRunId ?? "Not returned"} />
                  <MetricTile label="Raw records inserted" value={String(sourcePayloadResult.rawRecordsInserted ?? 0)} />
                  <MetricTile label="Applications persisted" value={String(sourcePayloadResult.applicationsPersisted ?? 0)} />
                  <MetricTile label="Created" value={String(sourcePayloadResult.applicationsCreated ?? 0)} />
                  <MetricTile label="Updated" value={String(sourcePayloadResult.applicationsUpdated ?? 0)} />
                  <MetricTile label="Workbench read-back" value={sourcePayloadResult.visibleInWorkbench ? "Visible" : "Check needed"} />
                  <MetricTile label="Supabase project" value={sourcePayloadResult.supabaseProjectRef ?? "Not returned"} />
                </div>
              ) : (
                <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  Send the payload to show the committed ingestion run, raw record count,
                  created/updated application count and Workbench read-back status.
                </p>
              )}

              {sourcePayloadResult?.readBackApplicationIds?.length ? (
                <p className="mt-4 break-words rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                  Read back application ID(s): {sourcePayloadResult.readBackApplicationIds.join(", ")}
                </p>
              ) : null}

              {sourcePayloadResult?.missingReadBackApplicationIds?.length ? (
                <p className="mt-4 break-words rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
                  Not yet visible in Workbench read-back: {sourcePayloadResult.missingReadBackApplicationIds.join(", ")}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 break-words text-base font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}
