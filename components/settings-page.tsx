"use client";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import type { CopilotConfig } from "@/lib/ai/types";
import { safetyNotes } from "@/lib/site";
import { ui } from "@/lib/ui";
import { formatDate } from "@/lib/utils";

type IntegrationStatusCounts = {
  sourceEvents?: number;
  auditEvents?: number;
};

function statusCount(
  status: Record<string, unknown> | null,
  key: keyof IntegrationStatusCounts,
) {
  const counts = status?.counts as IntegrationStatusCounts | undefined;
  return counts?.[key] ?? 0;
}

export function SettingsPageContent({ copilotConfig }: { copilotConfig: CopilotConfig }) {
  const { dataSource, hydrated, integrationStatus, refreshIntegratedApplication, resetToSynthetic } =
    useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading settings..." />;
  }

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Data source"
        title="Current local operating data"
        description="This page keeps technical and dataset details away from the customer-facing operating screens."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-medium text-slate-700">Data source</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{dataSource.source}</p>
          </article>
          <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-medium text-slate-700">Last import time</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">
              {dataSource.lastImportTime ? formatDate(dataSource.lastImportTime) : "Not imported yet"}
            </p>
          </article>
          <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-medium text-slate-700">Applications</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{dataSource.applicationCount}</p>
          </article>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Integration configuration"
        title="Runtime health"
        description="Server-side configuration status for the functional integration slice. Secret values are never displayed."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <ConfigTile label="Data mode" value={String(integrationStatus?.dataMode ?? "Checking")} />
          <ConfigTile label="Supabase configured" value={Boolean(integrationStatus?.supabaseConfigured) ? "Yes" : "No"} />
          <ConfigTile label="Database health" value={String(integrationStatus?.databaseHealth ?? "Checking")} />
          <ConfigTile label="Demo event API" value={Boolean(integrationStatus?.demoEventApiEnabled) ? "Enabled" : "Disabled"} />
          <ConfigTile label="OpenAI configured" value={Boolean(integrationStatus?.openAiConfigured) ? "Yes" : "No"} />
          <ConfigTile
            label="Last health check"
            value={
              typeof integrationStatus?.lastHealthCheckAt === "string"
                ? formatDate(integrationStatus.lastHealthCheckAt)
                : "Not checked"
            }
          />
          <ConfigTile label="Source events" value={String(statusCount(integrationStatus, "sourceEvents"))} />
          <ConfigTile label="Audit events" value={String(statusCount(integrationStatus, "auditEvents"))} />
        </div>
        <p className="mt-5 rounded-2xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
          {String(integrationStatus?.configurationState ?? "Waiting for integration health check.")}
        </p>
        <button type="button" onClick={() => void refreshIntegratedApplication()} className={`mt-5 ${ui.buttonSecondary}`}>
          Refresh integration health
        </button>
      </SectionCard>

      <SectionCard
        eyebrow="Operating constraints"
        title="AI mode and product safety"
        description="The app is rules-assisted and operationally focused. It does not act as a credit decision engine."
      >
        <div className="flex flex-wrap gap-3">
          <StatusPill label={copilotConfig.badgeLabel} tone="blue" />
          <StatusPill label="No live integrations" tone="blue" />
          <StatusPill label="No outbound communications" tone="blue" />
          <StatusPill label="No credit decisioning" tone="red" />
          <StatusPill label="Synthetic data" tone="teal" />
        </div>
        <ul className="mt-6 space-y-2 text-sm leading-6 text-slate-700">
          {safetyNotes.map((note) => (
            <li key={note} className="rounded-2xl bg-slate-50 px-4 py-3">
              {note}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={resetToSynthetic}
          className={`mt-6 ${ui.buttonSecondary}`}
        >
          Reset to synthetic demo data
        </button>
      </SectionCard>
    </div>
  );
}

function ConfigTile({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 break-words text-xl font-semibold text-slate-950">{value}</p>
    </article>
  );
}
