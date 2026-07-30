import type {
  BaseApplication,
  DocumentChecklistItem,
  FrictionAssessment,
  ReadinessAssessment,
} from "@/lib/types";
import { getApplicationFrictionReasons } from "@/lib/friction";
import { daysSince } from "@/lib/utils";
import {
  evaluateScoringEngine,
  type ScoreEngineInput,
  type ScoringDocumentInput,
} from "@/lib/scoring-engine";
import { activeScoringRuleSet } from "@/lib/rules/scoring-rule-set";

function isBlockingGap(document: DocumentChecklistItem) {
  return (
    document.blocker &&
    (document.status === "Missing" ||
      document.status === "Rejected" ||
      document.status === "Requested" ||
      document.status === "Required")
  );
}

function toScoringDocuments(documents: DocumentChecklistItem[]): ScoringDocumentInput[] {
  return documents.map((document) => ({
    documentType: document.type,
    documentName: document.name,
    status: document.status,
    required: document.required,
    blocker: document.blocker,
  }));
}

export function scoringInputFromApplication(application: BaseApplication): ScoreEngineInput {
  const supportFollowUps = application.supportNotes.filter((note) => note.followUpRequired);
  const incomeEvidenceIncomplete = application.missingDocuments.some((document) =>
    [
      "Latest payslips",
      "Partner payslips",
      "Bank statements",
      "Bonus income evidence",
      "Employment letter",
      "Business activity statements",
      "Rental income statement",
      "Lease agreement",
    ].includes(document),
  );

  return {
    coreApplicationComplete: Boolean(application.customerProfile.customerName && application.loanRequest.loanPurpose),
    identityKycComplete: true,
    incomeAndLiabilityEvidenceComplete: !incomeEvidenceIncomplete,
    valuationStatus: application.loanRequest.valuationStatus,
    mandatoryDocuments: toScoringDocuments(application.documents),
    creditAssessmentComplete:
      application.stage === "Settlement preparation" || application.stage === "Settled",
    settlementPreparationComplete: application.stage === "Settled",
    customerContactCount: application.contactCount,
    unresolvedQuestionPresent: supportFollowUps.length > 0,
    daysInCurrentStage: application.daysInCurrentStage,
    daysSinceLastCustomerActivity: daysSince(application.lastCustomerActivityDate),
    highFrictionSupportNotePresent: application.supportNotes.some(
      (note) => note.frictionLevel === "High",
    ),
    unresolvedFollowUpCount: supportFollowUps.length,
    rejectedDocumentPresent: application.documents.some((document) => document.status === "Rejected"),
    operationalStatus: application.operationalStatus,
  };
}

export function scoreReadiness(application: BaseApplication): ReadinessAssessment {
  const engineResult = evaluateScoringEngine(scoringInputFromApplication(application));
  const missingBlockers = application.documents.filter(isBlockingGap);
  const receivedNotReviewed = application.documents.filter(
    (document) => document.required && document.status === "Received",
  );
  const criticalBlockers = missingBlockers.map((document) => document.name);
  const secondaryBlockers = receivedNotReviewed.map(
    (document) => `${document.name} is received but still awaiting review`,
  );

  if (application.loanRequest.valuationStatus === "Pending") {
    secondaryBlockers.push("Valuation outcome is still pending");
  }

  const mustHappenNext =
    criticalBlockers.length > 0
      ? criticalBlockers.slice(0, 3).map((blocker) => `Resolve ${blocker.toLowerCase()}`)
      : ["Confirm file is ready to move into lending specialist review"];

  return {
    percentage: engineResult.readinessScore,
    label: engineResult.readinessLabel,
    criticalBlockers,
    secondaryBlockers,
    mustHappenNext,
    evidence: engineResult.readinessContributions.map(
      (contribution) =>
        `${contribution.name}: ${contribution.points} of ${contribution.maxPoints ?? 0} point(s). ${contribution.rationale}`,
    ),
  };
}

export function scoreFriction(application: BaseApplication): FrictionAssessment {
  const engineResult = evaluateScoringEngine(scoringInputFromApplication(application));
  const reasons = getApplicationFrictionReasons(application);
  const drivers = engineResult.frictionContributions
    .filter((contribution) => contribution.points > 0)
    .map((contribution) => contribution.name);

  return {
    score: engineResult.frictionScore,
    label: engineResult.frictionLabel,
    primaryReason:
      drivers[0] ??
      reasons[0]?.label ??
      "No critical friction reason currently detected",
    secondaryReasons:
      drivers.length > 1
        ? drivers.slice(1)
        : reasons.slice(1).map((reason) => reason.label),
    topDrivers: drivers.slice(0, 4),
    affectedMetric:
      reasons[0]?.metricImpacted ?? "Customer effort score proxy",
    suggestedIntervention: engineResult.recommendedAction,
    urgency:
      engineResult.frictionScore >= activeScoringRuleSet.scoreThresholds.friction.atRiskOfAbandonment
        ? "Immediate rescue"
        : engineResult.frictionScore >= activeScoringRuleSet.scoreThresholds.friction.highFriction
          ? "Priority follow-up"
          : engineResult.frictionScore >= activeScoringRuleSet.scoreThresholds.friction.moderateFriction
            ? "Act this week"
            : "Monitor",
    ownerTeam: application.ownerTeam,
  };
}
