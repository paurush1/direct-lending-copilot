"use client";

import Link from "next/link";
import { useMemo } from "react";

import { EmptyState } from "@/components/empty-state";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { getInterventionQueues } from "@/lib/analytics";
import { ui } from "@/lib/ui";

export function InterventionQueuePage({
  queueFilter,
}: {
  queueFilter?: string;
}) {
  const { applications, hydrated } = useApplicationStore();

  const queues = useMemo(() => getInterventionQueues(applications), [applications]);
  const visibleQueues = queueFilter
    ? queues.filter((queue) => queue[0]?.queue === queueFilter)
    : queues;

  if (!hydrated) {
    return <LoadingPanel label="Loading intervention queues..." />;
  }

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Intervention Queue"
        title="Action-oriented customer-operations queues"
        description="This is the operating differentiator: direct digital lenders need a system that spots the stuck customer and routes the right intervention quickly."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {queues.map((queue) => (
            <article key={queue[0]?.queue ?? "empty"} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold text-slate-950">{queue[0]?.queue ?? "Queue"}</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{queue.length}</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                {queue[0]?.metricImpacted ?? "Intervention queue for application triage."}
              </p>
            </article>
          ))}
        </div>
      </SectionCard>

      {visibleQueues.length === 0 ? (
        <EmptyState
          title="No queue items found"
          description="The selected intervention queue is empty right now."
          ctaHref="/applications"
          ctaLabel="Open Applications Workbench"
        />
      ) : (
        visibleQueues.map((queue) => (
          <SectionCard
            key={queue[0]?.queue ?? "queue"}
            eyebrow="Queue"
            title={queue[0]?.queue ?? "Intervention queue"}
            description="Applications grouped by the action the team should take next."
          >
            {queue.length === 0 ? (
              <EmptyState
                title="No applications currently in this queue"
                description="As data changes or more files are imported, new queue items will appear here."
              />
            ) : (
              <div className="grid gap-4">
                {queue.map((item) => (
                  <article key={`${item.queue}-${item.applicationId}`} className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                          <StatusPill label={item.stage} tone="white" />
                          <StatusPill
                            label={item.frictionLabel}
                            tone={item.frictionLabel === "At risk of abandonment" ? "red" : item.frictionLabel === "High friction" ? "amber" : "green"}
                          />
                        </div>
                        <h3 className="text-xl font-semibold tracking-tight text-slate-950">
                          {item.customerName}
                        </h3>
                        <p className="text-sm leading-7 text-slate-700">{item.primaryBlocker}</p>
                        <div className="grid gap-2 text-sm text-slate-700 md:grid-cols-2">
                          <p><span className="font-semibold text-slate-900">Days stuck:</span> {item.daysStuck}</p>
                          <p><span className="font-semibold text-slate-900">Metric impacted:</span> {item.metricImpacted}</p>
                          <p><span className="font-semibold text-slate-900">Recommended intervention:</span> {item.recommendedIntervention}</p>
                          <p><span className="font-semibold text-slate-900">Suggested owner:</span> {item.suggestedOwner}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-start gap-3 xl:items-end">
                        {item.draftMessageAvailable ? (
                          <StatusPill label="Draft message available" tone="blue" />
                        ) : (
                          <StatusPill label="Manual follow-up needed" tone="white" />
                        )}
                        <Link
                          href={`/applications/${item.applicationId}`}
                          className={ui.buttonPrimary}
                        >
                          Open application
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </SectionCard>
        ))
      )}
    </div>
  );
}
