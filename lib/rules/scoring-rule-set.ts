import type { FrictionLabel, ReadinessLabel } from "@/lib/types";

export type RuleSetStatus = "active" | "draft";
export type SeverityLabel = "None" | "Low" | "Moderate" | "High" | "Critical";

export interface ReadinessWeights {
  applicationIdentityComplete: number;
  financialEvidenceComplete: number;
  propertyValuationComplete: number;
  mandatoryDocumentsComplete: number;
  creditSettlementStagesComplete: number;
}

export interface FrictionWeights {
  evidenceEffort: number;
  customerContactConfusion: number;
  delaySlaRisk: number;
  reworkComplexity: number;
}

export interface ReadinessThresholds {
  customerActionRequired: number;
  lendingReviewReady: number;
  settlementPreparationReady: number;
}

export interface FrictionThresholds {
  moderateFriction: number;
  highFriction: number;
  atRiskOfAbandonment: number;
}

export interface OperationalPriorityWeights {
  frictionWeight: number;
  readinessGapWeight: number;
}

export interface OperationalScoringThresholds {
  repeatContactThreshold: number;
  stageDelayThreshold: number;
  inactivityThreshold: number;
  rescueNowFrictionThreshold: number;
}

export interface ScoringRuleSet {
  ruleSetId: string;
  name: string;
  version: string;
  status: RuleSetStatus;
  effectiveDate: string;
  description: string;
  readinessWeights: ReadinessWeights;
  frictionWeights: FrictionWeights;
  operationalThresholds: OperationalScoringThresholds;
  scoreThresholds: {
    readiness: ReadinessThresholds;
    friction: FrictionThresholds;
  };
  operationalPriorityWeights: OperationalPriorityWeights;
}

export const activeScoringRuleSet: ScoringRuleSet = Object.freeze({
  ruleSetId: "dlc-operational-scoring",
  name: "Direct Lending Copilot operational scoring rules",
  version: "2026.07.29",
  status: "active",
  effectiveDate: "2026-07-29",
  description:
    "Deterministic operational readiness, customer-friction and workflow-priority rules. Not a credit score or suitability assessment.",
  readinessWeights: {
    applicationIdentityComplete: 25,
    financialEvidenceComplete: 15,
    propertyValuationComplete: 10,
    mandatoryDocumentsComplete: 30,
    creditSettlementStagesComplete: 20,
  },
  frictionWeights: {
    evidenceEffort: 30,
    customerContactConfusion: 30,
    delaySlaRisk: 25,
    reworkComplexity: 15,
  },
  operationalThresholds: {
    repeatContactThreshold: 2,
    stageDelayThreshold: 5,
    inactivityThreshold: 5,
    rescueNowFrictionThreshold: 75,
  },
  scoreThresholds: {
    readiness: {
      customerActionRequired: 42,
      lendingReviewReady: 66,
      settlementPreparationReady: 84,
    },
    friction: {
      moderateFriction: 30,
      highFriction: 55,
      atRiskOfAbandonment: 75,
    },
  },
  operationalPriorityWeights: {
    frictionWeight: 0.6,
    readinessGapWeight: 0.4,
  },
} satisfies ScoringRuleSet);

export const ruleSimulationPresets = [
  {
    presetId: "current-policy",
    name: "Current rules",
    description: "Exact active baseline.",
    apply: (ruleSet: ScoringRuleSet): ScoringRuleSet => cloneRuleSet(ruleSet),
  },
  {
    presetId: "cx-sensitive-policy",
    name: "Customer-experience focus",
    description: "Gives customer contact/confusion more weight and escalates rescue earlier.",
    apply: (ruleSet: ScoringRuleSet): ScoringRuleSet => {
      const draft = cloneRuleSet(ruleSet);
      draft.frictionWeights.evidenceEffort = 25;
      draft.frictionWeights.customerContactConfusion = 40;
      draft.frictionWeights.delaySlaRisk = 20;
      draft.frictionWeights.reworkComplexity = 15;
      draft.operationalThresholds.repeatContactThreshold = 2;
      draft.operationalThresholds.rescueNowFrictionThreshold = 68;
      draft.scoreThresholds.friction.atRiskOfAbandonment = 68;
      return draft;
    },
  },
  {
    presetId: "sla-sensitive-policy",
    name: "Faster SLA escalation",
    description: "Gives delay/SLA more weight and triggers stage-delay earlier.",
    apply: (ruleSet: ScoringRuleSet): ScoringRuleSet => {
      const draft = cloneRuleSet(ruleSet);
      draft.frictionWeights.evidenceEffort = 25;
      draft.frictionWeights.customerContactConfusion = 25;
      draft.frictionWeights.delaySlaRisk = 35;
      draft.frictionWeights.reworkComplexity = 15;
      draft.operationalThresholds.stageDelayThreshold = 3;
      draft.operationalThresholds.inactivityThreshold = 4;
      return draft;
    },
  },
  {
    presetId: "document-completion-focus",
    name: "Document-completion focus",
    description: "Gives mandatory document completion and evidence effort more weight.",
    apply: (ruleSet: ScoringRuleSet): ScoringRuleSet => {
      const draft = cloneRuleSet(ruleSet);
      draft.readinessWeights.applicationIdentityComplete = 22;
      draft.readinessWeights.financialEvidenceComplete = 13;
      draft.readinessWeights.propertyValuationComplete = 10;
      draft.readinessWeights.mandatoryDocumentsComplete = 35;
      draft.readinessWeights.creditSettlementStagesComplete = 20;
      draft.frictionWeights.evidenceEffort = 40;
      draft.frictionWeights.customerContactConfusion = 25;
      draft.frictionWeights.delaySlaRisk = 20;
      draft.frictionWeights.reworkComplexity = 15;
      return draft;
    },
  },
] as const;

export function cloneRuleSet(ruleSet: ScoringRuleSet): ScoringRuleSet {
  return JSON.parse(JSON.stringify(ruleSet)) as ScoringRuleSet;
}

export function readinessWeightTotal(ruleSet: ScoringRuleSet) {
  return Object.values(ruleSet.readinessWeights).reduce((total, value) => total + value, 0);
}

export function frictionWeightTotal(ruleSet: ScoringRuleSet) {
  return Object.values(ruleSet.frictionWeights).reduce((total, value) => total + value, 0);
}

export function validateReadinessWeights(ruleSet: ScoringRuleSet) {
  return readinessWeightTotal(ruleSet) === 100;
}

export function validateFrictionWeights(ruleSet: ScoringRuleSet) {
  return frictionWeightTotal(ruleSet) === 100;
}

export function validateScoringWeights(ruleSet: ScoringRuleSet) {
  return validateReadinessWeights(ruleSet) && validateFrictionWeights(ruleSet);
}

export function validatePriorityWeights(weights: OperationalPriorityWeights) {
  return Math.abs(weights.frictionWeight + weights.readinessGapWeight - 1) < 0.0001;
}

export const severityMultipliers: Record<SeverityLabel, number> = {
  None: 0,
  Low: 0.25,
  Moderate: 0.5,
  High: 0.75,
  Critical: 1,
};

export function readinessLabelForRuleSetScore(score: number, ruleSet: ScoringRuleSet): ReadinessLabel {
  if (score >= ruleSet.scoreThresholds.readiness.settlementPreparationReady) {
    return "Settlement prep ready";
  }

  if (score >= ruleSet.scoreThresholds.readiness.lendingReviewReady) {
    return "Lending review ready";
  }

  if (score >= ruleSet.scoreThresholds.readiness.customerActionRequired) {
    return "Customer action required";
  }

  return "Not ready";
}

export function frictionLabelForRuleSetScore(score: number, ruleSet: ScoringRuleSet): FrictionLabel {
  if (score >= ruleSet.scoreThresholds.friction.atRiskOfAbandonment) {
    return "At risk of abandonment";
  }

  if (score >= ruleSet.scoreThresholds.friction.highFriction) {
    return "High friction";
  }

  if (score >= ruleSet.scoreThresholds.friction.moderateFriction) {
    return "Moderate friction";
  }

  return "Low friction";
}
