"use client";

import Link from "next/link";

import { CopyButton } from "@/components/copy-button";
import { DownloadButton } from "@/components/download-button";
import { EmptyState } from "@/components/empty-state";
import { FileChatPanel } from "@/components/file-chat-panel";
import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import type { CopilotConfig } from "@/lib/ai/types";
import { useApplicationStore } from "@/lib/application-store";
import { getInsightSnapshot } from "@/lib/analytics";
import { getDecisionTraceSummary } from "@/lib/decision-trace";
import { policyPack } from "@/lib/policy-pack";
import { getPrimaryRuleChange } from "@/lib/rules/rule-simulation-ui";
import { ui } from "@/lib/ui";
import { formatCurrency, formatDate, formatPercent } from "@/lib/utils";

const sectionLinks = [
  ["overview", "Overview"],
  ["source", "Source"],
  ["timeline", "Journey Timeline"],
  ["readiness", "File Readiness"],
  ["documents", "Documents & Evidence"],
  ["support", "Support Intelligence"],
  ["actions", "Next-Best Actions"],
  ["trace", "Why Prioritised"],
  ["integration", "Integration Evidence"],
  ["policy", "Public Policy Fit"],
  ["follow-up", "Follow-up Draft"],
  ["themes", "CX Themes"],
  ["chat", "File Chat"],
] as const;

function policyResultLabel(result: string) {
  if (result === "meets") {
    return "Meets";
  }

  if (result === "does-not-meet") {
    return "Does not meet";
  }

  if (result === "not-evaluated") {
    return "Not evaluated";
  }

  return "Review";
}

export function ApplicationDetailPage({
  applicationId,
  copilotConfig,
}: {
  applicationId: string;
  copilotConfig: CopilotConfig;
}) {
  const {
    displayedApplications,
    hydrated,
    updateActionStatus,
    getDisplayedApplication,
  } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading application workspace..." />;
  }

  const application = getDisplayedApplication(applicationId);

  if (!application) {
    return (
      <EmptyState
        title="Application not found"
        description="This application may not exist in the current Supabase workspace. Try returning to the workbench or re-importing data."
        ctaHref="/applications"
        ctaLabel="Back to Applications Workbench"
      />
    );
  }

  const simulation = application.simulation?.isAffected ? application.simulation.result : null;
  const primarySimulationRule = simulation ? getPrimaryRuleChange(simulation) : null;
  const insights = getInsightSnapshot(displayedApplications);
  const relatedRecommendations = insights.recommendations.filter((recommendation) =>
    recommendation.affectedApplications.includes(application.customerProfile.customerName),
  );
  const readinessSummary = [
    `${application.customerProfile.customerName}: ${application.readiness.label}`,
    `Critical blockers: ${application.readiness.criticalBlockers.join(", ") || "None"}`,
    `What must happen next: ${application.readiness.mustHappenNext.join("; ")}`,
  ].join("\n");
  const traceSummary = getDecisionTraceSummary(application);
  const policyCounts = {
    meets: application.policyEvaluations.filter((item) => item.result === "meets").length,
    review: application.policyEvaluations.filter((item) => item.result === "review").length,
    notEvaluated: application.policyEvaluations.filter((item) => item.result === "not-evaluated").length,
  };

  return (
    <div className="space-y-8">
      <section className="rounded-[2.5rem] border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-4xl">
            <div className="flex flex-wrap gap-2">
              <StatusPill label={application.stage} tone="blue" />
              <StatusPill label={application.lifecycleStage} tone="white" />
              <StatusPill label={application.operationalStatus} tone={application.operationalStatus === "SLA breached" || application.operationalStatus === "Dormant" ? "red" : "teal"} />
              <StatusPill label={application.readiness.label} tone={application.readiness.label === "Settlement prep ready" ? "green" : application.readiness.label === "Lending review ready" ? "teal" : application.readiness.label === "Customer action required" ? "amber" : "red"} />
              <StatusPill label={application.friction.label} tone={application.friction.label === "At risk of abandonment" ? "red" : application.friction.label === "High friction" ? "amber" : "green"} />
            </div>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-950">
              {application.customerProfile.customerName}
            </h1>
            <p className="mt-3 max-w-3xl text-lg leading-8 text-slate-700">
              {application.primaryBlocker}
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <OverviewStat label="Lifecycle stage" value={application.lifecycleStage} />
              <OverviewStat label="Operational status" value={application.operationalStatus} />
              <OverviewStat label="Readiness" value={`${application.readiness.percentage}%`} />
              <OverviewStat label="Friction" value={`${application.friction.score}`} />
            </div>
          </div>
          <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5 xl:max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-teal-800">
              File sections
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {sectionLinks.map(([href, label]) => (
                <a key={href} href={`#${href}`} className={ui.navInactive}>
                  {label}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {simulation ? (
        <SectionCard
          eyebrow="Simulation overlay"
          title="Active-rule baseline vs simulated draft outcome"
          description="Preview only — this does not constitute a credit decision and has not changed the application record."
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <OverviewStat
              label="Readiness"
              value={`${simulation.currentReadiness}% active → ${simulation.simulatedReadiness}% simulated`}
            />
            <OverviewStat
              label="Friction"
              value={`${simulation.currentFriction} active → ${simulation.simulatedFriction} simulated`}
            />
            <OverviewStat
              label="Queue"
              value={`${simulation.currentQueue} → ${simulation.simulatedQueue}`}
            />
            <OverviewStat
              label="Recommendation"
              value={simulation.simulatedRecommendedAction}
            />
          </div>
          <div className="mt-4 rounded-[1.5rem] border border-slate-200 bg-white p-5">
            <p className="text-sm font-semibold text-slate-950">Active recommendation</p>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              {simulation.currentRecommendedAction}
            </p>
          </div>
        </SectionCard>
      ) : null}

      {simulation && primarySimulationRule ? (
        <SectionCard
          eyebrow="Simulation explanation"
          title="Why this application changed"
          description="Only changed simulated contributions are shown. Baseline decision traces remain unchanged below."
        >
          <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
              <p className="text-sm font-semibold text-slate-950">
                {primarySimulationRule.ruleName}
              </p>
              <dl className="mt-4 grid gap-3 text-sm text-slate-700 md:grid-cols-2">
                <ComparisonStat
                  label="Active value"
                  value={formatContribution(primarySimulationRule.baselinePoints)}
                />
                <ComparisonStat
                  label="Draft value"
                  value={formatContribution(primarySimulationRule.simulatedPoints)}
                />
                <ComparisonStat
                  label="Score contribution"
                  value={formatContribution(primarySimulationRule.scoreDelta)}
                />
                <ComparisonStat
                  label="Queue impact"
                  value={`${simulation.currentQueue} → ${simulation.simulatedQueue}`}
                />
              </dl>
              <p className="mt-4 text-sm leading-6 text-slate-700">
                {primarySimulationRule.rationale}
              </p>
            </div>
            <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
              <p className="text-sm font-semibold text-slate-950">Threshold crossed</p>
              <div className="mt-4 grid gap-3 text-sm text-slate-700">
                <p>
                  <span className="font-semibold text-slate-900">Readiness:</span>{" "}
                  {simulation.currentReadinessLabel} → {simulation.simulatedReadinessLabel}
                </p>
                <p>
                  <span className="font-semibold text-slate-900">Friction:</span>{" "}
                  {simulation.currentFrictionLabel} → {simulation.simulatedFrictionLabel}
                </p>
                <p>
                  <span className="font-semibold text-slate-900">Priority:</span>{" "}
                  {simulation.currentPriorityBand} → {simulation.simulatedPriorityBand}
                </p>
                <p>
                  <span className="font-semibold text-slate-900">Recommended action:</span>{" "}
                  {simulation.simulatedRecommendedAction}
                </p>
              </div>
            </div>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard eyebrow="Overview" title="Application overview" description="Current stage, blocker, missing evidence, support concern, and owner context.">
        <div id="overview" className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <OverviewStat label="Loan purpose" value={application.loanRequest.loanPurpose} />
          <OverviewStat label="Requested amount" value={formatCurrency(application.loanRequest.requestedAmount)} />
          <OverviewStat label="Property value" value={formatCurrency(application.loanRequest.estimatedPropertyValue)} />
          <OverviewStat label="Estimated LVR" value={formatPercent(application.loanRequest.estimatedLvr)} />
          <OverviewStat label="Days in stage" value={`${application.daysInCurrentStage}`} />
          <OverviewStat label="Current blocker" value={application.currentBlocker} />
          <OverviewStat label="Owner/team" value={application.ownerTeam} />
          <OverviewStat label="Recommended intervention" value={application.nextBestActions[0]?.title ?? "Manual review"} />
          <OverviewStat label="Support concern" value={application.customerConcern} />
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Source"
        title="Source record"
        description="Concise ingestion context for this application. Raw payloads and advanced lineage stay outside the primary summary."
      >
        <div id="source" className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <OverviewStat label="Source system" value={application.sourceTag ?? "Supabase foundation"} />
          <OverviewStat label="Source application ID" value={application.id} />
          <OverviewStat label="Ingestion run" value={application.integratedMetadata?.sourceEvents[0]?.id ?? "Foundation import"} />
          <OverviewStat label="Last synchronized" value={application.integratedMetadata?.lastSyncedAt ? formatDate(application.integratedMetadata.lastSyncedAt) : formatDate(application.lastCustomerActivityDate)} />
          <OverviewStat label="Created or updated" value={application.sourceTag === "Synthetic LOS" ? "Generated or updated through Data Hub" : "Loaded from normalized source"} />
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/data" className={ui.buttonSecondary}>Back to Data Hub</Link>
          <a href="#trace" className={ui.buttonSecondary}>View lineage</a>
        </div>
      </SectionCard>

      <SectionCard eyebrow="Journey timeline" title="Current file timeline" description="Stage history, customer actions, support interactions, document events, and the current stuck point.">
        <div id="timeline" className="space-y-4">
          {application.journey.map((event) => (
            <article key={event.id} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <StatusPill label={event.type} tone="white" />
                <StatusPill label={event.stage} tone="teal" />
                <span className="text-sm text-slate-700">{formatDate(event.date)}</span>
              </div>
              <h3 className="mt-3 text-lg font-semibold text-slate-950">{event.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-700">{event.detail}</p>
            </article>
          ))}
        </div>
      </SectionCard>

      <SectionCard eyebrow="File readiness" title="Readiness and review blockers" description="Required documents, reviewed evidence, missing blockers, and what is needed to become lending-review ready.">
        <div id="readiness" className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
          <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-6">
            <p className="text-sm font-medium text-slate-700">Readiness score</p>
            <p className="mt-3 text-5xl font-semibold tracking-tight text-slate-950">{application.readiness.percentage}%</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusPill label={application.readiness.label} tone={application.readiness.label === "Settlement prep ready" ? "green" : application.readiness.label === "Lending review ready" ? "teal" : application.readiness.label === "Customer action required" ? "amber" : "red"} />
              <StatusPill label="Human review required" tone="amber" />
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <CopyButton value={readinessSummary} label="Copy readiness summary" />
              <DownloadButton value={readinessSummary} filename={`${application.id}-readiness-summary.txt`} label="Download summary" />
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <SummaryList title="Critical blockers" items={application.readiness.criticalBlockers} empty="No critical blockers currently open." />
            <SummaryList title="Secondary blockers" items={application.readiness.secondaryBlockers} empty="No secondary blockers currently open." />
            <SummaryList title="What must happen next" items={application.readiness.mustHappenNext} empty="No next steps currently required." />
            <SummaryList title="Evidence supporting the score" items={application.readiness.evidence} empty="No supporting evidence captured." />
          </div>
        </div>
      </SectionCard>

      <SectionCard eyebrow="Documents & evidence" title="Document readiness" description="Checklist status, blocker flags, customer guidance, dates, and rejection reasons where relevant.">
        <div id="documents" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <OverviewStat label="Critical blockers" value={`${application.documents.filter((item) => item.blocker && (item.status === "Missing" || item.status === "Rejected" || item.status === "Requested")).length}`} />
            <OverviewStat label="Secondary blockers" value={`${application.documents.filter((item) => !item.blocker && item.status === "Received").length}`} />
            <OverviewStat label="Customer explanation" value={application.customerConcern} />
          </div>
          <div className={ui.tableShell}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    {["Document", "Status", "Required", "Blocker", "Customer guidance", "Last requested", "Received", "Reviewed", "Rejection reason"].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {application.documents.map((document) => (
                    <tr key={document.id} className={ui.tableRow}>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-slate-950">{document.name}</p>
                        <p className="mt-1 text-slate-700">{document.type}</p>
                      </td>
                      <td className="px-4 py-4">{document.status}</td>
                      <td className="px-4 py-4">{document.required ? "Required" : "Optional"}</td>
                      <td className="px-4 py-4">{document.blocker ? "Yes" : "No"}</td>
                      <td className="px-4 py-4 text-slate-700">{document.customerGuidanceNote}</td>
                      <td className="px-4 py-4">{document.lastRequestedDate ? formatDate(document.lastRequestedDate) : "—"}</td>
                      <td className="px-4 py-4">{document.receivedDate ? formatDate(document.receivedDate) : "—"}</td>
                      <td className="px-4 py-4">{document.reviewedDate ? formatDate(document.reviewedDate) : "—"}</td>
                      <td className="px-4 py-4 text-slate-700">{document.rejectionReason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-8 xl:grid-cols-[1fr_1fr]">
        <SectionCard eyebrow="Support" title="Support notes and intelligence" description="Deterministic extraction of concern, confusion, promised action, unresolved question, theme, and next action.">
          <div id="support" className="space-y-4">
            {application.supportIntelligence.map((item) => (
              <article key={item.id} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
                <div className="flex flex-wrap gap-2">
                  <StatusPill label={item.supportTheme} tone="blue" />
                  <StatusPill label={`${item.frictionLevel} friction`} tone={item.frictionLevel === "High" ? "amber" : "white"} />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-950">{item.extractedConcern}</h3>
                <div className="mt-4 grid gap-2 text-sm leading-6 text-slate-700">
                  <p><span className="font-semibold text-slate-900">Confusion point:</span> {item.confusionPoint}</p>
                  <p><span className="font-semibold text-slate-900">Promised action:</span> {item.promisedAction}</p>
                  <p><span className="font-semibold text-slate-900">Unresolved question:</span> {item.unresolvedQuestion}</p>
                  <p><span className="font-semibold text-slate-900">Next action:</span> {item.nextAction}</p>
                  <p><span className="font-semibold text-slate-900">Metric impacted:</span> {item.metricImpacted}</p>
                </div>
              </article>
            ))}
          </div>
        </SectionCard>

        <SectionCard eyebrow="Next-best actions" title="Intervention plan" description="Mark suggestions as accepted, completed, or dismissed in local state.">
          <div id="actions" className="space-y-4">
            {application.nextBestActions.map((action) => (
              <article key={action.id} className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap gap-2">
                  <StatusPill label={action.priority} tone={action.priority === "Critical" ? "red" : action.priority === "High" ? "amber" : "white"} />
                  <StatusPill label={action.status} tone={action.status === "Completed" ? "green" : action.status === "Dismissed" ? "white" : "teal"} />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-950">{action.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{action.reason}</p>
                <div className="mt-4 grid gap-2 text-sm leading-6 text-slate-700">
                  <p><span className="font-semibold text-slate-900">Recommended owner:</span> {action.suggestedOwner}</p>
                  <p><span className="font-semibold text-slate-900">Customer impact:</span> {action.customerImpact}</p>
                  <p><span className="font-semibold text-slate-900">Metric impacted:</span> {action.metricImpacted}</p>
                  {action.dueDate ? <p><span className="font-semibold text-slate-900">Due date:</span> {formatDate(action.dueDate)}</p> : null}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {(["Accepted", "Completed", "Dismissed"] as const).map((status) => (
                    <button key={status} type="button" onClick={() => updateActionStatus(application.id, action.id, status)} className={ui.buttonSecondary}>
                      Mark {status.toLowerCase()}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard eyebrow="Decision trace" title="Why this file is prioritised" description="Source signals, deterministic rules, calculated outputs, recommended action, and human accountability.">
        <div id="trace" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <OverviewStat label="Operating queue" value={application.decisionTrace.calculatedResult.operatingQueue} />
            <OverviewStat label="Priority" value={application.decisionTrace.calculatedResult.priority} />
            <OverviewStat label="Readiness result" value={application.decisionTrace.calculatedResult.readiness} />
            <OverviewStat label="Friction result" value={application.decisionTrace.calculatedResult.friction} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
            <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <StatusPill label="Draft recommendation" tone="amber" />
                <StatusPill label="Human review required" tone="amber" />
                <StatusPill label="No credit decision" tone="white" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-950">
                {application.decisionTrace.recommendedAction.action}
              </h3>
              <div className="mt-4 grid gap-2 text-sm leading-6 text-slate-700">
                <p><span className="font-semibold text-slate-900">Suggested owner:</span> {application.decisionTrace.recommendedAction.suggestedOwner}</p>
                {application.decisionTrace.recommendedAction.dueDate ? <p><span className="font-semibold text-slate-900">Due date:</span> {formatDate(application.decisionTrace.recommendedAction.dueDate)}</p> : null}
                <p><span className="font-semibold text-slate-900">Metric impacted:</span> {application.decisionTrace.recommendedAction.metricImpacted}</p>
                <p><span className="font-semibold text-slate-900">Accountability:</span> {application.decisionTrace.humanAccountability.note}</p>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <CopyButton value={traceSummary} label="Copy decision trace" />
                <DownloadButton value={traceSummary} filename={`${application.id}-decision-trace.txt`} label="Download trace" />
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5">
              <p className="text-sm font-semibold text-slate-950">Source lineage</p>
              <div className="mt-4 space-y-3">
                {application.decisionTrace.sourceSignals.map((signal) => (
                  <div key={signal.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                    <p className="font-semibold text-slate-950">{signal.sourceSystem}</p>
                    <p>{signal.sourceRecordId}{signal.sourceEventId ? ` / ${signal.sourceEventId}` : ""}</p>
                    <p><span className="font-semibold text-slate-900">{signal.field}:</span> {signal.value}</p>
                    <p>Captured {formatDate(signal.capturedAt)} · Ingested {formatDate(signal.ingestedAt)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={ui.tableShell}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    {["Rule", "Condition", "Result", "Contribution", "Rationale"].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {application.decisionTrace.rulesTriggered.map((rule) => (
                    <tr key={rule.ruleId} className={ui.tableRow}>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-slate-950">{rule.ruleId}</p>
                        <p className="mt-1 text-slate-700">{rule.ruleName}</p>
                      </td>
                      <td className="px-4 py-4 text-slate-700">{rule.condition}</td>
                      <td className="px-4 py-4"><StatusPill label={rule.result} tone={rule.result === "met" ? "green" : rule.result === "review" ? "amber" : "white"} /></td>
                      <td className="px-4 py-4 text-slate-700">{rule.contribution}</td>
                      <td className="px-4 py-4 text-slate-700">{rule.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </SectionCard>

      {application.integratedMetadata ? (
        <SectionCard
          eyebrow="Integration evidence"
          title="Persisted source events, rules, traces and audits"
          description="Actual records returned by the integration repository for this file."
        >
          <div id="integration" className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <OverviewStat label="Source events" value={`${application.integratedMetadata.sourceEvents.length}`} />
              <OverviewStat label="Policy evaluations" value={`${application.integratedMetadata.policyEvaluations.length}`} />
              <OverviewStat label="Decision traces" value={`${application.integratedMetadata.decisionTraces.length}`} />
              <OverviewStat label="Audit records" value={`${application.integratedMetadata.auditEvents.length}`} />
            </div>

            <IntegrationTable
              title="Source events"
              headings={["Type", "Source", "Status", "Event time"]}
              rows={application.integratedMetadata.sourceEvents.map((event) => [
                event.eventType,
                `${event.sourceSystem} / ${event.sourceRecordId}`,
                event.processingStatus,
                formatDate(event.eventTimestamp),
              ])}
            />
            <IntegrationTable
              title="Policy evaluations"
              headings={["Rule", "Result", "Contribution", "Rationale"]}
              rows={application.integratedMetadata.policyEvaluations.map((rule) => [
                `${rule.ruleId} · ${rule.ruleName}`,
                rule.result,
                [rule.contributionType, rule.contributionValue].filter(Boolean).join(": ") || "Recorded",
                rule.rationale ?? "No rationale recorded.",
              ])}
            />
            <IntegrationTable
              title="Decision traces"
              headings={["Trace", "Previous", "New", "Recommendation"]}
              rows={application.integratedMetadata.decisionTraces.map((trace) => [
                trace.id,
                `${String(trace.previousState.readinessScore)}% / ${String(trace.previousState.operatingQueue)}`,
                `${String(trace.newState.readinessScore)}% / ${String(trace.newState.operatingQueue)}`,
                trace.recommendedAction ?? "No action recorded.",
              ])}
            />
            <IntegrationTable
              title="Audit history"
              headings={["Audit event", "Description", "Created"]}
              rows={application.integratedMetadata.auditEvents.map((event) => [
                event.eventType,
                event.description,
                formatDate(event.createdAt),
              ])}
            />
          </div>
        </SectionCard>
      ) : null}

      <SectionCard eyebrow="Policy guardrails" title={policyPack.label} description={policyPack.disclaimer}>
        <div id="policy" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <OverviewStat label="Meets" value={`${policyCounts.meets}`} />
            <OverviewStat label="Review required" value={`${policyCounts.review}`} />
            <OverviewStat label="Not evaluated" value={`${policyCounts.notEvaluated}`} />
          </div>
          <div className={ui.tableShell}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className={ui.tableHead}>
                  <tr>
                    {["Rule", "Result", "Inputs & evidence", "Source", "Control boundary"].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {application.policyEvaluations.map((rule) => (
                    <tr key={rule.ruleId} className={ui.tableRow}>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-slate-950">{rule.name}</p>
                        <p className="mt-1 text-slate-700">{rule.ruleId} · {rule.category}</p>
                        <p className="mt-1 text-slate-700">Severity: {rule.severity}</p>
                      </td>
                      <td className="px-4 py-4">
                        <StatusPill
                          label={policyResultLabel(rule.result)}
                          tone={rule.result === "meets" ? "green" : rule.result === "review" ? "amber" : rule.result === "does-not-meet" ? "red" : "white"}
                        />
                      </td>
                      <td className="px-4 py-4 text-slate-700">
                        <p><span className="font-semibold text-slate-900">Required:</span> {rule.requiredInputs.join(", ")}</p>
                        <p className="mt-2"><span className="font-semibold text-slate-900">Used:</span> {rule.evidenceUsed.join("; ")}</p>
                      </td>
                      <td className="px-4 py-4">
                        <a href={rule.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-teal-800 underline-offset-4 hover:text-teal-900 hover:underline">
                          {rule.sourceName}
                        </a>
                        <p className="mt-1 text-slate-700">{rule.sourceType}</p>
                        <p className="mt-1 text-slate-700">Source reviewed: {formatDate(rule.sourceLastReviewedDate)}</p>
                      </td>
                      <td className="px-4 py-4 text-slate-700">
                        <p>{rule.rationale}</p>
                        <p className="mt-2 font-semibold text-slate-900">
                          Human review: {rule.humanReviewRequired ? "Required" : "Not required"}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard eyebrow="Follow-up draft" title="Customer-facing draft" description="Specific draft generated from stage, blockers, support concern, and next-best action.">
        <div id="follow-up" className="grid gap-6 xl:grid-cols-[0.75fr_1.25fr]">
          <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm font-medium text-slate-700">Draft type</p>
            <p className="mt-2 text-2xl font-semibold text-slate-950">{application.followUpDraft.type}</p>
            <p className="mt-3 text-sm leading-6 text-slate-700">Subject: {application.followUpDraft.subjectLine}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <CopyButton value={application.followUpDraft.body} label="Copy draft" />
              <DownloadButton value={application.followUpDraft.body} filename={`${application.id}-follow-up.txt`} label="Download draft" />
            </div>
          </div>
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-6">
            <StatusPill label="Draft" tone="blue" />
            <p className="mt-4 text-base leading-8 text-slate-800">{application.followUpDraft.body}</p>
          </div>
        </div>
      </SectionCard>

      <SectionCard eyebrow="CX themes" title="Application-level CX context" description="Themes and related recommendations that explain the broader customer and product implications.">
        <div id="themes" className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap gap-2">
              {application.cxThemes.map((theme, index) => (
                <StatusPill key={`${index}-${theme}`} label={theme} tone="blue" />
              ))}
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-700">{application.customerConcern}</p>
          </div>
          <div className="space-y-4">
            {relatedRecommendations.length ? relatedRecommendations.map((recommendation) => (
              <article key={recommendation.issue} className="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap gap-2">
                  <StatusPill label={recommendation.affectedStage} tone="blue" />
                  <StatusPill label={recommendation.metricImpacted} tone="teal" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-950">{recommendation.issue}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{recommendation.evidenceSignal}</p>
                <p className="mt-3 text-sm leading-6 text-slate-800"><span className="font-semibold text-slate-900">Recommended change:</span> {recommendation.recommendedChange}</p>
              </article>
            )) : (
              <EmptyState title="No recommendation linked yet" description="This application does not currently map to a specific CX recommendation in the computed portfolio view." />
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard eyebrow="File chat" title="Ask about this file" description="Grounded in the application record and the broader portfolio metrics.">
        <div id="chat">
          <FileChatPanel
            application={application}
            portfolio={displayedApplications}
            copilotConfig={copilotConfig}
          />
        </div>
      </SectionCard>

      <div className="flex justify-end">
        <Link href="/applications" className={ui.buttonPrimary}>
          Back to Applications Workbench
        </Link>
      </div>
    </div>
  );
}

function OverviewStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 text-base font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function ComparisonStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white px-4 py-3">
      <dt className="font-semibold text-slate-900">{label}</dt>
      <dd className="mt-1 text-slate-700">{value}</dd>
    </div>
  );
}

function formatContribution(value: number) {
  return `${value > 0 ? "+" : ""}${value}`;
}

function IntegrationTable({
  title,
  headings,
  rows,
}: {
  title: string;
  headings: string[];
  rows: string[][];
}) {
  return (
    <div className={ui.tableShell}>
      <div className="border-b border-slate-200 px-4 py-3">
        <p className="text-sm font-semibold text-slate-950">{title}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className={ui.tableHead}>
            <tr>
              {headings.map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.length > 0 ? (
              rows.map((row, rowIndex) => (
                <tr key={`${title}-${rowIndex}-${row[0]}`} className={ui.tableRow}>
                  {row.map((cell, cellIndex) => (
                    <td key={`${title}-${rowIndex}-${cellIndex}`} className="px-4 py-4 text-slate-700">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr className={ui.tableRow}>
                <td className="px-4 py-4 text-slate-700" colSpan={headings.length}>
                  No persisted records yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SummaryList({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-950">{title}</p>
      <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-700">
        {(items.length ? items : [empty]).map((item, index) => (
          <li key={`${index}-${item}`} className="rounded-2xl bg-slate-50 px-4 py-3">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
