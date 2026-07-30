import { scoringInputFromApplication } from "@/lib/scoring";
import {
  evaluateScoringEngine,
  type ScoreContribution,
  type ScoreEngineResult,
} from "@/lib/scoring-engine";
import type { BaseApplication } from "@/lib/types";
import {
  activeScoringRuleSet,
  cloneRuleSet,
  type ScoringRuleSet,
} from "@/lib/rules/scoring-rule-set";

export type RuleImpactFilter =
  | "all"
  | "changed"
  | "entering-rescue"
  | "leaving-rescue"
  | "queue-changed";

export interface ChangedRuleImpact {
  ruleId: string;
  ruleName: string;
  contributionType: "readiness" | "friction";
  baselinePoints: number;
  simulatedPoints: number;
  scoreDelta: number;
  baselineResult: ScoreContribution["result"];
  simulatedResult: ScoreContribution["result"];
  rationale: string;
}

export interface RuleImpactRow {
  applicationId: string;
  customerName: string;
  ownerTeam: string;
  currentReadiness: number;
  simulatedReadiness: number;
  readinessDelta: number;
  currentReadinessLabel: string;
  simulatedReadinessLabel: string;
  currentFriction: number;
  simulatedFriction: number;
  frictionDelta: number;
  currentFrictionLabel: string;
  simulatedFrictionLabel: string;
  currentPriorityIndex: number;
  simulatedPriorityIndex: number;
  priorityDelta: number;
  currentPriorityBand: ScoreEngineResult["operationalPriorityBand"];
  simulatedPriorityBand: ScoreEngineResult["operationalPriorityBand"];
  currentQueue: string;
  simulatedQueue: string;
  currentRecommendedAction: string;
  simulatedRecommendedAction: string;
  rulesCausingChange: ChangedRuleImpact[];
  currentResult: ScoreEngineResult;
  simulatedResult: ScoreEngineResult;
}

export interface RuleImpactSummary {
  applicationsEvaluated: number;
  applicationsAffected: number;
  averageReadinessBefore: number;
  averageReadinessAfter: number;
  averageFrictionBefore: number;
  averageFrictionAfter: number;
  enteringRescueNow: number;
  leavingRescueNow: number;
  enteringReadyForLendingReview: number;
  priorityBandChanges: number;
}

export interface RuleImpactSimulation {
  ruleSet: ScoringRuleSet;
  rows: RuleImpactRow[];
  summary: RuleImpactSummary;
}

function roundOne(value: number) {
  return Math.round(value * 10) / 10;
}

function average(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return roundOne(values.reduce((total, value) => total + value, 0) / values.length);
}

function contributionsById(result: ScoreEngineResult) {
  return new Map(
    [...result.readinessContributions, ...result.frictionContributions].map((contribution) => [
      contribution.contributionId,
      contribution,
    ]),
  );
}

function changedContributions(
  currentResult: ScoreEngineResult,
  simulatedResult: ScoreEngineResult,
): ChangedRuleImpact[] {
  const currentContributions = contributionsById(currentResult);
  const simulatedContributions = contributionsById(simulatedResult);
  const contributionIds = new Set([
    ...currentContributions.keys(),
    ...simulatedContributions.keys(),
  ]);

  return [...contributionIds].flatMap((ruleId) => {
    const current = currentContributions.get(ruleId);
    const simulated = simulatedContributions.get(ruleId);

    if (!current || !simulated) {
      return [];
    }

    if (current.points === simulated.points && current.result === simulated.result) {
      return [];
    }

    return {
      ruleId,
      ruleName: simulated.name,
      contributionType: ruleId.startsWith("READINESS") ? "readiness" : "friction",
      baselinePoints: current.points,
      simulatedPoints: simulated.points,
      scoreDelta: simulated.points - current.points,
      baselineResult: current.result,
      simulatedResult: simulated.result,
      rationale: simulated.rationale,
    } satisfies ChangedRuleImpact;
  });
}

export function simulateRuleImpact(
  applications: BaseApplication[],
  draftRuleSet: ScoringRuleSet = activeScoringRuleSet,
): RuleImpactSimulation {
  const ruleSet = cloneRuleSet(draftRuleSet);
  const rows = applications.map((application) => {
    const input = scoringInputFromApplication(application);
    const currentResult = evaluateScoringEngine(input, activeScoringRuleSet);
    const simulatedResult = evaluateScoringEngine(input, ruleSet);

    return {
      applicationId: application.id,
      customerName: application.customerProfile.customerName,
      ownerTeam: application.ownerTeam,
      currentReadiness: currentResult.readinessScore,
      simulatedReadiness: simulatedResult.readinessScore,
      readinessDelta: simulatedResult.readinessScore - currentResult.readinessScore,
      currentReadinessLabel: currentResult.readinessLabel,
      simulatedReadinessLabel: simulatedResult.readinessLabel,
      currentFriction: currentResult.frictionScore,
      simulatedFriction: simulatedResult.frictionScore,
      frictionDelta: simulatedResult.frictionScore - currentResult.frictionScore,
      currentFrictionLabel: currentResult.frictionLabel,
      simulatedFrictionLabel: simulatedResult.frictionLabel,
      currentPriorityIndex: currentResult.operationalPriorityIndex,
      simulatedPriorityIndex: simulatedResult.operationalPriorityIndex,
      priorityDelta:
        simulatedResult.operationalPriorityIndex - currentResult.operationalPriorityIndex,
      currentPriorityBand: currentResult.operationalPriorityBand,
      simulatedPriorityBand: simulatedResult.operationalPriorityBand,
      currentQueue: currentResult.operatingQueue,
      simulatedQueue: simulatedResult.operatingQueue,
      currentRecommendedAction: currentResult.recommendedAction,
      simulatedRecommendedAction: simulatedResult.recommendedAction,
      rulesCausingChange: changedContributions(currentResult, simulatedResult),
      currentResult,
      simulatedResult,
    } satisfies RuleImpactRow;
  });

  return {
    ruleSet,
    rows,
    summary: {
      applicationsEvaluated: rows.length,
      applicationsAffected: rows.filter((row) => isRuleImpactChanged(row)).length,
      averageReadinessBefore: average(rows.map((row) => row.currentReadiness)),
      averageReadinessAfter: average(rows.map((row) => row.simulatedReadiness)),
      averageFrictionBefore: average(rows.map((row) => row.currentFriction)),
      averageFrictionAfter: average(rows.map((row) => row.simulatedFriction)),
      enteringRescueNow: rows.filter(
        (row) => row.currentQueue !== "Rescue now" && row.simulatedQueue === "Rescue now",
      ).length,
      leavingRescueNow: rows.filter(
        (row) => row.currentQueue === "Rescue now" && row.simulatedQueue !== "Rescue now",
      ).length,
      enteringReadyForLendingReview: rows.filter(
        (row) =>
          row.currentQueue !== "Ready for lending review" &&
          row.simulatedQueue === "Ready for lending review",
      ).length,
      priorityBandChanges: rows.filter(
        (row) => row.currentPriorityBand !== row.simulatedPriorityBand,
      ).length,
    },
  };
}

export function isRuleImpactChanged(row: RuleImpactRow) {
  return (
    row.readinessDelta !== 0 ||
    row.frictionDelta !== 0 ||
    row.priorityDelta !== 0 ||
    row.currentQueue !== row.simulatedQueue ||
    row.currentPriorityBand !== row.simulatedPriorityBand ||
    row.rulesCausingChange.length > 0
  );
}

export function filterRuleImpactRows(rows: RuleImpactRow[], filter: RuleImpactFilter) {
  if (filter === "changed") {
    return rows.filter(isRuleImpactChanged);
  }

  if (filter === "entering-rescue") {
    return rows.filter(
      (row) => row.currentQueue !== "Rescue now" && row.simulatedQueue === "Rescue now",
    );
  }

  if (filter === "leaving-rescue") {
    return rows.filter(
      (row) => row.currentQueue === "Rescue now" && row.simulatedQueue !== "Rescue now",
    );
  }

  if (filter === "queue-changed") {
    return rows.filter((row) => row.currentQueue !== row.simulatedQueue);
  }

  return rows;
}
