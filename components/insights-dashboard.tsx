"use client";

import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { getInsightSnapshot } from "@/lib/analytics";
import type { FrictionReasonInsight } from "@/lib/types";
import { ui } from "@/lib/ui";

export function InsightsDashboardPage() {
  const { applications, hydrated } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading CX insights..." />;
  }

  const snapshot = getInsightSnapshot(applications);

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="CX Insights"
        title="Computed customer-friction and operational insight"
        description="Surface recurring friction signals, evidence gaps, support questions, and product recommendations from the live demo portfolio."
      >
        <div className="grid gap-6 xl:grid-cols-2">
          <FrictionReasonList items={snapshot.topFrictionReasons} />
          <InsightList title="Top missing documents" items={snapshot.topMissingDocuments} />
          <InsightList title="Repeated support questions" items={snapshot.repeatedSupportQuestions} />
          <InsightList title="Stuck applications by stage" items={snapshot.stuckApplicationsByStage} />
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Stage insight"
        title="Average days by stage"
        description="Where the operating journey slows down most."
      >
        <div className={ui.tableShell}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className={ui.tableHead}>
                <tr>
                  {["Stage", "Applications", "Average days", "Median days", "75th percentile", "SLA breaches"].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {snapshot.averageDaysByStage.map((row) => (
                  <tr key={row.stage} className={ui.tableRow}>
                    <td className="px-4 py-4 font-semibold text-slate-950">{row.stage}</td>
                    <td className="px-4 py-4">{row.applications}</td>
                    <td className="px-4 py-4">{row.averageDays.toFixed(1)}</td>
                    <td className="px-4 py-4">{row.medianDays.toFixed(1)}</td>
                    <td className="px-4 py-4">{row.percentile75Days.toFixed(1)}</td>
                    <td className="px-4 py-4">{row.breached}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-8 xl:grid-cols-[0.95fr_1.05fr]">
        <SectionCard
          eyebrow="Cohorts"
          title="Customer cohorts with the highest friction"
          description="Cohort-level signals for where operations and CX teams should focus."
        >
          {snapshot.highestFrictionCohorts.length === 0 ? (
            <EmptyState title="No cohort insight available" description="Import more files to populate cohort analysis." />
          ) : (
            <div className="space-y-4">
              {snapshot.highestFrictionCohorts.map((item) => (
                <article key={item.cohort} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill label={`${item.frictionRate}% high friction`} tone={item.frictionRate >= 50 ? "amber" : "white"} />
                    <StatusPill label={`${item.applications} applications`} tone="blue" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-950">{item.cohort}</h3>
                  <Link href={item.href} className="mt-3 inline-flex text-sm font-semibold text-teal-800 underline-offset-4 hover:underline">
                    View matching applications
                  </Link>
                </article>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          eyebrow="Recommendations"
          title="Recommended CX and product improvements"
          description="Rules-assisted recommendations linked to affected applications, stages, and metrics."
        >
          <div className="space-y-4">
            {snapshot.recommendations.map((recommendation) => (
              <article key={recommendation.issue} className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap gap-2">
                  <StatusPill label={recommendation.affectedStage} tone="white" />
                  <StatusPill label={recommendation.metricImpacted} tone="teal" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-950">{recommendation.issue}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{recommendation.evidenceSignal}</p>
                <p className="mt-3 text-sm leading-6 text-slate-800">
                  <span className="font-semibold text-slate-900">Recommended product/CX change:</span> {recommendation.recommendedChange}
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-800">
                  <span className="font-semibold text-slate-900">Operational intervention:</span> {recommendation.operationalIntervention}
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-700">
                  Affected applications: {recommendation.affectedApplications.join(", ") || "None"}
                </p>
              </article>
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard
        eyebrow="Themes by purpose"
        title="CX themes by loan purpose"
        description="How friction themes vary between refinance, purchase, top-up, and investor journeys."
      >
        <div className="grid gap-4 xl:grid-cols-3">
          {snapshot.cxThemesByLoanPurpose.map((group) => (
            <article key={group.loanPurpose} className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-lg font-semibold text-slate-950">{group.loanPurpose}</h3>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-700">
                {group.themes.map((theme) => (
                  <li key={`${group.loanPurpose}-${theme.label}`} className="rounded-2xl bg-slate-50 px-4 py-3">
                    {theme.label} ({theme.count})
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

function FrictionReasonList({
  items,
}: {
  items: FrictionReasonInsight[];
}) {
  return (
    <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
      <h3 className="text-lg font-semibold text-slate-950">Top friction reasons</h3>
      <div className="mt-4 space-y-4">
        {items.map((item) => (
          <div key={item.key} className="rounded-[1.5rem] border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill label={`${item.count} applications`} tone={item.count >= 10 ? "amber" : "blue"} />
              {item.affectedStages.map((stage) => (
                <StatusPill key={`${item.key}-${stage}`} label={stage} tone="white" />
              ))}
            </div>
            <h4 className="mt-3 text-base font-semibold text-slate-950">{item.label}</h4>
            <p className="mt-2 text-sm leading-6 text-slate-700">{item.operationalSignal}</p>
            <p className="mt-3 text-sm leading-6 text-slate-800">
              <span className="font-semibold text-slate-900">Metric impacted:</span> {item.metricImpacted}
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-800">
              <span className="font-semibold text-slate-900">Recommended intervention:</span> {item.recommendedIntervention}
            </p>
            <Link href={item.href} className="mt-3 inline-flex text-sm font-semibold text-teal-800 underline-offset-4 hover:underline">
              View affected applications
            </Link>
          </div>
        ))}
      </div>
    </article>
  );
}

function InsightList({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; count: number; href: string }>;
}) {
  return (
    <article className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
      <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
      <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
        {items.map((item) => (
          <li key={`${title}-${item.label}`} className="flex items-center justify-between gap-4 rounded-2xl bg-white px-4 py-3">
            <span>{item.label}</span>
            <Link href={item.href} className="font-semibold text-teal-800 underline-offset-4 hover:underline">
              {item.count}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
