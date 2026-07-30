"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { LoadingPanel } from "@/components/loading-panel";
import { SectionCard } from "@/components/section-card";
import { useApplicationStore } from "@/lib/application-store";
import {
  simulateRuleImpact,
  type RuleImpactFilter,
  type RuleImpactRow,
  type RuleImpactSimulation,
} from "@/lib/rules/rule-impact-simulator";
import { createActiveRuleSimulation } from "@/lib/rules/simulation-display";
import {
  activeScoringRuleSet,
  cloneRuleSet,
  frictionWeightTotal,
  readinessWeightTotal,
  ruleSimulationPresets,
  type FrictionWeights,
  type OperationalScoringThresholds,
  type ReadinessWeights,
  type ScoringRuleSet,
} from "@/lib/rules/scoring-rule-set";
import {
  canRunSimulation,
  componentSeverityGuidance,
  createDraftRuleSet,
  defaultRuleImpactFilter,
  draftMatchesActive,
  frictionWeightControls,
  getDisplayRows,
  getPrimaryRuleChange,
  getQueueChangeCount,
  getWeightValidationMessage,
  readinessWeightControls,
  setFrictionWeight,
  setOperationalThreshold,
  setReadinessWeight,
  thresholdControls,
} from "@/lib/rules/rule-simulation-ui";
import { ui } from "@/lib/ui";
import { cn } from "@/lib/utils";

const filterOptions: Array<{ id: RuleImpactFilter; label: string }> = [
  { id: "changed", label: "Changed applications only" },
  { id: "all", label: "All applications" },
  { id: "entering-rescue", label: "Entering Rescue now" },
  { id: "leaving-rescue", label: "Leaving Rescue now" },
  { id: "queue-changed", label: "Queue changed" },
];

export function RuleSimulationPage() {
  const router = useRouter();
  const {
    applications,
    hydrated,
    activeRuleSimulation,
    activateRuleSimulation,
    clearRuleSimulation,
  } = useApplicationStore();
  const [draftRuleSet, setDraftRuleSet] = useState<ScoringRuleSet>(() => createDraftRuleSet());
  const [lastRunRuleSet, setLastRunRuleSet] = useState<ScoringRuleSet | null>(null);
  const [filter, setFilter] = useState<RuleImpactFilter>(defaultRuleImpactFilter);
  const [showAllResults, setShowAllResults] = useState(false);
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const runEnabled = canRunSimulation(draftRuleSet);
  const validationMessage = getWeightValidationMessage(draftRuleSet);

  const simulation = useMemo(
    () => (lastRunRuleSet ? simulateRuleImpact(applications, lastRunRuleSet) : null),
    [applications, lastRunRuleSet],
  );
  const visibleRows = useMemo(
    () =>
      simulation
        ? getDisplayRows({
            simulation,
            filter,
            showAll: showAllResults,
          })
        : [],
    [filter, showAllResults, simulation],
  );
  const selectedRow =
    visibleRows.find((row) => row.applicationId === selectedApplicationId) ?? null;
  const shouldShowZeroState =
    !simulation || simulation.summary.applicationsAffected === 0 || draftMatchesActive(draftRuleSet);

  if (!hydrated) {
    return <LoadingPanel label="Loading rule simulation workspace..." />;
  }

  return (
    <div className="space-y-6">
      <SectionCard
        eyebrow="Governed simulation"
        title="Rule Impact Simulator"
        description="Preview how transparent readiness and friction component weights affect current workspace priorities."
      >
        <div className="rounded-[1.75rem] border border-slate-300 bg-slate-50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-800">
                Active rule set
              </p>
              <h3 className="mt-2 text-xl font-semibold text-slate-950">
                {activeScoringRuleSet.name}
              </h3>
              <p className="mt-1 text-sm text-slate-700">
                Version {activeScoringRuleSet.version} · effective{" "}
                {activeScoringRuleSet.effectiveDate}
              </p>
            </div>
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
              Draft simulation
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <Notice>
              Simulation only — no application records or active rules have been changed.
            </Notice>
            <Notice>
              Operational workflow prioritisation only — not a credit score, approval score or suitability assessment.
            </Notice>
            <Notice>
              Public Policy Fit remains separate from operational scoring and does not constitute a credit decision.
            </Notice>
          </div>
        </div>

        <div className="mt-5 rounded-[1.75rem] border border-slate-300 bg-white p-4">
          <p className="text-sm font-semibold text-slate-950">Scenario presets</p>
          <div className="mt-3 grid gap-2 md:grid-cols-4">
            {ruleSimulationPresets.map((preset) => (
              <button
                key={preset.presetId}
                type="button"
                onClick={() => setDraftRuleSet({ ...preset.apply(activeScoringRuleSet), status: "draft" })}
                className="rounded-full border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 transition hover:border-teal-700 hover:bg-white"
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Scoring model"
        title="Stakeholder-visible component weights"
        description="Readiness weights must total 100. Friction weights must total 100. Component severities are determined from operational facts below."
      >
        <div className="grid gap-5 xl:grid-cols-2">
          <WeightPanel
            title="Operational Readiness Score"
            total={readinessWeightTotal(draftRuleSet)}
            valid={readinessWeightTotal(draftRuleSet) === 100}
          >
            {readinessWeightControls.map((control) => (
              <WeightInput
                key={control.key}
                label={control.label}
                explanation={control.explanation}
                value={draftRuleSet.readinessWeights[control.key]}
                onChange={(value) =>
                  setDraftRuleSet((current) =>
                    setReadinessWeight(current, control.key as keyof ReadinessWeights, value),
                  )
                }
              />
            ))}
          </WeightPanel>
          <WeightPanel
            title="Customer Friction Score"
            total={frictionWeightTotal(draftRuleSet)}
            valid={frictionWeightTotal(draftRuleSet) === 100}
          >
            {frictionWeightControls.map((control) => (
              <WeightInput
                key={control.key}
                label={control.label}
                explanation={control.explanation}
                value={draftRuleSet.frictionWeights[control.key]}
                onChange={(value) =>
                  setDraftRuleSet((current) =>
                    setFrictionWeight(current, control.key as keyof FrictionWeights, value),
                  )
                }
              />
            ))}
          </WeightPanel>
        </div>

        <div className="mt-5 rounded-[1.75rem] border border-slate-300 bg-slate-50 p-5">
          <p className="font-semibold text-slate-950">Threshold controls</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {thresholdControls.map((control) => (
              <WeightInput
                key={control.key}
                label={control.label}
                explanation={control.explanation}
                value={draftRuleSet.operationalThresholds[control.key]}
                onChange={(value) =>
                  setDraftRuleSet((current) =>
                    setOperationalThreshold(
                      current,
                      control.key as keyof OperationalScoringThresholds,
                      value,
                    ),
                  )
                }
              />
            ))}
          </div>
        </div>

        {validationMessage ? (
          <p className="mt-4 rounded-[1.5rem] border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
            {validationMessage}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            className={cn(ui.buttonPrimary, !runEnabled ? "is-disabled" : "")}
            disabled={!runEnabled}
            onClick={() => {
              setLastRunRuleSet(cloneRuleSet(draftRuleSet));
              setFilter(defaultRuleImpactFilter);
              setShowAllResults(false);
              setSelectedApplicationId(null);
            }}
          >
            Run simulation
          </button>
          <button
            type="button"
            className={ui.buttonSecondary}
            onClick={() => {
              setDraftRuleSet(createDraftRuleSet());
              setLastRunRuleSet(null);
              setFilter(defaultRuleImpactFilter);
              setShowAllResults(false);
              setSelectedApplicationId(null);
            }}
          >
            Reset draft
          </button>
          {activeRuleSimulation ? (
            <button type="button" className={ui.buttonSecondary} onClick={clearRuleSimulation}>
              Exit simulation
            </button>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard
        eyebrow="Component logic"
        title="How component severities are determined"
        description="Read-only guidance for how operational facts translate into component severity."
      >
        <details className="rounded-[1.75rem] border border-slate-300 bg-slate-50 p-4">
          <summary className="cursor-pointer text-base font-semibold text-slate-950">
            How component severities are determined
          </summary>
          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            {componentSeverityGuidance.map((component) => (
              <article key={component.component} className="rounded-[1.5rem] border border-slate-200 bg-white p-5">
                <h3 className="font-semibold text-slate-950">{component.component}</h3>
                <p className="mt-3 text-sm font-semibold text-slate-800">Source inputs</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {component.sourceInputs.map((input) => (
                    <li key={input}>{input}</li>
                  ))}
                </ul>
                <dl className="mt-4 space-y-2 text-sm text-slate-700">
                  <SeverityLine label="None" value={component.none} />
                  <SeverityLine label="Low" value={component.low} />
                  <SeverityLine label="Moderate" value={component.moderate} />
                  <SeverityLine label="High" value={component.high} />
                  <SeverityLine label="Critical" value={component.critical} />
                </dl>
                <p className="mt-4 text-sm leading-6 text-slate-700">{component.rationale}</p>
              </article>
            ))}
          </div>
        </details>
      </SectionCard>

      <SectionCard
        eyebrow="Portfolio impact"
        title="Simulation results"
        description="Results update only after Run simulation. The default view shows changed applications only, ranked by absolute Operational Priority Index change."
      >
        {shouldShowZeroState || !simulation ? (
          <div className="rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
            <h3 className="text-xl font-semibold text-slate-950">No simulated changes yet.</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Choose a preset or adjust weights/thresholds to preview portfolio impact.
            </p>
          </div>
        ) : (
          <SimulationResults
            simulation={simulation}
            visibleRows={visibleRows}
            filter={filter}
            showAllResults={showAllResults}
            selectedRow={selectedRow}
            onFilterChange={(nextFilter) => {
              setFilter(nextFilter);
              setSelectedApplicationId(null);
            }}
            onShowAll={() => setShowAllResults(true)}
            onSelect={setSelectedApplicationId}
            onViewWorkspace={() => {
              activateRuleSimulation(
                createActiveRuleSimulation({
                  ruleSet: lastRunRuleSet ?? draftRuleSet,
                  simulation,
                }),
              );
              router.push("/applications");
            }}
          />
        )}
      </SectionCard>
    </div>
  );
}

function SimulationResults({
  simulation,
  visibleRows,
  filter,
  showAllResults,
  selectedRow,
  onFilterChange,
  onShowAll,
  onSelect,
  onViewWorkspace,
}: {
  simulation: RuleImpactSimulation;
  visibleRows: RuleImpactRow[];
  filter: RuleImpactFilter;
  showAllResults: boolean;
  selectedRow: RuleImpactRow | null;
  onFilterChange: (filter: RuleImpactFilter) => void;
  onShowAll: () => void;
  onSelect: (applicationId: string) => void;
  onViewWorkspace: () => void;
}) {
  const changedRowsCount = getDisplayRows({
    simulation,
    filter,
    showAll: true,
  }).length;

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <SummaryCard title="Applications evaluated" value={simulation.summary.applicationsEvaluated} />
        <SummaryCard title="Applications affected" value={simulation.summary.applicationsAffected} />
        <SummaryCard title="Entering Rescue now" value={simulation.summary.enteringRescueNow} />
        <SummaryCard title="Queue changes" value={getQueueChangeCount(simulation)} />
        <SummaryCard
          title="Average readiness"
          value={`${simulation.summary.averageReadinessBefore}% → ${simulation.summary.averageReadinessAfter}%`}
        />
        <SummaryCard
          title="Average friction"
          value={`${simulation.summary.averageFrictionBefore} → ${simulation.summary.averageFrictionAfter}`}
        />
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {filterOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onFilterChange(option.id)}
            className={filter === option.id ? ui.navActive : ui.navInactive}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className={`mt-5 ${ui.tableShell}`}>
        <div className="overflow-x-auto">
          <table className="min-w-[1060px] text-left text-sm">
            <thead className={ui.tableHead}>
              <tr>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Application ID and pod</th>
                <th className="px-4 py-3 font-semibold">Readiness</th>
                <th className="px-4 py-3 font-semibold">Friction</th>
                <th className="px-4 py-3 font-semibold">Queue</th>
                <th className="px-4 py-3 font-semibold">Primary component causing change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRows.map((row) => {
                const primaryRule = getPrimaryRuleChange(row);

                return (
                  <tr
                    key={row.applicationId}
                    className={cn(
                      ui.tableRow,
                      "cursor-pointer",
                      selectedRow?.applicationId === row.applicationId ? "bg-teal-50" : "",
                    )}
                    onClick={() => onSelect(row.applicationId)}
                  >
                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-950">{row.customerName}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {row.applicationId}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{row.ownerTeam}</p>
                    </td>
                    <td className="px-4 py-4">
                      <DeltaLine
                        before={`${row.currentReadiness}%`}
                        after={`${row.simulatedReadiness}%`}
                        delta={row.readinessDelta}
                      />
                    </td>
                    <td className="px-4 py-4">
                      <DeltaLine
                        before={String(row.currentFriction)}
                        after={String(row.simulatedFriction)}
                        delta={row.frictionDelta}
                      />
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-medium text-slate-900">{row.currentQueue}</p>
                      <p className="mt-1 text-xs text-slate-600">→ {row.simulatedQueue}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-sm font-medium text-slate-900">
                        {primaryRule?.ruleName ?? "Queue or threshold movement"}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={ui.buttonPrimary} onClick={onViewWorkspace}>
          View simulation across workspace
        </button>
        {!showAllResults && changedRowsCount > visibleRows.length ? (
          <button type="button" className={ui.buttonSecondary} onClick={onShowAll}>
            Show all results
          </button>
        ) : null}
      </div>

      {selectedRow && getPrimaryRuleChange(selectedRow) ? (
        <ExplanationPanel row={selectedRow} />
      ) : null}
    </>
  );
}

function ExplanationPanel({ row }: { row: RuleImpactRow }) {
  const primaryRule = getPrimaryRuleChange(row);

  if (!primaryRule) {
    return null;
  }

  const activeContribution = [
    ...row.currentResult.readinessContributions,
    ...row.currentResult.frictionContributions,
  ].find((contribution) => contribution.contributionId === primaryRule.ruleId);
  const simulatedContribution = [
    ...row.simulatedResult.readinessContributions,
    ...row.simulatedResult.frictionContributions,
  ].find((contribution) => contribution.contributionId === primaryRule.ruleId);

  return (
    <div className="mt-5 rounded-[1.75rem] border border-slate-300 bg-slate-50 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-800">
        Application explanation
      </p>
      <h3 className="mt-2 text-xl font-semibold text-slate-950">{primaryRule.ruleName}</h3>
      <p className="mt-1 text-sm text-slate-700">
        {row.customerName} · {row.applicationId} · {row.ownerTeam}
      </p>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <ExplanationMetric
          title="Observed inputs"
          value={simulatedContribution?.inputValue ?? "No inputs supplied"}
          detail={(simulatedContribution?.evidenceUsed ?? []).join("; ")}
        />
        <ExplanationMetric
          title="Active calculation"
          value={formatContributionCalculation(activeContribution)}
          detail={`${row.currentFrictionLabel}; ${row.currentReadinessLabel}`}
        />
        <ExplanationMetric
          title="Simulated calculation"
          value={formatContributionCalculation(simulatedContribution)}
          detail={`${row.simulatedFrictionLabel}; ${row.simulatedReadinessLabel}`}
        />
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <ImpactLine
          label="Impact"
          before={formatSigned(primaryRule.baselinePoints)}
          after={`${formatSigned(primaryRule.simulatedPoints)} (${formatSigned(primaryRule.scoreDelta)})`}
        />
        <ImpactLine
          label="Threshold crossed"
          before={`${row.currentFrictionLabel}; ${row.currentReadinessLabel}`}
          after={`${row.simulatedFrictionLabel}; ${row.simulatedReadinessLabel}`}
        />
        <ImpactLine label="Queue impact" before={row.currentQueue} after={row.simulatedQueue} />
      </div>
      <p className="mt-4 rounded-2xl bg-white p-4 text-sm leading-6 text-slate-700">
        {simulatedContribution?.rationale ?? primaryRule.rationale}
      </p>
    </div>
  );
}

function WeightPanel({
  title,
  total,
  valid,
  children,
}: {
  title: string;
  total: number;
  valid: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[1.75rem] border border-slate-300 bg-slate-50 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-slate-950">{title}</p>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-bold",
            valid ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900",
          )}
        >
          Total {total}/100
        </span>
      </div>
      <div className="mt-4 grid gap-3">{children}</div>
    </div>
  );
}

function WeightInput({
  label,
  explanation,
  value,
  onChange,
}: {
  label: string;
  explanation: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="rounded-2xl border border-slate-200 bg-white p-4">
      <span className="text-sm font-semibold text-slate-950">{label}</span>
      <span className="mt-1 block text-xs leading-5 text-slate-600">{explanation}</span>
      <input
        type="number"
        value={value}
        min={0}
        max={100}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950 outline-none transition focus:border-teal-700"
      />
    </label>
  );
}

function SeverityLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-semibold text-slate-900">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function SummaryCard({ title, value }: { title: string; value: string | number }) {
  return (
    <div className="rounded-[1.35rem] border border-slate-300 bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">
        {title}
      </p>
      <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function DeltaLine({
  before,
  after,
  delta,
}: {
  before: string;
  after: string;
  delta: number;
}) {
  return (
    <p className="font-semibold text-slate-950">
      {before} → {after}{" "}
      <span
        className={cn(
          "ml-1 rounded-full px-2 py-0.5 text-xs",
          delta > 0
            ? "bg-amber-50 text-amber-900"
            : delta < 0
              ? "bg-emerald-50 text-emerald-900"
              : "bg-slate-100 text-slate-700",
        )}
      >
        {delta > 0 ? "+" : ""}
        {delta}
      </span>
    </p>
  );
}

function ExplanationMetric({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">
        {title}
      </p>
      <p className="mt-2 text-sm font-semibold leading-6 text-slate-950">{value}</p>
      <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>
    </div>
  );
}

function ImpactLine({
  label,
  before,
  after,
}: {
  label: string;
  before: string;
  after: string;
}) {
  const changed = before !== after;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-600">
        {label}
      </p>
      <p className={cn("mt-2 text-sm font-semibold", changed ? "text-teal-900" : "text-slate-700")}>
        {before} → {after}
      </p>
    </div>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium leading-6 text-slate-800">
      {children}
    </p>
  );
}

function formatContributionCalculation(
  contribution:
    | RuleImpactRow["currentResult"]["readinessContributions"][number]
    | RuleImpactRow["currentResult"]["frictionContributions"][number]
    | undefined,
) {
  if (!contribution) {
    return "No contribution";
  }

  if (contribution.severity) {
    return `${contribution.maxPoints ?? 0} weight × ${Math.round((contribution.severityMultiplier ?? 0) * 100)}% ${contribution.severity} severity = ${contribution.points}`;
  }

  return `${contribution.maxPoints ?? 0} weight × ${Math.round((contribution.completionPercentage ?? 0) * 100)}% complete = ${contribution.points}`;
}

function formatSigned(value: number) {
  return `${value > 0 ? "+" : ""}${value}`;
}
