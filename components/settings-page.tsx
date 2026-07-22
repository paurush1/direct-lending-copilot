"use client";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import type { CopilotConfig } from "@/lib/ai/types";
import { safetyNotes } from "@/lib/site";
import { ui } from "@/lib/ui";
import { formatDate } from "@/lib/utils";

export function SettingsPageContent({ copilotConfig }: { copilotConfig: CopilotConfig }) {
  const { dataSource, hydrated, resetToSynthetic } = useApplicationStore();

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
