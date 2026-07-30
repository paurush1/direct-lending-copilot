import type {
  DocumentStatus,
  FrictionLabel,
  OperationalStatus,
  ReadinessLabel,
} from "@/lib/types";
import {
  activeScoringRuleSet,
  frictionLabelForRuleSetScore,
  readinessLabelForRuleSetScore,
  severityMultipliers,
  validateFrictionWeights,
  validatePriorityWeights,
  validateReadinessWeights,
  type ScoringRuleSet,
  type SeverityLabel,
} from "@/lib/rules/scoring-rule-set";

export const readinessComponentMaximums = activeScoringRuleSet.readinessWeights;

export type ReadinessComponentId = keyof typeof readinessComponentMaximums;

export interface ScoringDocumentInput {
  documentType: string;
  documentName: string;
  status: DocumentStatus;
  required: boolean;
  blocker: boolean;
}

export interface ScoreEngineInput {
  coreApplicationComplete?: boolean;
  identityKycComplete?: boolean;
  incomeAndLiabilityEvidenceComplete?: boolean;
  valuationStatus?: string | null;
  mandatoryDocuments: ScoringDocumentInput[];
  creditAssessmentComplete?: boolean;
  settlementPreparationComplete?: boolean;
  customerContactCount?: number;
  unresolvedQuestionPresent?: boolean;
  daysInCurrentStage?: number;
  daysSinceLastCustomerActivity?: number;
  highFrictionSupportNotePresent?: boolean;
  unresolvedFollowUpCount?: number;
  rejectedDocumentPresent?: boolean;
  operationalStatus?: OperationalStatus;
}

export interface ScoreContribution {
  contributionId: string;
  name: string;
  inputValue: string;
  conditionEvaluated: string;
  points: number;
  maxPoints?: number;
  completionPercentage?: number;
  severity?: SeverityLabel;
  severityMultiplier?: number;
  evidenceUsed: string[];
  mattersNotEvaluated: string[];
  rationale: string;
  sourceType: "Application input" | "Document evidence" | "Support signal" | "Lifecycle signal" | "Third-party signal";
  humanReviewRequired: boolean;
  result: "met" | "not_met" | "not_evaluated";
}

export interface ScoreRuleTrace {
  ruleId: string;
  ruleName: string;
  inputValue: string;
  conditionEvaluated: string;
  result: "met" | "not_met" | "not_evaluated";
  contributionType: "readiness" | "friction" | "queue";
  contribution: string;
  rationale: string;
  resultingAction: string;
}

export interface ScoreEngineResult {
  readinessScore: number;
  readinessLabel: ReadinessLabel;
  frictionScore: number;
  frictionLabel: FrictionLabel;
  operationalPriorityIndex: number;
  operationalPriorityBand: "Low" | "Medium" | "High" | "Critical";
  recommendedQueue: string;
  operatingQueue: string;
  operationalStatus: OperationalStatus;
  recommendedAction: string;
  readinessContributions: ScoreContribution[];
  frictionContributions: ScoreContribution[];
  rulesTriggered: ScoreRuleTrace[];
  triggeredRules: ScoreRuleTrace[];
  mattersNotEvaluated: ScoreContribution[];
}

function clampScore(score: number) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function roundContribution(score: number) {
  return Math.round(score * 100) / 100;
}

export function readinessLabelForScore(score: number): ReadinessLabel {
  return readinessLabelForRuleSetScore(score, activeScoringRuleSet);
}

export function frictionLabelForScore(score: number): FrictionLabel {
  return frictionLabelForRuleSetScore(score, activeScoringRuleSet);
}

function readinessContribution({
  contributionId,
  name,
  maxPoints,
  completionPercentage,
  inputValue,
  conditionEvaluated,
  evidenceUsed,
  rationale,
  sourceType,
  mattersNotEvaluated = [],
}: {
  contributionId: string;
  name: string;
  maxPoints: number;
  completionPercentage: number;
  inputValue: string;
  conditionEvaluated: string;
  evidenceUsed: string[];
  rationale: string;
  sourceType: ScoreContribution["sourceType"];
  mattersNotEvaluated?: string[];
}): ScoreContribution {
  const points = roundContribution(maxPoints * completionPercentage);

  return {
    contributionId,
    name,
    inputValue,
    conditionEvaluated,
    points,
    maxPoints,
    completionPercentage,
    evidenceUsed,
    mattersNotEvaluated,
    rationale,
    sourceType,
    humanReviewRequired: true,
    result:
      mattersNotEvaluated.length > 0
        ? "not_evaluated"
        : completionPercentage >= 1
          ? "met"
          : "not_met",
  };
}

function evaluateApplicationIdentity(input: ScoreEngineInput, ruleSet: ScoringRuleSet) {
  const coreComplete = input.coreApplicationComplete;
  const identityComplete = input.identityKycComplete;
  const evaluated = coreComplete !== undefined && identityComplete !== undefined;
  const completionPercentage = evaluated && coreComplete && identityComplete ? 1 : 0;

  return readinessContribution({
    contributionId: "READINESS-APP-IDENTITY",
    name: "Application and identity complete",
    maxPoints: ruleSet.readinessWeights.applicationIdentityComplete,
    completionPercentage,
    inputValue: `Application ${coreComplete ? "complete" : "incomplete"}; identity ${identityComplete ? "complete" : "incomplete"}`,
    conditionEvaluated: "Core application details and identity/KYC are complete.",
    evidenceUsed: [
      `Core application complete: ${String(coreComplete)}`,
      `Identity/KYC complete: ${String(identityComplete)}`,
    ],
    mattersNotEvaluated: evaluated ? [] : ["Application or identity completeness input missing."],
    rationale: completionPercentage === 1
      ? "Application and identity inputs are complete enough for operational triage."
      : "Application or identity information is incomplete.",
    sourceType: "Application input",
  });
}

function evaluateFinancialEvidence(input: ScoreEngineInput, ruleSet: ScoringRuleSet) {
  const value = input.incomeAndLiabilityEvidenceComplete;

  return readinessContribution({
    contributionId: "READINESS-FINANCIAL-EVIDENCE",
    name: "Financial evidence complete",
    maxPoints: ruleSet.readinessWeights.financialEvidenceComplete,
    completionPercentage: value ? 1 : 0,
    inputValue: value === undefined ? "Not supplied" : value ? "Complete" : "Incomplete",
    conditionEvaluated: "Income and liability evidence is complete.",
    evidenceUsed: [`Income/liability evidence complete: ${String(value)}`],
    mattersNotEvaluated: value === undefined ? ["Financial evidence completeness input missing."] : [],
    rationale: value
      ? "Financial evidence is complete enough for customer-operations handoff."
      : "Financial evidence remains incomplete.",
    sourceType: "Document evidence",
  });
}

function evaluateValuation(valuationStatus: string | null | undefined, ruleSet: ScoringRuleSet) {
  const reviewed = valuationStatus === "Reviewed" || valuationStatus === "Not required";

  return readinessContribution({
    contributionId: "READINESS-VALUATION",
    name: "Property and valuation complete",
    maxPoints: ruleSet.readinessWeights.propertyValuationComplete,
    completionPercentage: reviewed ? 1 : 0,
    inputValue: valuationStatus ?? "Not supplied",
    conditionEvaluated: "Valuation is Reviewed or Not required.",
    evidenceUsed: [`Valuation status: ${valuationStatus ?? "Not supplied"}`],
    mattersNotEvaluated: valuationStatus ? [] : ["Valuation status input missing."],
    rationale: reviewed
      ? "Valuation status does not block operational handoff."
      : "Valuation uncertainty remains a readiness blocker.",
    sourceType: "Third-party signal",
  });
}

function evaluateMandatoryDocuments(
  documents: ScoringDocumentInput[],
  ruleSet: ScoringRuleSet,
) {
  const requiredDocuments = documents.filter(
    (document) => document.required && document.status !== "Not applicable",
  );
  const openBlockers = requiredDocuments.filter(
    (document) =>
      document.blocker &&
      ["Missing", "Rejected", "Requested", "Required"].includes(document.status),
  );
  const reviewedRequired = requiredDocuments.filter((document) => document.status === "Reviewed");
  const rejectedDocuments = requiredDocuments.filter((document) => document.status === "Rejected");
  let completionPercentage = 0;
  let rationale = "Required blocker documents remain open.";

  if (requiredDocuments.length === 0) {
    return readinessContribution({
      contributionId: "READINESS-DOCS",
      name: "Mandatory documents complete",
      maxPoints: ruleSet.readinessWeights.mandatoryDocumentsComplete,
      completionPercentage: 0,
      inputValue: "No required documents supplied",
      conditionEvaluated: "At least one required document exists.",
      evidenceUsed: [],
      mattersNotEvaluated: ["Required document inputs are missing."],
      rationale: "Required document inputs are missing, so the document component is not evaluated.",
      sourceType: "Document evidence",
    });
  }

  if (openBlockers.length === 0 && rejectedDocuments.length === 0) {
    completionPercentage = 1;
    rationale = "All required blocker documents are reviewed or non-blocking.";
  } else if (reviewedRequired.length > 0) {
    completionPercentage = 0.4;
    rationale = "Some required evidence is reviewed, but another blocker remains open.";
  } else if (openBlockers.length === 1 && requiredDocuments.length === 1) {
    completionPercentage = 4 / 30;
    rationale = "One principal blocker document is still missing.";
  }

  return readinessContribution({
    contributionId: "READINESS-DOCS",
    name: "Mandatory documents complete",
    maxPoints: ruleSet.readinessWeights.mandatoryDocumentsComplete,
    completionPercentage,
    inputValue: requiredDocuments
      .map((document) => `${document.documentName}: ${document.status}`)
      .join("; "),
    conditionEvaluated: `${openBlockers.length} required blocker document(s) open; ${reviewedRequired.length} reviewed.`,
    evidenceUsed: requiredDocuments.map((document) => `${document.documentName}: ${document.status}`),
    rationale,
    sourceType: "Document evidence",
  });
}

function evaluateCreditSettlement(input: ScoreEngineInput, ruleSet: ScoringRuleSet) {
  const creditComplete = Boolean(input.creditAssessmentComplete);
  const settlementComplete = Boolean(input.settlementPreparationComplete);
  const completionPercentage = settlementComplete ? 1 : creditComplete ? 0.5 : 0;

  return readinessContribution({
    contributionId: "READINESS-CREDIT-SETTLEMENT",
    name: "Credit and settlement stages complete",
    maxPoints: ruleSet.readinessWeights.creditSettlementStagesComplete,
    completionPercentage,
    inputValue: `Credit ${creditComplete ? "complete" : "not complete"}; settlement ${settlementComplete ? "complete" : "not complete"}`,
    conditionEvaluated: "Credit assessment and settlement preparation stage completion are available.",
    evidenceUsed: [
      `Credit assessment complete: ${String(input.creditAssessmentComplete ?? false)}`,
      `Settlement preparation complete: ${String(input.settlementPreparationComplete ?? false)}`,
    ],
    rationale: settlementComplete
      ? "Settlement preparation is complete."
      : creditComplete
        ? "Credit assessment is complete; settlement preparation remains outstanding."
        : "Credit and settlement stage completion is not explicitly complete.",
    sourceType: "Application input",
  });
}

function hasCriticalDocumentGap(input: ScoreEngineInput) {
  return input.mandatoryDocuments.some(
    (document) =>
      document.blocker &&
      ["Missing", "Requested", "Required"].includes(document.status),
  );
}

function hasRejectedDocument(input: ScoreEngineInput) {
  return (
    input.rejectedDocumentPresent ??
    input.mandatoryDocuments.some((document) => document.status === "Rejected")
  );
}

function requiredDocuments(input: ScoreEngineInput) {
  return input.mandatoryDocuments.filter(
    (document) => document.required && document.status !== "Not applicable",
  );
}

function severityContribution({
  contributionId,
  name,
  weight,
  severity,
  inputValue,
  conditionEvaluated,
  evidenceUsed,
  rationale,
  sourceType,
}: {
  contributionId: string;
  name: string;
  weight: number;
  severity: SeverityLabel;
  inputValue: string;
  conditionEvaluated: string;
  evidenceUsed: string[];
  rationale: string;
  sourceType: ScoreContribution["sourceType"];
}): ScoreContribution {
  const severityMultiplier = severityMultipliers[severity];

  return {
    contributionId,
    name,
    inputValue,
    conditionEvaluated,
    points: roundContribution(weight * severityMultiplier),
    maxPoints: weight,
    severity,
    severityMultiplier,
    evidenceUsed,
    mattersNotEvaluated: [],
    rationale,
    sourceType,
    humanReviewRequired: true,
    result: severity === "None" ? "not_met" : "met",
  };
}

function evaluateEvidenceEffort(input: ScoreEngineInput, ruleSet: ScoringRuleSet): ScoreContribution {
  const criticalGap = hasCriticalDocumentGap(input);
  const rejected = hasRejectedDocument(input);
  const docs = requiredDocuments(input);
  const receivedOrRequested = docs.some((document) =>
    ["Requested", "Required", "Received"].includes(document.status),
  );
  const severity: SeverityLabel = criticalGap
    ? "Critical"
    : rejected
      ? "High"
      : receivedOrRequested
        ? "Moderate"
        : docs.length > 0
          ? "Low"
          : "None";

  return severityContribution({
    contributionId: "FRICTION-EVIDENCE-EFFORT",
    name: "Evidence effort",
    weight: ruleSet.frictionWeights.evidenceEffort,
    severity,
    inputValue: docs.map((document) => `${document.documentName}: ${document.status}`).join("; ") || "No required evidence",
    conditionEvaluated: "Mandatory evidence missing, rejected evidence, repeated requests and document ambiguity determine one evidence-effort severity.",
    evidenceUsed: [
      `Critical blocker present: ${String(criticalGap)}`,
      `Rejected evidence present: ${String(rejected)}`,
      `Required document count: ${docs.length}`,
    ],
    rationale: "Evidence signals are consolidated into one component so missing/rejected/requested evidence is not double-counted.",
    sourceType: "Document evidence",
  });
}

function evaluateContactConfusion(input: ScoreEngineInput, ruleSet: ScoringRuleSet): ScoreContribution {
  const contactCount = input.customerContactCount ?? 0;
  const unresolved = Boolean(input.unresolvedQuestionPresent);
  const highFriction = Boolean(input.highFrictionSupportNotePresent);
  const unresolvedFollowUps = input.unresolvedFollowUpCount ?? 0;
  const repeatThreshold = ruleSet.operationalThresholds.repeatContactThreshold;
  const severity: SeverityLabel =
    contactCount >= repeatThreshold && unresolved && (highFriction || unresolvedFollowUps >= 2)
      ? "Critical"
      : contactCount >= repeatThreshold && unresolved
        ? "High"
        : unresolved || highFriction
          ? "Moderate"
          : contactCount > 0
            ? "Low"
            : "None";

  return severityContribution({
    contributionId: "FRICTION-CONTACT-CONFUSION",
    name: "Customer contact and confusion",
    weight: ruleSet.frictionWeights.customerContactConfusion,
    severity,
    inputValue: `${contactCount} contact(s), unresolved question ${unresolved ? "present" : "absent"}, high-friction note ${highFriction ? "present" : "absent"}`,
    conditionEvaluated: `Contact count, unresolved questions, high-friction support notes and promised-action follow-ups are consolidated against a repeat-contact threshold of ${repeatThreshold}.`,
    evidenceUsed: [
      `${contactCount} contact(s)`,
      `Unresolved question: ${String(unresolved)}`,
      `High-friction support note: ${String(highFriction)}`,
      `Unresolved follow-ups: ${unresolvedFollowUps}`,
    ],
    rationale: "Customer contact and confusion signals contribute once through a single severity.",
    sourceType: "Support signal",
  });
}

function evaluateDelaySla(input: ScoreEngineInput, ruleSet: ScoringRuleSet): ScoreContribution {
  const daysInCurrentStage = input.daysInCurrentStage ?? 0;
  const daysSinceActivity = input.daysSinceLastCustomerActivity ?? 0;
  const stageThreshold = ruleSet.operationalThresholds.stageDelayThreshold;
  const inactivityThreshold = ruleSet.operationalThresholds.inactivityThreshold;
  const valuationDelay =
    Boolean(input.valuationStatus) &&
    !["Reviewed", "Not required"].includes(String(input.valuationStatus));
  const criticalGap = hasCriticalDocumentGap(input);
  const severity: SeverityLabel =
    (daysInCurrentStage >= stageThreshold && daysSinceActivity >= inactivityThreshold && !criticalGap) ||
    input.operationalStatus === "SLA breached"
      ? "Critical"
      : (daysInCurrentStage >= stageThreshold || daysSinceActivity >= inactivityThreshold || valuationDelay) && !criticalGap
        ? "High"
        : daysInCurrentStage >= Math.max(1, stageThreshold - 2) || valuationDelay
          ? "Moderate"
          : daysInCurrentStage > 0 || daysSinceActivity > 0
            ? "Low"
            : "None";

  return severityContribution({
    contributionId: "FRICTION-DELAY-SLA",
    name: "Delay and SLA risk",
    weight: ruleSet.frictionWeights.delaySlaRisk,
    severity,
    inputValue: `${daysInCurrentStage} day(s) in stage; ${daysSinceActivity} day(s) since activity; valuation ${input.valuationStatus ?? "not supplied"}`,
    conditionEvaluated: `Days in stage, SLA status, inactivity and valuation delay are consolidated using stage-delay threshold ${stageThreshold} and inactivity threshold ${inactivityThreshold}.`,
    evidenceUsed: [
      `${daysInCurrentStage} day(s) in current stage`,
      `${daysSinceActivity} day(s) since customer activity`,
      `Valuation delay: ${String(valuationDelay)}`,
      `Operational status: ${input.operationalStatus ?? "Not supplied"}`,
    ],
    rationale: "Delay/SLA signals contribute once through the highest applicable delay severity.",
    sourceType: "Lifecycle signal",
  });
}

function evaluateReworkComplexity(input: ScoreEngineInput, ruleSet: ScoringRuleSet): ScoreContribution {
  const rejected = hasRejectedDocument(input);
  const unresolvedFollowUps = input.unresolvedFollowUpCount ?? 0;
  const docs = requiredDocuments(input);
  const severity: SeverityLabel = rejected
    ? "High"
    : unresolvedFollowUps >= 3
      ? "Moderate"
      : docs.length > 0
        ? "Low"
        : "None";

  return severityContribution({
    contributionId: "FRICTION-REWORK-COMPLEXITY",
    name: "Rework and application complexity",
    weight: ruleSet.frictionWeights.reworkComplexity,
    severity,
    inputValue: `Rejected evidence ${rejected ? "present" : "absent"}; unresolved follow-ups ${unresolvedFollowUps}; required document count ${docs.length}`,
    conditionEvaluated: "Rejected-document rework, income/application complexity and repeated manual handling determine one rework severity.",
    evidenceUsed: [
      `Rejected document present: ${String(rejected)}`,
      `Unresolved follow-ups: ${unresolvedFollowUps}`,
      `Required document count: ${docs.length}`,
    ],
    rationale: "Rework and complexity signals are consolidated so one operational issue does not create multiple separate friction additions.",
    sourceType: "Application input",
  });
}

function recommendedActionFor({
  readinessScore,
  frictionScore,
  input,
  ruleSet,
}: {
  readinessScore: number;
  frictionScore: number;
  input: ScoreEngineInput;
  ruleSet: ScoringRuleSet;
}) {
  const criticalGap = hasCriticalDocumentGap(input) || hasRejectedDocument(input);
  const repeatContact =
    (input.customerContactCount ?? 0) >= ruleSet.operationalThresholds.repeatContactThreshold &&
    input.unresolvedQuestionPresent;

  if (
    readinessScore >= ruleSet.scoreThresholds.readiness.lendingReviewReady &&
    frictionScore < ruleSet.operationalThresholds.rescueNowFrictionThreshold &&
    !criticalGap
  ) {
    return "Prepare the file for lending review handoff.";
  }

  if (repeatContact && !criticalGap) {
    return "Specialist callback today to resolve the repeated customer question.";
  }

  if (repeatContact && readinessScore >= ruleSet.scoreThresholds.readiness.lendingReviewReady) {
    return "Specialist callback today to resolve the repeated customer question.";
  }

  if (criticalGap && frictionScore >= ruleSet.operationalThresholds.rescueNowFrictionThreshold) {
    return "Request the outstanding blocker document and offer specialist support.";
  }

  if (criticalGap) {
    return "Request the outstanding blocker document with clear customer guidance.";
  }

  return "Continue monitoring the application and confirm the next operational step.";
}

function queueFor({
  readinessScore,
  frictionScore,
  input,
  ruleSet,
}: {
  readinessScore: number;
  frictionScore: number;
  input: ScoreEngineInput;
  ruleSet: ScoringRuleSet;
}) {
  const criticalGap = hasCriticalDocumentGap(input) || hasRejectedDocument(input);
  const valuationPending =
    input.valuationStatus && !["Reviewed", "Not required"].includes(input.valuationStatus);
  const repeatContact =
    (input.customerContactCount ?? 0) >= ruleSet.operationalThresholds.repeatContactThreshold &&
    input.unresolvedQuestionPresent;

  if (
    readinessScore >= ruleSet.scoreThresholds.readiness.lendingReviewReady &&
    !criticalGap &&
    !valuationPending
  ) {
    return "Ready for lending review";
  }

  if (repeatContact && !criticalGap) {
    return "Human intervention today";
  }

  if (repeatContact && readinessScore >= ruleSet.scoreThresholds.readiness.lendingReviewReady) {
    return "Human intervention today";
  }

  if (frictionScore >= ruleSet.operationalThresholds.rescueNowFrictionThreshold) {
    return "Rescue now";
  }

  if (valuationPending) {
    return "Valuation pending";
  }

  return criticalGap ? "Documents pending" : "All active applications";
}

function operationalPriorityBandFor(index: number): ScoreEngineResult["operationalPriorityBand"] {
  if (index >= 75) {
    return "Critical";
  }

  if (index >= 55) {
    return "High";
  }

  if (index >= 30) {
    return "Medium";
  }

  return "Low";
}

export function evaluateScoringEngine(
  input: ScoreEngineInput,
  ruleSet: ScoringRuleSet = activeScoringRuleSet,
): ScoreEngineResult {
  if (!validateReadinessWeights(ruleSet)) {
    throw new Error("Readiness component weights must total 100.");
  }

  if (!validateFrictionWeights(ruleSet)) {
    throw new Error("Friction component weights must total 100.");
  }

  if (!validatePriorityWeights(ruleSet.operationalPriorityWeights)) {
    throw new Error("Operational priority weights must total 1.");
  }

  const readinessContributions: ScoreContribution[] = [
    evaluateApplicationIdentity(input, ruleSet),
    evaluateFinancialEvidence(input, ruleSet),
    evaluateValuation(input.valuationStatus, ruleSet),
    evaluateMandatoryDocuments(input.mandatoryDocuments, ruleSet),
    evaluateCreditSettlement(input, ruleSet),
  ];
  const readinessScore = clampScore(
    readinessContributions.reduce((total, contribution) => total + contribution.points, 0),
  );
  const readinessLabel = readinessLabelForRuleSetScore(readinessScore, ruleSet);
  const frictionContributions = [
    evaluateEvidenceEffort(input, ruleSet),
    evaluateContactConfusion(input, ruleSet),
    evaluateDelaySla(input, ruleSet),
    evaluateReworkComplexity(input, ruleSet),
  ];
  const frictionScore = clampScore(
    frictionContributions.reduce((total, contribution) => total + contribution.points, 0),
  );
  const frictionLabel = frictionLabelForRuleSetScore(frictionScore, ruleSet);
  const operationalPriorityIndex = clampScore(
    ruleSet.operationalPriorityWeights.frictionWeight * frictionScore +
      ruleSet.operationalPriorityWeights.readinessGapWeight * (100 - readinessScore),
  );
  const operationalPriorityBand = operationalPriorityBandFor(operationalPriorityIndex);
  const operatingQueue = queueFor({ readinessScore, frictionScore, input, ruleSet });
  const operationalStatus: OperationalStatus =
    operatingQueue === "Ready for lending review"
      ? "Ready for review"
      : operatingQueue === "Valuation pending"
        ? "Third-party action required"
        : "Customer action required";
  const recommendedAction = recommendedActionFor({ readinessScore, frictionScore, input, ruleSet });
  const rulesTriggered: ScoreRuleTrace[] = [
    ...readinessContributions.map((contribution) => ({
      ruleId: contribution.contributionId,
      ruleName: contribution.name,
      inputValue: contribution.inputValue,
      conditionEvaluated: contribution.conditionEvaluated,
      result: contribution.result,
      contributionType: "readiness" as const,
      contribution: `${contribution.points} of ${contribution.maxPoints ?? 0} readiness point(s) awarded; ${Math.round((contribution.completionPercentage ?? 0) * 100)}% complete.`,
      rationale: contribution.rationale,
      resultingAction: recommendedAction,
    })),
    ...frictionContributions.map((contribution) => ({
      ruleId: contribution.contributionId,
      ruleName: contribution.name,
      inputValue: contribution.inputValue,
      conditionEvaluated: contribution.conditionEvaluated,
      result: contribution.result,
      contributionType: "friction" as const,
      contribution: `${contribution.maxPoints ?? 0} weight × ${Math.round((contribution.severityMultiplier ?? 0) * 100)}% ${contribution.severity ?? "None"} severity = ${contribution.points} friction point(s).`,
      rationale: contribution.rationale,
      resultingAction: recommendedAction,
    })),
    {
      ruleId: "QUEUE-001",
      ruleName: "Workflow queue selection",
      inputValue: `${readinessScore}% readiness, ${frictionScore} friction, ${operationalPriorityIndex} priority index`,
      conditionEvaluated: "Readiness, friction, document gap and repeat-contact thresholds are applied.",
      result: "met",
      contributionType: "queue",
      contribution: `Queue set to ${operatingQueue}; priority band ${operationalPriorityBand}; status set to ${operationalStatus}.`,
      rationale: "Queue movement is operational prioritisation only and does not approve or decline credit.",
      resultingAction: recommendedAction,
    },
  ];
  const mattersNotEvaluated = [
    ...readinessContributions,
    ...frictionContributions,
  ].filter((contribution) => contribution.result === "not_evaluated");

  return {
    readinessScore,
    readinessLabel,
    frictionScore,
    frictionLabel,
    operationalPriorityIndex,
    operationalPriorityBand,
    recommendedQueue: operatingQueue,
    operatingQueue,
    operationalStatus,
    recommendedAction,
    readinessContributions,
    frictionContributions,
    rulesTriggered,
    triggeredRules: rulesTriggered,
    mattersNotEvaluated,
  };
}
