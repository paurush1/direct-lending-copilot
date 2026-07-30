import type { ApplicationWorkspace, FrictionAssessment, ReadinessAssessment } from "@/lib/types";
import type {
  RuleImpactRow,
  RuleImpactSimulation,
  RuleImpactSummary,
} from "@/lib/rules/rule-impact-simulator";
import type { ScoringRuleSet } from "@/lib/rules/scoring-rule-set";

export interface ActiveRuleSimulation {
  ruleSetId: string;
  ruleSetName: string;
  ruleSetVersion: string;
  activatedAt: string;
  resultsByApplicationId: Record<string, RuleImpactRow>;
  portfolioSummary: RuleImpactSummary;
}

export interface SimulationDisplayState {
  isAffected: boolean;
  result: RuleImpactRow;
}

export type DisplayedApplication = ApplicationWorkspace & {
  simulation?: SimulationDisplayState;
};

export function createActiveRuleSimulation({
  ruleSet,
  simulation,
  activatedAt = new Date().toISOString(),
}: {
  ruleSet: ScoringRuleSet;
  simulation: RuleImpactSimulation;
  activatedAt?: string;
}): ActiveRuleSimulation {
  return {
    ruleSetId: ruleSet.ruleSetId,
    ruleSetName: ruleSet.name,
    ruleSetVersion: ruleSet.version,
    activatedAt,
    resultsByApplicationId: Object.fromEntries(
      simulation.rows.map((row) => [row.applicationId, row]),
    ),
    portfolioSummary: simulation.summary,
  };
}

export function isSimulationActive(activeSimulation: ActiveRuleSimulation | null) {
  return Boolean(activeSimulation);
}

export function shouldClearSimulationForApiDemoAction(
  activeSimulation: ActiveRuleSimulation | null,
  action: "send" | "reset" | "reset-all",
) {
  return Boolean(activeSimulation) && ["send", "reset", "reset-all"].includes(action);
}

export function getSimulationResult(
  activeSimulation: ActiveRuleSimulation | null,
  applicationId: string,
) {
  return activeSimulation?.resultsByApplicationId[applicationId] ?? null;
}

export function isSimulationResultAffected(result: RuleImpactRow | null) {
  if (!result) {
    return false;
  }

  return (
    result.readinessDelta !== 0 ||
    result.frictionDelta !== 0 ||
    result.priorityDelta !== 0 ||
    result.currentQueue !== result.simulatedQueue ||
    result.currentPriorityBand !== result.simulatedPriorityBand ||
    result.rulesCausingChange.length > 0
  );
}

export function mergeApplicationWithSimulation(
  application: ApplicationWorkspace,
  result: RuleImpactRow | null,
): DisplayedApplication {
  if (!result) {
    return application;
  }

  const readiness: ReadinessAssessment = {
    ...application.readiness,
    percentage: result.simulatedReadiness,
    label: result.simulatedReadinessLabel as ReadinessAssessment["label"],
    evidence: [
      ...application.readiness.evidence,
      `Simulation overlay: ${result.currentReadiness}% active readiness to ${result.simulatedReadiness}% simulated readiness.`,
    ],
  };
  const friction: FrictionAssessment = {
    ...application.friction,
    score: result.simulatedFriction,
    label: result.simulatedFrictionLabel as FrictionAssessment["label"],
    suggestedIntervention: result.simulatedRecommendedAction,
    topDrivers: result.simulatedResult.frictionContributions
      .filter((contribution) => contribution.points > 0)
      .map((contribution) => contribution.name)
      .slice(0, 4),
  };
  const nextBestActions = application.nextBestActions.length
    ? [
        {
          ...application.nextBestActions[0],
          title: result.simulatedRecommendedAction,
          reason: `Simulation overlay recommendation from draft rules. Active-rule recommendation remains: ${result.currentRecommendedAction}`,
        },
        ...application.nextBestActions.slice(1),
      ]
    : application.nextBestActions;

  return {
    ...application,
    readiness,
    friction,
    operationalStatus: result.simulatedResult.operationalStatus,
    nextBestActions,
    decisionTrace: {
      ...application.decisionTrace,
      calculatedResult: {
        ...application.decisionTrace.calculatedResult,
        readiness: `${result.simulatedReadiness}% / ${result.simulatedReadinessLabel}`,
        friction: `${result.simulatedFriction} / ${result.simulatedFrictionLabel}`,
        priority: result.simulatedPriorityBand,
        operatingQueue: result.simulatedQueue,
      },
      recommendedAction: {
        ...application.decisionTrace.recommendedAction,
        action: result.simulatedRecommendedAction,
      },
    },
    simulation: {
      isAffected: isSimulationResultAffected(result),
      result,
    },
  };
}

export function getDisplayedApplications(
  applications: ApplicationWorkspace[],
  activeSimulation: ActiveRuleSimulation | null,
): DisplayedApplication[] {
  return applications.map((application) =>
    mergeApplicationWithSimulation(
      application,
      getSimulationResult(activeSimulation, application.id),
    ),
  );
}

export function getDisplayedApplication(
  applications: ApplicationWorkspace[],
  applicationId: string,
  activeSimulation: ActiveRuleSimulation | null,
) {
  const application = applications.find((candidate) => candidate.id === applicationId);

  if (!application) {
    return null;
  }

  return mergeApplicationWithSimulation(
    application,
    getSimulationResult(activeSimulation, application.id),
  );
}
