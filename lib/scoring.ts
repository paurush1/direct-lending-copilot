import type {
  BaseApplication,
  DocumentChecklistItem,
  FrictionAssessment,
  ReadinessAssessment,
} from "@/lib/types";
import { getApplicationFrictionReasons } from "@/lib/friction";
import { daysSince } from "@/lib/utils";

function isReceivedOrReviewed(document: DocumentChecklistItem) {
  return document.status === "Received" || document.status === "Reviewed";
}

function isBlockingGap(document: DocumentChecklistItem) {
  return (
    document.blocker &&
    (document.status === "Missing" ||
      document.status === "Rejected" ||
      document.status === "Requested" ||
      document.status === "Required")
  );
}

export function scoreReadiness(application: BaseApplication): ReadinessAssessment {
  const requiredDocuments = application.documents.filter(
    (document) => document.required && document.status !== "Not applicable",
  );
  const receivedOrReviewed = requiredDocuments.filter(isReceivedOrReviewed);
  const missingBlockers = requiredDocuments.filter(isBlockingGap);
  const receivedNotReviewed = requiredDocuments.filter(
    (document) => document.status === "Received",
  );
  const unresolvedSupport = application.supportNotes.filter(
    (note) => note.followUpRequired,
  ).length;
  const missingCount = application.missingDocuments.length;

  let score = 100;
  score -= missingBlockers.length * 12;
  score -= receivedNotReviewed.length * 4;
  score -= unresolvedSupport * 6;
  score -= Math.max(0, application.daysInCurrentStage - 2) * 2;
  score -= application.stage === "Valuation pending" ? 6 : 0;
  score -= application.stage === "Dormant / abandoned" ? 25 : 0;

  if (application.customerProfile.applicantType === "Joint") {
    score -= missingCount > 2 ? 5 : 0;
  }

  if (application.loanRequest.valuationStatus === "Reviewed") {
    score += 4;
  }

  if (application.stage === "Settlement preparation" || application.stage === "Settled") {
    score += 8;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let label: ReadinessAssessment["label"] = "Not ready";

  if (score >= 84) {
    label = "Settlement prep ready";
  } else if (score >= 66) {
    label = "Lending review ready";
  } else if (score >= 42) {
    label = "Customer action required";
  }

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

  const evidence = [
    `${receivedOrReviewed.length} of ${requiredDocuments.length} required checklist items are received or reviewed`,
    `${application.missingDocuments.length} blocker document gap(s) remain`,
    `${application.supportNotes.filter((note) => note.followUpRequired).length} unresolved support follow-up(s) are open`,
    `Current stage is ${application.stage.toLowerCase()} after ${application.daysInCurrentStage} day(s)`,
  ];

  return {
    percentage: score,
    label,
    criticalBlockers,
    secondaryBlockers,
    mustHappenNext,
    evidence,
  };
}

export function scoreFriction(application: BaseApplication): FrictionAssessment {
  const reasons = getApplicationFrictionReasons(application);
  const drivers = reasons.map((reason) => reason.label);
  let score = 0;
  const idleDays = daysSince(application.lastCustomerActivityDate);

  for (const reason of reasons) {
    if (reason.key === "application-dormant-after-document-request") {
      score += 28;
    } else if (
      reason.key === "income-evidence-incomplete" ||
      reason.key === "refinance-payout-missing" ||
      reason.key === "document-rejected-not-assessment-ready"
    ) {
      score += 16;
    } else if (
      reason.key === "valuation-timing-uncertainty" ||
      reason.key === "rental-income-evidence-missing" ||
      reason.key === "joint-applicant-information-incomplete"
    ) {
      score += 14;
    } else {
      score += 12;
    }
  }

  if (application.daysInCurrentStage >= 8) {
    score += 14;
  } else if (application.daysInCurrentStage >= 5) {
    score += 8;
  }

  if (idleDays >= 5) {
    score += 10;
  }

  if (application.contactCount >= 3) {
    score += 8;
  }

  if (application.supportNotes.some((note) => note.frictionLevel === "High")) {
    score += 8;
  }

  if (application.supportNotes.filter((note) => note.followUpRequired).length >= 2) {
    score += 6;
  }

  score = Math.max(0, Math.min(100, score));

  let label: FrictionAssessment["label"] = "Low friction";
  let urgency: FrictionAssessment["urgency"] = "Monitor";

  if (score >= 75) {
    label = "At risk of abandonment";
    urgency = "Immediate rescue";
  } else if (score >= 55) {
    label = "High friction";
    urgency = "Priority follow-up";
  } else if (score >= 30) {
    label = "Moderate friction";
    urgency = "Act this week";
  }

  return {
    score,
    label,
    primaryReason: reasons[0]?.label ?? "No critical friction reason currently detected",
    secondaryReasons: reasons.slice(1).map((reason) => reason.label),
    topDrivers: drivers.slice(0, 4),
    affectedMetric:
      reasons[0]?.metricImpacted ?? "Customer effort score proxy",
    suggestedIntervention:
      reasons[0]?.recommendedIntervention ??
      (label === "At risk of abandonment"
        ? "Assign an immediate rescue follow-up and simplify the next ask."
        : label === "High friction"
          ? "Send a specific customer update and offer human support."
          : label === "Moderate friction"
            ? "Clarify the next step before repeat contact grows."
            : "Monitor and keep normal proactive updates in place."),
    urgency,
    ownerTeam: application.ownerTeam,
  };
}
