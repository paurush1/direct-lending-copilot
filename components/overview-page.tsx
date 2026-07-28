"use client";

import Link from "next/link";

import { LoadingPanel } from "@/components/loading-panel";
import { LifecycleFunnel } from "@/components/lifecycle-funnel";
import { MetricCard } from "@/components/metric-card";
import { OperatingQueueSelector } from "@/components/operating-queue-selector";
import { PortfolioCopilotPanel } from "@/components/portfolio-copilot-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import type { CopilotConfig } from "@/lib/ai/types";
import { getInsightSnapshot, getOverviewMetrics, getStageStats } from "@/lib/analytics";
import { getOperatingQueueSummaries } from "@/lib/operating-queues";
import { ui } from "@/lib/ui";

export function OverviewPage({ copilotConfig }: { copilotConfig: CopilotConfig }) {
  const { applications, hydrated } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading command centre..." />;
  }

  const metrics = getOverviewMetrics(applications);
  const insightSnapshot = getInsightSnapshot(applications);
  const operatingQueues = getOperatingQueueSummaries(applications);
  const heroMetrics = [
    "high-abandonment-risk",
    "document-gaps",
    "ready-for-review",
    "follow-up-drafts",
  ]
    .map((key) => metrics.find((metric) => metric.key === key))
    .filter(Boolean);
  const stageStats = getStageStats(applications).filter((item) => item.applications > 0).slice(0, 5);

  return (
    <div className="space-y-8">
      <section className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
        <div className="rounded-[2.5rem] border border-slate-200 bg-[linear-gradient(180deg,#ffffff_0%,#f7fbfc_100%)] p-8 shadow-sm">
          <StatusPill label="Operating command centre" tone="teal" />
          <h1 className="mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            Find stuck home-loan applications before customers drop off.
          </h1>
          <p className="mt-5 max-w-4xl text-lg leading-8 text-slate-700">
            Direct Lending Copilot helps digital home lenders detect customer friction, document gaps and readiness blockers, then recommends the next-best action for customer and lending teams.
          </p>
          <div className="mt-5 rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
            Designed for direct digital home lenders where customers apply online directly and are supported by customer and lending operations teams.
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/applications" className={ui.buttonPrimary}>
              Open Applications Workbench
            </Link>
            <Link href="/insights" className={ui.buttonSecondary}>
              View CX Insights
            </Link>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/queue" className={ui.buttonSecondary}>
              Open Intervention Queue
            </Link>
            <Link href="/upload" className={ui.buttonSecondary}>
              Open Upload Centre
            </Link>
          </div>
        </div>

        <SectionCard
          eyebrow="Operating snapshot"
          title="Live portfolio read"
          description="A compact snapshot of the current direct-lending operating portfolio."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {heroMetrics.map((metric) => (
              <Link
                key={metric!.key}
                href={metric!.href}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 transition hover:border-slate-300 hover:bg-white"
              >
                <p className="text-sm font-medium text-slate-600">{metric!.title}</p>
                <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{metric!.value}</p>
                <p className="mt-2 text-sm leading-6 text-slate-700">{metric!.description}</p>
              </Link>
            ))}
          </div>
        </SectionCard>
      </section>

      <SectionCard
        eyebrow="Lifecycle funnel"
        title="Application journey health"
        description="Event-based stage counts, cohort share, previous-stage conversion, dwell time, and SLA pressure."
      >
        <LifecycleFunnel applications={applications} />
      </SectionCard>

      <SectionCard
        eyebrow="Portfolio snapshot"
        title="Current operating metrics"
        description="Computed from the current local application dataset."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-3">
          {metrics.map((metric) => (
            <MetricCard
              key={metric.key}
              title={metric.title}
              value={metric.value}
              detail={metric.description}
              formula={metric.formula}
              formulaDetails={metric.formulaDetails}
              href={metric.href}
            />
          ))}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Manager Copilot"
        title="Ask Copilot"
        description="Bring portfolio-level troubleshooting and prioritisation forward so managers can ask for help immediately."
      >
        <PortfolioCopilotPanel
          applications={applications}
          compact
          showExpandLink
          copilotConfig={copilotConfig}
        />
      </SectionCard>

      <SectionCard
        eyebrow="Operating queues"
        title="Main operating queues"
        description="Compact operational selectors for the queues managers and customer teams work most often."
      >
        <OperatingQueueSelector queues={operatingQueues} />
      </SectionCard>

      <SectionCard
        eyebrow="Workspace value"
        title="How the workspace helps"
        description="A calmer operating view for customer operations, lending operations, retention teams, and product/CX leaders."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            "Identify stuck applications",
            "Diagnose customer friction and evidence gaps",
            "Prioritise next-best actions",
            "Surface recurring CX issues",
          ].map((item) => (
            <div key={item} className="rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-4 text-sm font-medium leading-6 text-slate-800">
              {item}
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="grid gap-8 xl:grid-cols-[1.08fr_0.92fr]">
        <SectionCard
          eyebrow="Key blockers"
          title="Top friction issues this week"
          description="A compact read on the blockers and friction themes most likely to drive customer effort or operational delay."
        >
          <div className="grid gap-4 md:grid-cols-2">
            {insightSnapshot.topFrictionReasons.slice(0, 4).map((reason) => (
              <Link
                key={reason.key}
                href={reason.href}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 hover:bg-white"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-950">{reason.label}</p>
                  <StatusPill label={`${reason.count}`} tone="blue" />
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-700">
                  {reason.metricImpacted}
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-600">
                  {reason.recommendedIntervention}
                </p>
              </Link>
            ))}
          </div>
        </SectionCard>

        <SectionCard
          eyebrow="Stage performance"
          title="Where the journey is slowing down"
          description="Current stage dwell times and breach patterns."
        >
          <div className={ui.tableShell}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    {["Stage", "Applications", "Average days", "SLA breaches"].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {stageStats.map((row) => (
                    <tr key={row.stage} className={ui.tableRow}>
                      <td className="px-4 py-4 font-semibold text-slate-950">{row.stage}</td>
                      <td className="px-4 py-4">{row.applications}</td>
                      <td className="px-4 py-4">{row.averageDays.toFixed(1)}</td>
                      <td className="px-4 py-4">{row.breached}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
