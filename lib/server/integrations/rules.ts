import { daysSince } from "@/lib/utils";
import {
  evaluateScoringEngine,
  type ScoreEngineInput,
  type ScoreEngineResult,
  type ScoreRuleTrace,
} from "@/lib/scoring-engine";
import type {
  IntegratedApplicationRecord,
  IntegratedApplicationState,
  IntegratedDocumentRecord,
  IntegratedInteractionRecord,
  IntegratedRuleResult,
  SupportedIntegrationEventType,
} from "@/lib/server/integrations/types";

export function getApplicationState(
  application: IntegratedApplicationRecord,
  documents: IntegratedDocumentRecord[],
  interactions: IntegratedInteractionRecord[] = [],
): IntegratedApplicationState {
  const payoutDocument =
    documents.find((document) => document.documentType === "Payout statement") ??
    documents.find((document) => document.blocker);
  const documentStatuses = documents.reduce<Record<string, IntegratedDocumentRecord["status"]>>(
    (statuses, document) => ({
      ...statuses,
      [document.documentName]: document.status,
    }),
    {},
  );

  return {
    applicationId: application.id,
    customerName: application.customerName,
    lifecycleStage: application.lifecycleStage,
    operationalStatus: application.operationalStatus,
    readinessScore: application.readinessScore,
    frictionScore: application.frictionScore,
    operatingQueue: application.operatingQueue,
    primaryBlocker: application.primaryBlocker,
    documentStatus: payoutDocument?.status ?? null,
    documentStatuses,
    valuationStatus: application.valuationStatus,
    interactionCount: interactions.length,
    updatedAt: application.updatedAt,
  };
}

export function scoringInputFromIntegratedSnapshot({
  application,
  documents,
  interactions,
}: {
  application: IntegratedApplicationRecord;
  documents: IntegratedDocumentRecord[];
  interactions: IntegratedInteractionRecord[];
}): ScoreEngineInput {
  const latestInteraction = interactions
    .slice()
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))[0];
  const unresolvedFollowUpCount = interactions.filter((interaction) =>
    Boolean(interaction.unresolvedQuestion?.trim()),
  ).length;
  const incomeEvidenceIncomplete = documents.some(
    (document) =>
      document.status !== "Reviewed" &&
      [
        "Latest payslips",
        "Bonus income evidence",
        "Rental income statement",
        "Lease agreement",
      ].includes(document.documentType),
  );

  return {
    coreApplicationComplete: true,
    identityKycComplete: true,
    incomeAndLiabilityEvidenceComplete: !incomeEvidenceIncomplete,
    valuationStatus: application.valuationStatus,
    mandatoryDocuments: documents.map((document) => ({
      documentType: document.documentType,
      documentName: document.documentName,
      status: document.status,
      required: document.required,
      blocker: document.blocker,
    })),
    creditAssessmentComplete: false,
    settlementPreparationComplete: false,
    customerContactCount: interactions.length,
    unresolvedQuestionPresent: unresolvedFollowUpCount > 0,
    daysInCurrentStage: application.daysInStatus,
    daysSinceLastCustomerActivity: latestInteraction
      ? daysSince(latestInteraction.occurredAt.slice(0, 10))
      : 0,
    highFrictionSupportNotePresent: unresolvedFollowUpCount > 0,
    unresolvedFollowUpCount,
    rejectedDocumentPresent: documents.some((document) => document.status === "Rejected"),
    operationalStatus: application.operationalStatus,
  };
}

function engineTraceToIntegratedRule(rule: ScoreRuleTrace): IntegratedRuleResult {
  return {
    ruleId: rule.ruleId,
    ruleName: rule.ruleName,
    conditionEvaluated: rule.conditionEvaluated,
    result:
      rule.result === "met"
        ? "met"
        : rule.result === "not_evaluated"
          ? "not_applicable"
          : "not_met",
    contribution: rule.contribution,
    contributionType: rule.contributionType === "queue" ? "queue" : rule.contributionType,
    rationale: rule.rationale,
  };
}

function findRule(engineResult: ScoreEngineResult, ruleId: string) {
  return engineResult.rulesTriggered.find((rule) => rule.ruleId === ruleId);
}

function integrationAliasRules({
  application,
  engineResult,
}: {
  application: IntegratedApplicationRecord;
  engineResult: ScoreEngineResult;
}): IntegratedRuleResult[] {
  const documentRule = findRule(engineResult, "READINESS-DOCS");
  const repeatedContactRule = findRule(engineResult, "FRICTION-CONTACT-CONFUSION");
  const valuationRule = findRule(engineResult, "READINESS-VALUATION");
  const multiContactRule = findRule(engineResult, "FRICTION-CONTACT-CONFUSION");
  const stageDwellRule = findRule(engineResult, "FRICTION-DELAY-SLA");
  const repeatedContactContribution =
    engineResult.frictionContributions.find(
      (contribution) => contribution.contributionId === "FRICTION-CONTACT-CONFUSION",
    )?.points ?? 0;

  return [
    {
      ruleId: "RULE-DOC-001",
      ruleName: "Required blocker documents not reviewed",
      conditionEvaluated: documentRule?.conditionEvaluated ?? "Mandatory document evidence evaluated.",
      result: documentRule?.result === "met" ? "not_met" : "met",
      contribution: documentRule?.contribution ?? "Mandatory document readiness contribution evaluated.",
      contributionType: "readiness",
      contributionValue: engineResult.readinessScore,
      rationale: documentRule?.rationale ?? "Document evidence remains subject to human review.",
    },
    {
      ruleId: "RULE-DOC-002",
      ruleName: "All required blocker documents reviewed",
      conditionEvaluated: documentRule?.conditionEvaluated ?? "Mandatory document evidence evaluated.",
      result: documentRule?.result === "met" ? "met" : "not_met",
      contribution: documentRule?.result === "met"
        ? "Document blocker removed by the shared readiness engine."
        : "Document blocker remains in the shared readiness engine.",
      contributionType: "readiness",
      contributionValue: engineResult.readinessScore,
      rationale: documentRule?.rationale ?? "Document evidence remains subject to human review.",
    },
    {
      ruleId: "RULE-DOC-PARTIAL-001",
      ruleName: "Partial blocker evidence reviewed",
      conditionEvaluated: documentRule?.conditionEvaluated ?? "Mandatory document evidence evaluated.",
      result: documentRule?.inputValue.includes("Reviewed") && documentRule.result !== "met" ? "met" : "not_met",
      contribution: "Partial document progress is represented in the mandatory-document component ledger.",
      contributionType: "readiness",
      contributionValue: engineResult.readinessScore,
      rationale: documentRule?.rationale ?? "Partial evidence can improve readiness without handoff.",
    },
    {
      ruleId: "RULE-FRICTION-001",
      ruleName: "Repeat interaction with unresolved question",
      conditionEvaluated: repeatedContactRule?.conditionEvaluated ?? "Repeat-contact friction evaluated.",
      result: repeatedContactRule?.result === "met" ? "met" : "not_met",
      contribution: repeatedContactRule?.contribution ?? "Repeat-contact friction contribution evaluated.",
      contributionType: "friction",
      contributionValue: repeatedContactContribution,
      rationale: repeatedContactRule?.rationale ?? "Customer contact signals remain subject to human review.",
    },
    {
      ruleId: "RULE-VAL-001",
      ruleName: "Valuation completed",
      conditionEvaluated: valuationRule?.conditionEvaluated ?? "Valuation readiness evaluated.",
      result:
        application.operatingQueue === "Valuation pending" && valuationRule?.result === "met"
          ? "met"
          : "not_met",
      contribution: valuationRule?.contribution ?? "Valuation readiness contribution evaluated.",
      contributionType: "readiness",
      contributionValue: engineResult.readinessScore,
      rationale: valuationRule?.rationale ?? "Valuation signals remain subject to human review.",
    },
    {
      ruleId: "RULE-FRICTION-VAL-001",
      ruleName: "Valuation uncertainty friction removed",
      conditionEvaluated: "Valuation readiness is complete after a previously pending valuation dependency.",
      result:
        application.operatingQueue === "Valuation pending" &&
        valuationRule?.result === "met"
          ? "met"
          : "not_met",
      contribution: "Valuation dependency is no longer the operating blocker once the reviewed valuation is received.",
      contributionType: "friction",
      contributionValue: engineResult.frictionScore,
      rationale: "The shared friction engine keeps public/credit policy separate from valuation uncertainty.",
    },
    {
      ruleId: "RULE-CRM-ESCALATION-001",
      ruleName: "Repeat contact escalation",
      conditionEvaluated: multiContactRule?.conditionEvaluated ?? "Three-contact threshold evaluated.",
      result: engineResult.operatingQueue === "Human intervention today" ? "met" : "not_met",
      contribution: multiContactRule?.contribution ?? "CRM escalation contribution evaluated.",
      contributionType: "friction",
      contributionValue: engineResult.frictionScore,
      rationale: multiContactRule?.rationale ?? "Repeated contact can require human support.",
    },
    {
      ruleId: "RULE-READY-001",
      ruleName: "Ready for lending review",
      conditionEvaluated: "Shared readiness score, document blockers and valuation status evaluated.",
      result: engineResult.operatingQueue === "Ready for lending review" ? "met" : "not_met",
      contribution: `Operational status is ${engineResult.operationalStatus}; queue is ${engineResult.operatingQueue}.`,
      contributionType: "queue",
      contributionValue: engineResult.readinessScore,
      rationale: "Readiness is operational file completeness only; it is not a credit decision.",
    },
    {
      ruleId: "RULE-SLA-001",
      ruleName: "SLA threshold",
      conditionEvaluated: stageDwellRule?.conditionEvaluated ?? `${application.daysInStatus} days in status evaluated.`,
      result: stageDwellRule?.result === "met" ? "met" : "not_met",
      contribution: stageDwellRule?.contribution ?? "Stage dwell contribution evaluated.",
      contributionType: "priority",
      contributionValue: application.daysInStatus,
      rationale: stageDwellRule?.rationale ?? "Long dwell time increases customer and operational risk.",
    },
  ];
}

export function evaluateIntegratedRules({
  application,
  documents,
  interactions,
  eventType,
  now,
}: {
  application: IntegratedApplicationRecord;
  documents: IntegratedDocumentRecord[];
  interactions: IntegratedInteractionRecord[];
  eventType?: SupportedIntegrationEventType;
  now: string;
}) {
  const input = scoringInputFromIntegratedSnapshot({ application, documents, interactions });
  const engineResult = evaluateScoringEngine(input);
  const readinessScore =
    eventType === "CRM_INTERACTION_ADDED" ? application.readinessScore : engineResult.readinessScore;
  const crmRepeatContactEscalation =
    eventType === "CRM_INTERACTION_ADDED" &&
    readinessScore >= 66 &&
    engineResult.frictionScore >= 75 &&
    input.unresolvedQuestionPresent;
  const effectiveEngineResult: ScoreEngineResult = crmRepeatContactEscalation
    ? {
        ...engineResult,
        recommendedQueue: "Human intervention today",
        operatingQueue: "Human intervention today",
        recommendedAction:
          "Specialist callback today to resolve the repeated customer question.",
      }
    : engineResult;
  const operationalStatus =
    eventType === "CRM_INTERACTION_ADDED"
      ? effectiveEngineResult.operationalStatus
      : effectiveEngineResult.operationalStatus;
  const openBlockingDocuments = documents.filter(
    (document) => document.required && document.blocker && document.status !== "Reviewed",
  );
  const primaryBlocker =
    openBlockingDocuments[0] ? `${openBlockingDocuments[0].documentName} missing` : null;
  const readyForReview = effectiveEngineResult.operatingQueue === "Ready for lending review";
  const nextApplication: IntegratedApplicationRecord = {
    ...application,
    lifecycleStage: readyForReview ? "Ready for lending review" : application.lifecycleStage,
    operationalStatus,
    readinessScore,
    frictionScore: effectiveEngineResult.frictionScore,
    operatingQueue: effectiveEngineResult.operatingQueue,
    primaryBlocker: readyForReview ? null : primaryBlocker ?? application.primaryBlocker,
    updatedAt: now,
  };
  const rulesTriggered = [
    ...integrationAliasRules({ application, engineResult: effectiveEngineResult }),
    ...effectiveEngineResult.rulesTriggered.map(engineTraceToIntegratedRule),
  ];

  return {
    application: nextApplication,
    rulesTriggered,
    recommendedAction: effectiveEngineResult.recommendedAction,
  };
}
