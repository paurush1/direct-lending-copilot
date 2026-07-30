"use client";

import { useMemo, useState } from "react";

import { LoadingPanel } from "@/components/loading-panel";
import { RuleSimulationPage } from "@/components/rule-simulation-page";
import { SectionCard } from "@/components/section-card";
import { StatusPill } from "@/components/status-pill";
import { useApplicationStore } from "@/lib/application-store";
import {
  activateApprovedRuleSet,
  approveRuleRelease,
  createDraftGovernedRuleSet,
  evaluateGovernedApplication,
  governedRuleSet,
  requestRuleRelease,
  validateGovernedRuleSet,
  type CanonicalApplicationFacts,
  type GovernedRuleEvaluation,
} from "@/lib/rules/governed-rules-workflow";
import { ui } from "@/lib/ui";
import { cn } from "@/lib/utils";

type RulesTab = "library" | "test" | "portfolio" | "release";

const tabs: Array<{ id: RulesTab; label: string; description: string }> = [
  { id: "library", label: "Rule library", description: "Governed public, readiness, friction and workflow rules." },
  { id: "test", label: "Test application", description: "Run active rules against a Supabase-backed application with temporary overrides." },
  { id: "portfolio", label: "Portfolio simulation", description: "Preview draft rule-set impact without mutating application data." },
  { id: "release", label: "Release management", description: "Maker-checker release controls, effective dating and rollback." },
];

const overrideOptions: Array<{
  key: keyof CanonicalApplicationFacts;
  label: string;
  value: string | number | boolean | undefined;
}> = [
  { key: "openBlockingDocumentCount", label: "No open blocker documents", value: 0 },
  { key: "valuationStatus", label: "Valuation reviewed", value: "Reviewed" },
  { key: "unresolvedFollowUpCount", label: "No unresolved follow-ups", value: 0 },
  { key: "customerContactCount", label: "One customer contact", value: 1 },
  { key: "supportedPropertyTitle", label: "Supported property/title confirmed", value: true },
];

export function RulesScoringPage() {
  const { applications, hydrated } = useApplicationStore();
  const [activeTab, setActiveTab] = useState<RulesTab>("library");

  if (!hydrated) {
    return <LoadingPanel label="Loading rules workspace..." />;
  }

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Governed rules"
        title="Rules, Scoring and Operational Workflow"
        description="A deterministic, versioned rule layer for public-product fit, operational readiness, customer friction and human-reviewed workflow actions."
      >
        <div className="grid gap-3 lg:grid-cols-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "rounded-[1.35rem] border p-4 text-left transition",
                activeTab === tab.id
                  ? "border-slate-950 bg-slate-950 text-white shadow-sm"
                  : "border-slate-300 bg-white text-slate-950 hover:border-teal-700 hover:bg-teal-50",
              )}
            >
              <span className="block text-sm font-bold">{tab.label}</span>
              <span className={cn("mt-1 block text-xs leading-5", activeTab === tab.id ? "text-slate-200" : "text-slate-700")}>
                {tab.description}
              </span>
            </button>
          ))}
        </div>
      </SectionCard>

      {activeTab === "library" ? <RuleLibraryTab /> : null}
      {activeTab === "test" ? <TestApplicationTab applications={applications} /> : null}
      {activeTab === "portfolio" ? <RuleSimulationPage /> : null}
      {activeTab === "release" ? <ReleaseManagementTab /> : null}
    </div>
  );
}

function RuleLibraryTab() {
  const validation = validateGovernedRuleSet(governedRuleSet);

  return (
    <SectionCard
      eyebrow="Rule library"
      title={governedRuleSet.name}
      description={governedRuleSet.disclaimer}
    >
      <div className="grid gap-4 lg:grid-cols-4">
        <Metric label="Version" value={governedRuleSet.version} />
        <Metric label="Status" value={governedRuleSet.status} />
        <Metric label="Readiness total" value={`${validation.readinessTotal}/100`} />
        <Metric label="Friction total" value={`${validation.frictionTotal}/100`} />
      </div>

      <div className="mt-5 rounded-[1.5rem] border border-slate-300 bg-teal-50 p-4 text-sm leading-6 text-teal-950">
        <p className="font-semibold">{governedRuleSet.sourcePackLabel}</p>
        <p>{governedRuleSet.disclaimer}</p>
      </div>

      <div className="mt-5 overflow-hidden rounded-[1.5rem] border border-slate-300">
        <table className="min-w-full text-left text-sm">
          <thead className={ui.tableHead}>
            <tr>
              {["Rule", "Category", "Source", "Inputs", "Condition", "Human review"].map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {governedRuleSet.rules.map((rule) => (
              <tr key={rule.ruleId} className={ui.tableRow}>
                <td className="px-4 py-4">
                  <p className="font-semibold text-slate-950">{rule.ruleName}</p>
                  <p className="mt-1 text-xs text-slate-700">{rule.ruleId}</p>
                </td>
                <td className="px-4 py-4 text-slate-700">{rule.category.replaceAll("_", " ")}</td>
                <td className="px-4 py-4">
                  <p className="font-semibold text-slate-950">{rule.sourceName}</p>
                  <p className="mt-1 text-xs text-slate-700">Reviewed {rule.sourceLastReviewedDate}</p>
                </td>
                <td className="px-4 py-4 text-slate-700">{rule.requiredInputs.join(", ")}</td>
                <td className="px-4 py-4 text-slate-700">
                  {rule.condition.fact} {rule.condition.operator} {String(rule.condition.value ?? "")}
                </td>
                <td className="px-4 py-4">
                  <StatusPill label={rule.humanReviewRequired ? "Required" : "Not required"} tone={rule.humanReviewRequired ? "amber" : "green"} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}

function TestApplicationTab({ applications }: { applications: ReturnType<typeof useApplicationStore>["applications"] }) {
  const [applicationId, setApplicationId] = useState(applications[0]?.id ?? "");
  const [enabledOverrides, setEnabledOverrides] = useState<Array<keyof CanonicalApplicationFacts>>([]);
  const selectedApplication = applications.find((application) => application.id === applicationId) ?? applications[0];
  const overrides = Object.fromEntries(
    overrideOptions
      .filter((option) => enabledOverrides.includes(option.key))
      .map((option) => [option.key, option.value]),
  ) as Partial<CanonicalApplicationFacts>;
  const activeEvaluation = selectedApplication ? evaluateGovernedApplication(selectedApplication) : null;
  const draftEvaluation = selectedApplication
    ? evaluateGovernedApplication(selectedApplication, { factOverrides: overrides })
    : null;
  const changed =
    activeEvaluation && draftEvaluation
      ? activeEvaluation.score.readinessScore !== draftEvaluation.score.readinessScore ||
        activeEvaluation.score.frictionScore !== draftEvaluation.score.frictionScore ||
        activeEvaluation.score.operatingQueue !== draftEvaluation.score.operatingQueue ||
        enabledOverrides.length > 0
      : false;

  if (!selectedApplication || !activeEvaluation || !draftEvaluation) {
    return (
      <SectionCard eyebrow="Test application" title="No applications available">
        <p className="text-sm text-slate-700">Import or seed applications before testing governed rules.</p>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      eyebrow="Test application"
      title="Application rule test"
      description="Temporary overrides are evaluated in memory only. They do not persist to Supabase or the browser store."
    >
      <div className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-4">
          <label className="block text-sm font-semibold text-slate-950">
            Application
            <select
              value={selectedApplication.id}
              onChange={(event) => setApplicationId(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-teal-700 focus:ring-4 focus:ring-teal-100"
            >
              {applications.map((application) => (
                <option key={application.id} value={application.id}>
                  {application.customerProfile.customerName} - {application.id}
                </option>
              ))}
            </select>
          </label>

          <div className="rounded-[1.5rem] border border-slate-300 bg-white p-4">
            <p className="font-semibold text-slate-950">Temporary overrides</p>
            <div className="mt-3 space-y-2">
              {overrideOptions.map((option) => (
                <label key={option.key} className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-950">
                  <input
                    type="checkbox"
                    checked={enabledOverrides.includes(option.key)}
                    onChange={(event) =>
                      setEnabledOverrides((current) =>
                        event.target.checked
                          ? [...current, option.key]
                          : current.filter((key) => key !== option.key),
                      )
                    }
                    className="h-5 w-5 accent-teal-700"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-slate-300 bg-slate-50 p-4">
            <p className="font-semibold text-slate-950">Canonical facts</p>
            <div className="mt-3 grid gap-2">
              {activeEvaluation.sourceFacts.map((fact) => (
                <div key={fact.label} className="flex justify-between gap-3 text-sm">
                  <span className="text-slate-700">{fact.label}</span>
                  <span className="font-semibold text-slate-950">{fact.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            <Metric label="Active readiness" value={`${activeEvaluation.score.readinessScore}%`} />
            <Metric label="Draft readiness" value={`${draftEvaluation.score.readinessScore}%`} />
            <Metric label="Draft changed" value={changed ? "Yes" : "No"} />
            <Metric label="Active friction" value={String(activeEvaluation.score.frictionScore)} />
            <Metric label="Draft friction" value={String(draftEvaluation.score.frictionScore)} />
            <Metric label="Queue" value={draftEvaluation.score.operatingQueue} />
          </div>

          <EvaluationTable title="Public-rule evaluations" evaluations={draftEvaluation.publicRuleEvaluations} />
          <EvaluationTable title="Operational readiness and workflow rules" evaluations={draftEvaluation.operationalRuleEvaluations} />
          <EvaluationTable title="Customer-friction rules" evaluations={draftEvaluation.customerFrictionRuleEvaluations} />

          <div className="rounded-[1.5rem] border border-slate-300 bg-white p-4">
            <p className="font-semibold text-slate-950">Compact rule trace</p>
            <div className="mt-3 space-y-3">
              {draftEvaluation.ruleTrace.slice(0, 8).map((trace, index) => (
                <div key={`${trace.input}-${index}`} className="rounded-2xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  <span className="font-semibold text-slate-950">{trace.input}</span>
                  {" -> "}
                  {trace.conditionEvaluated}
                  {" -> "}
                  {trace.result}
                  {" -> "}
                  {trace.stateContribution}
                  {" -> "}
                  {trace.resultingAction}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

function ReleaseManagementTab() {
  const releasePreview = useMemo(() => {
    const draft = createDraftGovernedRuleSet({
      version: "2026.07.29-governed-demo",
      changeReason: "Governed workflow release demonstration.",
      createdBy: "rules-maker",
    });
    const awaitingApproval = requestRuleRelease({
      ruleSet: draft,
      requestedBy: "rules-maker",
      changeReason: draft.changeReason,
      testsPassed: true,
      portfolioImpactReviewed: true,
      effectiveFrom: "2026-07-29",
    });
    const approved = approveRuleRelease(awaitingApproval, "rules-approver");
    const active = activateApprovedRuleSet(approved, "2026-07-29");

    return { draft, awaitingApproval, approved, active };
  }, []);

  return (
    <SectionCard
      eyebrow="Release governance"
      title="Maker-checker rule release path"
      description="Draft rule versions cannot become active until tests, portfolio impact review and separate approval are complete."
    >
      <div className="grid gap-4 md:grid-cols-4">
        <ReleaseStep label="Draft" status={releasePreview.draft.status} />
        <ReleaseStep label="Approval requested" status={releasePreview.awaitingApproval.status} />
        <ReleaseStep label="Approved" status={releasePreview.approved.status} />
        <ReleaseStep label="Active" status={releasePreview.active.status} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Notice title="Maker-checker" body="Creator and approver must be different people before a rule set can move to approved." />
        <Notice title="Effective dating" body="Future-dated approved rule sets remain scheduled until their effective date." />
        <Notice title="Rollback" body="Rollback retires the current version and restores a previously approved version with an audit summary." />
      </div>
    </SectionCard>
  );
}

function EvaluationTable({
  title,
  evaluations,
}: {
  title: string;
  evaluations: GovernedRuleEvaluation[];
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
              {["Rule", "Result", "Evidence", "Rationale"].map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {evaluations.slice(0, 8).map((evaluation) => (
              <tr key={evaluation.ruleId} className={ui.tableRow}>
                <td className="px-4 py-4">
                  <p className="font-semibold text-slate-950">{evaluation.ruleName}</p>
                  <p className="mt-1 text-xs text-slate-700">{evaluation.ruleId}</p>
                </td>
                <td className="px-4 py-4">
                  <StatusPill label={evaluation.result} tone={toneForResult(evaluation.result)} />
                </td>
                <td className="px-4 py-4 text-slate-700">{evaluation.inputValue}</td>
                <td className="px-4 py-4 text-slate-700">{evaluation.rationale}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-300 bg-white p-4">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="mt-2 break-words text-lg font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-300 bg-slate-50 p-4">
      <p className="font-semibold text-slate-950">{title}</p>
      <p className="mt-2 text-sm leading-6 text-slate-700">{body}</p>
    </div>
  );
}

function ReleaseStep({ label, status }: { label: string; status: string }) {
  return (
    <div className="rounded-[1.5rem] border border-slate-300 bg-white p-4">
      <p className="text-sm font-semibold text-slate-950">{label}</p>
      <p className="mt-2 text-sm capitalize text-slate-700">{status.replaceAll("_", " ")}</p>
    </div>
  );
}

function toneForResult(result: GovernedRuleEvaluation["result"]) {
  if (result === "Meets") {
    return "green";
  }

  if (result === "Does not meet") {
    return "red";
  }

  if (result === "Review") {
    return "amber";
  }

  return "white";
}
