"use client";

import { LoadingPanel } from "@/components/loading-panel";
import { MetricCard } from "@/components/metric-card";
import { SectionCard } from "@/components/section-card";
import { useApplicationStore } from "@/lib/application-store";
import {
  getDocumentMetrics,
  getFrictionMetrics,
  getFunnelMetrics,
  getInterventionMetrics,
  getStagePerformanceMetrics,
  getStageStats,
} from "@/lib/analytics";
import { ui } from "@/lib/ui";

export function MetricsDashboardPage() {
  const { applications, hydrated } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading metrics dashboard..." />;
  }

  const funnel = getFunnelMetrics(applications);
  const stage = getStagePerformanceMetrics(applications);
  const documentMetrics = getDocumentMetrics(applications);
  const friction = getFrictionMetrics(applications);
  const intervention = getInterventionMetrics(applications);
  const stageStats = getStageStats(applications);
  const sections = [
    { title: "Funnel and conversion", metrics: funnel },
    { title: "Stage performance", metrics: stage },
    { title: "Document and evidence quality", metrics: documentMetrics },
    { title: "Customer friction", metrics: friction },
    { title: "Intervention outcomes", metrics: intervention },
  ];

  return (
    <div className="space-y-8">
      {sections.map((section) => (
        <SectionCard
          key={section.title}
          eyebrow="Metrics"
          title={section.title}
          description="Computed directly from the current synthetic and imported application portfolio."
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {section.metrics.map((metric) => (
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
      ))}

      <SectionCard
        eyebrow="Stage distribution"
        title="Average days by stage"
        description="Stage-level operational performance with averages, medians, upper quartiles, and SLA breaches."
      >
        <div className={ui.tableShell}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className={ui.tableHead}>
                <tr>
                  {["Stage", "Applications", "Average days", "Median days", "75th percentile", "SLA breaches"].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {stageStats.map((row) => (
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
    </div>
  );
}
