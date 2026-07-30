import {
  activeScoringRuleSet,
  cloneRuleSet,
  frictionWeightTotal,
  readinessWeightTotal,
  type FrictionWeights,
  type OperationalScoringThresholds,
  type ReadinessWeights,
  type ScoringRuleSet,
} from "@/lib/rules/scoring-rule-set";
import {
  filterRuleImpactRows,
  type RuleImpactFilter,
  type RuleImpactRow,
  type RuleImpactSimulation,
} from "@/lib/rules/rule-impact-simulator";

export const defaultRuleImpactFilter: RuleImpactFilter = "changed";
export const defaultRuleImpactLimit = 10;

export const readinessWeightControls = [
  {
    key: "applicationIdentityComplete",
    label: "Application and identity complete",
    explanation: "Core application details and identity/KYC completeness.",
  },
  {
    key: "financialEvidenceComplete",
    label: "Financial evidence complete",
    explanation: "Income and liability evidence readiness.",
  },
  {
    key: "propertyValuationComplete",
    label: "Property and valuation complete",
    explanation: "Valuation status and property evidence readiness.",
  },
  {
    key: "mandatoryDocumentsComplete",
    label: "Mandatory documents complete",
    explanation: "Required blocker evidence reviewed or non-blocking.",
  },
  {
    key: "creditSettlementStagesComplete",
    label: "Credit and settlement stages complete",
    explanation: "Operational stage progression toward handoff and settlement.",
  },
] as const satisfies Array<{
  key: keyof ReadinessWeights;
  label: string;
  explanation: string;
}>;

export const frictionWeightControls = [
  {
    key: "evidenceEffort",
    label: "Evidence effort",
    explanation: "Missing, rejected or repeatedly requested evidence.",
  },
  {
    key: "customerContactConfusion",
    label: "Customer contact and confusion",
    explanation: "Repeat contact, unresolved questions and high-friction support signals.",
  },
  {
    key: "delaySlaRisk",
    label: "Delay and SLA risk",
    explanation: "Stage dwell, inactivity, SLA risk and valuation delay.",
  },
  {
    key: "reworkComplexity",
    label: "Rework and application complexity",
    explanation: "Rejected evidence, repeated manual handling and complex application patterns.",
  },
] as const satisfies Array<{
  key: keyof FrictionWeights;
  label: string;
  explanation: string;
}>;

export const thresholdControls = [
  {
    key: "repeatContactThreshold",
    label: "Repeat-contact threshold",
    explanation: "Contact count at which unresolved questions escalate.",
  },
  {
    key: "stageDelayThreshold",
    label: "Stage-delay threshold",
    explanation: "Days in stage before delay/SLA risk increases.",
  },
  {
    key: "inactivityThreshold",
    label: "Inactivity threshold",
    explanation: "Days since activity before inactivity risk increases.",
  },
  {
    key: "rescueNowFrictionThreshold",
    label: "Rescue now friction threshold",
    explanation: "Friction score at which files move into Rescue now.",
  },
] as const satisfies Array<{
  key: keyof OperationalScoringThresholds;
  label: string;
  explanation: string;
}>;

export const componentSeverityGuidance = [
  {
    component: "Evidence effort",
    sourceInputs: [
      "Mandatory evidence missing",
      "Rejected evidence",
      "Repeated evidence requests",
      "Unclear document requirement",
    ],
    none: "No required evidence is outstanding or being handled.",
    low: "Required evidence exists and is reviewed, creating only baseline evidence effort.",
    moderate: "Evidence is requested, required or received but not yet fully resolved.",
    high: "Evidence has been rejected and needs resubmission.",
    critical: "A required blocker document is missing, requested or required.",
    rationale: "Evidence signals are consolidated so missing/rejected/requested evidence is not double-counted.",
  },
  {
    component: "Customer contact and confusion",
    sourceInputs: [
      "Contact count",
      "Unresolved question",
      "High-friction support note",
      "Overdue promised action",
    ],
    none: "No customer contact or confusion signal is present.",
    low: "Customer contact exists without an unresolved question.",
    moderate: "An unresolved question or high-friction note exists.",
    high: "Repeat contact and an unresolved question are present.",
    critical: "Repeat contact, unresolved question and high-friction/repeated follow-up signals are present together.",
    rationale: "Contact and confusion signals produce one severity, not multiple independent point additions.",
  },
  {
    component: "Delay and SLA risk",
    sourceInputs: [
      "Days in stage",
      "SLA status",
      "Days since activity",
      "Valuation delay",
    ],
    none: "No delay, inactivity, SLA or valuation-delay signal is present.",
    low: "Some time has elapsed but below delay thresholds.",
    moderate: "Stage age is approaching threshold, valuation is delayed, or another blocker explains the delay.",
    high: "Stage delay, inactivity or valuation delay exceeds threshold.",
    critical: "Stage delay and inactivity both exceed threshold without an evidence blocker, or SLA is breached.",
    rationale: "Delay and SLA facts contribute once through the highest applicable severity.",
  },
  {
    component: "Rework and application complexity",
    sourceInputs: [
      "Rejected document resubmission",
      "Multiple income types",
      "Joint-applicant complexity",
      "Repeated manual handling",
    ],
    none: "No rework or complexity signal is visible.",
    low: "Required evidence exists but there is no explicit rework signal.",
    moderate: "Repeated manual handling is visible.",
    high: "Rejected evidence requires rework.",
    critical: "Multiple severe rework/complexity signals are present.",
    rationale: "Complexity and rework are represented once, separately from evidence effort and customer confusion.",
  },
] as const;

export function createDraftRuleSet() {
  return {
    ...cloneRuleSet(activeScoringRuleSet),
    status: "draft" as const,
  };
}

export function ruleSetsMatch(left: ScoringRuleSet, right: ScoringRuleSet) {
  const leftComparable = cloneRuleSet(left);
  const rightComparable = cloneRuleSet(right);
  leftComparable.status = "active";
  rightComparable.status = "active";
  return JSON.stringify(leftComparable) === JSON.stringify(rightComparable);
}

export function draftMatchesActive(ruleSet: ScoringRuleSet) {
  return ruleSetsMatch(ruleSet, activeScoringRuleSet);
}

export function setReadinessWeight(
  ruleSet: ScoringRuleSet,
  key: keyof ReadinessWeights,
  value: number,
) {
  const next = cloneRuleSet(ruleSet);
  next.readinessWeights[key] = value;
  return next;
}

export function setFrictionWeight(
  ruleSet: ScoringRuleSet,
  key: keyof FrictionWeights,
  value: number,
) {
  const next = cloneRuleSet(ruleSet);
  next.frictionWeights[key] = value;
  return next;
}

export function setOperationalThreshold(
  ruleSet: ScoringRuleSet,
  key: keyof OperationalScoringThresholds,
  value: number,
) {
  const next = cloneRuleSet(ruleSet);
  next.operationalThresholds[key] = value;
  if (key === "rescueNowFrictionThreshold") {
    next.scoreThresholds.friction.atRiskOfAbandonment = value;
  }
  return next;
}

export function getWeightValidationMessage(ruleSet: ScoringRuleSet) {
  const readinessTotal = readinessWeightTotal(ruleSet);
  const frictionTotal = frictionWeightTotal(ruleSet);
  const messages = [];

  if (readinessTotal !== 100) {
    messages.push(`Readiness weights total ${readinessTotal}; they must total 100.`);
  }

  if (frictionTotal !== 100) {
    messages.push(`Friction weights total ${frictionTotal}; they must total 100.`);
  }

  return messages.join(" ");
}

export function canRunSimulation(ruleSet: ScoringRuleSet) {
  return readinessWeightTotal(ruleSet) === 100 && frictionWeightTotal(ruleSet) === 100;
}

export function getQueueChangeCount(simulation: RuleImpactSimulation) {
  return simulation.rows.filter((row) => row.currentQueue !== row.simulatedQueue).length;
}

export function getPrimaryRuleChange(row: RuleImpactRow) {
  return (
    row.rulesCausingChange
      .slice()
      .sort((left, right) => Math.abs(right.scoreDelta) - Math.abs(left.scoreDelta))[0] ?? null
  );
}

export function getDisplayRows({
  simulation,
  filter = defaultRuleImpactFilter,
  showAll = false,
}: {
  simulation: RuleImpactSimulation;
  filter?: RuleImpactFilter;
  showAll?: boolean;
}) {
  const sorted = filterRuleImpactRows(simulation.rows, filter).sort(
    (left, right) => Math.abs(right.priorityDelta) - Math.abs(left.priorityDelta),
  );

  return showAll ? sorted : sorted.slice(0, defaultRuleImpactLimit);
}
