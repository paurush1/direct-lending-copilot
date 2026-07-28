"use client";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import { policyPack } from "@/lib/policy-pack";
import { ui } from "@/lib/ui";
import { today } from "@/lib/types";

const systems = [
  {
    name: "Mock LOS",
    role: "Lifecycle stage, loan request, property and LVR signals",
    status: "Synthetic mock",
  },
  {
    name: "Mock CRM",
    role: "Customer concern, owner team and contact-history signals",
    status: "Synthetic mock",
  },
  {
    name: "Mock document portal",
    role: "Evidence checklist, missing-document and review-status signals",
    status: "Synthetic mock",
  },
  {
    name: "Mock support desk",
    role: "Support notes, unresolved questions and customer-friction themes",
    status: "Synthetic mock",
  },
] as const;

export function ConnectedSystemsPage() {
  const { applications, hydrated, dataSource } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading connected systems..." />;
  }

  const sourceSignals = applications.flatMap((application) => application.sourceSignals);
  const auditEvents = applications.flatMap((application) => application.auditEvents);
  const reviewPolicyRules = applications.reduce(
    (sum, application) =>
      sum + application.policyEvaluations.filter((rule) => rule.result === "review").length,
    0,
  );

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Connected systems"
        title="Integration-shaped demo environment"
        description="This page shows how Direct Lending Copilot complements LOS, CRM, document and support systems. All connectors shown here are synthetic mocks unless live configuration is added later."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {systems.map((system) => (
            <article key={system.name} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap gap-2">
                <StatusPill label={system.status} tone="blue" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-slate-950">{system.name}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-700">{system.role}</p>
            </article>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Lineage"
        title="Synthetic ingestion and audit summary"
        description="Visible proof points for source data, deterministic evaluation and human-reviewed action history."
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricTile label="Current data source" value={dataSource.source} />
          <MetricTile label="Source signals" value={`${sourceSignals.length}`} />
          <MetricTile label="Audit records" value={`${auditEvents.length}`} />
          <MetricTile label="Policy review flags" value={`${reviewPolicyRules}`} />
        </div>

        <div className={`mt-6 ${ui.tableShell}`}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className={ui.tableHead}>
                <tr>
                  {["Flow step", "What is demonstrated", "Current implementation"].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[
                  ["External source data", "Mock LOS/CRM/document/support signals on every synthetic file", "Local synthetic dataset"],
                  ["Data ingestion and lineage", "Source system, source record, captured timestamp and ingested timestamp", "Generated lineage metadata"],
                  ["Deterministic rule evaluation", policyPack.label, `Policy pack version ${policyPack.version}`],
                  ["Readiness and friction calculation", "Existing scoring logic surfaced with trace rules", "Local deterministic calculation"],
                  ["Queue prioritisation", "Queue and priority shown on each decision trace", "Local deterministic routing"],
                  ["Grounded Copilot explanation", "Copilot context includes lifecycle, status, policy and trace evidence", "Guided mode or OpenAI when configured"],
                  ["Human-reviewed action", "Recommendations are draft only and require human review", "Local action status controls"],
                  ["Audit record", "System audit event retained per application", `Snapshot as at ${today}`],
                ].map(([step, demonstrated, implementation]) => (
                  <tr key={step} className={ui.tableRow}>
                    <td className="px-4 py-4 font-semibold text-slate-950">{step}</td>
                    <td className="px-4 py-4 text-slate-700">{demonstrated}</td>
                    <td className="px-4 py-4 text-slate-700">{implementation}</td>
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

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}
