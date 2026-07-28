import type {
  IntegratedApplicationRecord,
  IntegratedApplicationState,
  IntegratedDocumentRecord,
  IntegratedInteractionRecord,
  IntegratedRuleResult,
} from "@/lib/server/integrations/types";

export function getApplicationState(
  application: IntegratedApplicationRecord,
  documents: IntegratedDocumentRecord[],
): IntegratedApplicationState {
  const payoutDocument =
    documents.find((document) => document.documentType === "Payout statement") ??
    documents.find((document) => document.blocker);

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
    updatedAt: application.updatedAt,
  };
}

export function evaluateIntegratedRules({
  application,
  documents,
  interactions,
  now,
}: {
  application: IntegratedApplicationRecord;
  documents: IntegratedDocumentRecord[];
  interactions: IntegratedInteractionRecord[];
  now: string;
}) {
  const requiredBlockingDocuments = documents.filter(
    (document) => document.required && document.blocker,
  );
  const openBlockingDocuments = requiredBlockingDocuments.filter(
    (document) => document.status !== "Reviewed",
  );
  const allRequiredBlockingDocumentsReviewed =
    requiredBlockingDocuments.length > 0 && openBlockingDocuments.length === 0;
  const hasValuationBlocker = application.valuationStatus !== "Reviewed";
  const hasUnresolvedQuestion = interactions.some((interaction) =>
    Boolean(interaction.unresolvedQuestion?.trim()),
  );
  const rulesTriggered: IntegratedRuleResult[] = [];
  let readinessScore = application.readinessScore;
  let frictionScore = allRequiredBlockingDocumentsReviewed
    ? Math.min(application.frictionScore, 40)
    : application.frictionScore;
  let operationalStatus = application.operationalStatus;
  let operatingQueue = application.operatingQueue;
  let primaryBlocker = application.primaryBlocker;
  let recommendedAction = "Continue monitoring the application.";

  if (openBlockingDocuments.length > 0) {
    readinessScore = Math.min(readinessScore, 60);
    operationalStatus = "Customer action required";
    operatingQueue = frictionScore >= 70 ? "Rescue now" : "Documents pending";
    primaryBlocker = `${openBlockingDocuments[0].documentName} missing`;
    recommendedAction = "Request the outstanding blocker document with clear customer guidance.";
    rulesTriggered.push({
      ruleId: "RULE-DOC-001",
      ruleName: "Required blocker documents not reviewed",
      conditionEvaluated: `${openBlockingDocuments.length} required blocking document(s) remain unreviewed.`,
      result: "met",
      contribution: "Readiness capped at 60 and customer action remains required.",
      contributionType: "readiness",
      contributionValue: readinessScore,
      rationale: "A required blocking document must be reviewed before the file can be ready for review.",
    });
  } else {
    rulesTriggered.push({
      ruleId: "RULE-DOC-001",
      ruleName: "Required blocker documents not reviewed",
      conditionEvaluated: "All required blocking documents were reviewed.",
      result: "not_met",
      contribution: "No readiness cap applied.",
      contributionType: "readiness",
      rationale: "No open required blocking documents remain.",
    });
  }

  if (allRequiredBlockingDocumentsReviewed) {
    readinessScore = Math.max(readinessScore, 80);
    primaryBlocker = null;
    recommendedAction = "Prepare the file for lending review handoff.";
    rulesTriggered.push({
      ruleId: "RULE-DOC-002",
      ruleName: "All required blocker documents reviewed",
      conditionEvaluated: "Every required blocking document has status Reviewed.",
      result: "met",
      contribution: "Removed document blocker and raised readiness to at least 80.",
      contributionType: "readiness",
      contributionValue: readinessScore,
      rationale: "Document evidence is complete enough for customer operations to prepare handoff.",
    });
  } else {
    rulesTriggered.push({
      ruleId: "RULE-DOC-002",
      ruleName: "All required blocker documents reviewed",
      conditionEvaluated: "At least one required blocking document is not Reviewed.",
      result: "not_met",
      contribution: "Document blocker remains.",
      contributionType: "status",
      rationale: "The file cannot be treated as ready while blocker evidence remains open.",
    });
  }

  if (interactions.length >= 2 && hasUnresolvedQuestion) {
    frictionScore = Math.min(100, frictionScore + 20);
    recommendedAction = allRequiredBlockingDocumentsReviewed
      ? "Specialist callback to confirm the payout statement is now reviewed and explain lending-review handoff."
      : "Specialist callback to resolve the customer's payout-statement question.";
    rulesTriggered.push({
      ruleId: "RULE-FRICTION-001",
      ruleName: "Repeat interaction with unresolved question",
      conditionEvaluated: `${interactions.length} interactions and unresolved question present.`,
      result: "met",
      contribution: "Added 20 friction points and recommended a specialist callback.",
      contributionType: "friction",
      contributionValue: 20,
      rationale: "Repeated contact with unanswered questions is a customer-friction signal.",
    });
  } else {
    rulesTriggered.push({
      ruleId: "RULE-FRICTION-001",
      ruleName: "Repeat interaction with unresolved question",
      conditionEvaluated: "Repeat interaction or unresolved question threshold not met.",
      result: "not_met",
      contribution: "No friction uplift applied.",
      contributionType: "friction",
      rationale: "The interaction pattern does not meet the escalation threshold.",
    });
  }

  if (allRequiredBlockingDocumentsReviewed && !hasValuationBlocker) {
    operationalStatus = "Ready for review";
    operatingQueue = "Ready for lending review";
    readinessScore = Math.max(readinessScore, 80);
    rulesTriggered.push({
      ruleId: "RULE-READY-001",
      ruleName: "Ready for lending review",
      conditionEvaluated: "All required blocker documents reviewed and no valuation blocker exists.",
      result: "met",
      contribution: "Operational status changed to Ready for review and queue changed to Ready for lending review.",
      contributionType: "queue",
      contributionValue: readinessScore,
      rationale: "The required evidence and valuation state support an operational handoff recommendation.",
    });
  } else {
    rulesTriggered.push({
      ruleId: "RULE-READY-001",
      ruleName: "Ready for lending review",
      conditionEvaluated: "Readiness handoff conditions are not fully met.",
      result: "not_met",
      contribution: "No ready-for-review queue transition.",
      contributionType: "queue",
      rationale: "The file still has either document or valuation blockers.",
    });
  }

  if (application.daysInStatus > 5) {
    rulesTriggered.push({
      ruleId: "RULE-SLA-001",
      ruleName: "SLA threshold",
      conditionEvaluated: `${application.daysInStatus} days in status exceeds threshold of 5.`,
      result: "met",
      contribution: "Raised action urgency; human review remains required.",
      contributionType: "priority",
      contributionValue: application.daysInStatus,
      rationale: "Long dwell time increases customer and operational risk, but does not make a credit decision.",
    });
  } else {
    rulesTriggered.push({
      ruleId: "RULE-SLA-001",
      ruleName: "SLA threshold",
      conditionEvaluated: `${application.daysInStatus} days in status does not exceed threshold of 5.`,
      result: "not_met",
      contribution: "No SLA urgency uplift applied.",
      contributionType: "priority",
      rationale: "The file is inside the configured demo threshold.",
    });
  }

  const nextApplication: IntegratedApplicationRecord = {
    ...application,
    lifecycleStage: allRequiredBlockingDocumentsReviewed
      ? "Ready for lending review"
      : application.lifecycleStage,
    operationalStatus,
    readinessScore,
    frictionScore,
    operatingQueue,
    primaryBlocker,
    updatedAt: now,
  };

  return {
    application: nextApplication,
    rulesTriggered,
    recommendedAction,
  };
}
