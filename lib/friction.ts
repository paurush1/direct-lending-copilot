import type {
  ApplicationStage,
  ApplicationWorkspace,
  BaseApplication,
  FrictionReasonInsight,
  FrictionReasonKey,
} from "@/lib/types";
import { daysSince, unique } from "@/lib/utils";

interface FrictionReasonDefinition {
  key: FrictionReasonKey;
  label: string;
  operationalSignal: string;
  metricImpacted: string;
  recommendedIntervention: string;
  recommendedChange: string;
}

export interface ApplicationFrictionReason extends FrictionReasonDefinition {
  affectedStage: ApplicationStage;
}

const incomeDocs = [
  "Latest payslips",
  "Bonus income evidence",
  "Business activity statements",
  "Partner payslips",
  "Employment letter",
] as const;

const payoutDocs = [
  "Payout statement",
  "Existing loan statement",
  "Discharge authority",
] as const;

const valuationDocs = [
  "Valuation outcome",
  "Rates notice",
  "Contract of sale",
  "Property details form",
] as const;

const rentalDocs = [
  "Rental income statement",
  "Lease agreement",
  "Rental ledger",
] as const;

const jointDocs = [
  "Second applicant identity verification",
  "Partner payslips",
  "Co-borrower declaration",
  "Guarantor details",
] as const;

const liabilityDocs = [
  "Credit card statements",
  "Personal loan statements",
  "Existing liability statements",
] as const;

const settlementDocs = [
  "Insurance certificate",
  "Solicitor details",
  "Contract of sale",
] as const;

const frictionDefinitions: Record<FrictionReasonKey, FrictionReasonDefinition> = {
  "income-evidence-incomplete": {
    key: "income-evidence-incomplete",
    label: "Income evidence incomplete or unclear",
    operationalSignal:
      "Applications have missing payslips, bonus income evidence, or self-employed income documents.",
    metricImpacted: "Time to document complete, first-time-right document rate",
    recommendedIntervention:
      "Send personalised income-evidence guidance and offer callback for high-friction cases.",
    recommendedChange:
      "Add bonus-income and self-employed evidence examples directly into the document checklist.",
  },
  "refinance-payout-missing": {
    key: "refinance-payout-missing",
    label: "Refinance payout information missing",
    operationalSignal:
      "Refinance files are still waiting on payout statements, existing loan statements, or discharge clarity.",
    metricImpacted: "Application-to-review conversion, time to document complete",
    recommendedIntervention:
      "Send refinance-specific payout guidance before the second reminder and route unresolved files for human follow-up.",
    recommendedChange:
      "Add refinance payout statement guidance before upload and explain why the evidence is needed.",
  },
  "valuation-timing-uncertainty": {
    key: "valuation-timing-uncertainty",
    label: "Valuation timing uncertainty",
    operationalSignal:
      "Valuation outcome, property detail, or valuation-timing questions are slowing customer confidence.",
    metricImpacted: "Repeat contact rate, days in valuation pending",
    recommendedIntervention:
      "Explain valuation timing earlier and trigger proactive updates while the file is in the property step.",
    recommendedChange:
      "Introduce clearer valuation timing and property-step messaging earlier in the journey.",
  },
  "rental-income-evidence-missing": {
    key: "rental-income-evidence-missing",
    label: "Rental income evidence missing",
    operationalSignal:
      "Investor files are missing rental statements, lease evidence, or clarification of declared rental income.",
    metricImpacted: "Evidence completeness score, investor application-to-review conversion",
    recommendedIntervention:
      "Send an investor-specific rental-income checklist and offer a callback where declared income needs clarification.",
    recommendedChange:
      "Add investor refinance rental-income guidance and acceptable evidence examples before upload.",
  },
  "next-step-after-upload-unclear": {
    key: "next-step-after-upload-unclear",
    label: "Customer unclear on next step after upload",
    operationalSignal:
      "Customers have uploaded evidence but still do not understand whether the file is ready or what happens next.",
    metricImpacted: "Customer effort score proxy, repeat contact rate",
    recommendedIntervention:
      "Send a clear post-upload status update and explain the transition into lending review.",
    recommendedChange:
      "Add clearer 'what happens next' messaging immediately after document upload and before review handoff.",
  },
  "document-rejected-not-assessment-ready": {
    key: "document-rejected-not-assessment-ready",
    label: "Document rejected or not assessment-ready",
    operationalSignal:
      "Submitted evidence is being rejected because it is outdated, incomplete, blurred, or the wrong document type.",
    metricImpacted: "First-time-right document rate, rework volume",
    recommendedIntervention:
      "Send rejection-specific resupply guidance and highlight exactly what needs to be corrected.",
    recommendedChange:
      "Add rejection-specific upload guidance with examples of unacceptable screenshots or incomplete statements.",
  },
  "joint-applicant-information-incomplete": {
    key: "joint-applicant-information-incomplete",
    label: "Joint applicant information incomplete",
    operationalSignal:
      "Joint applications are stalled because one applicant still has missing identity, income, or declaration details.",
    metricImpacted: "Joint application completion rate, time to document complete",
    recommendedIntervention:
      "Prompt the missing co-borrower task explicitly and separate applicant-one vs applicant-two requirements.",
    recommendedChange:
      "Add a joint-applicant checklist that makes the missing co-borrower step explicit.",
  },
  "existing-liabilities-need-clarification": {
    key: "existing-liabilities-need-clarification",
    label: "Existing liabilities need clarification",
    operationalSignal:
      "Declared debts, card balances, or repayment obligations still need supporting statements or customer clarification.",
    metricImpacted: "Assessment-ready rate, underwriting rework",
    recommendedIntervention:
      "Request liability statements with a simple explanation of which debts need reconciliation.",
    recommendedChange:
      "Add clearer liability-reconciliation guidance before customers reach assessment review.",
  },
  "settlement-timing-uncertainty": {
    key: "settlement-timing-uncertainty",
    label: "Settlement timing uncertainty",
    operationalSignal:
      "Customers in the late-stage journey still need settlement checklist detail, solicitor detail, or timing clarity.",
    metricImpacted: "Settlement readiness, settlement satisfaction",
    recommendedIntervention:
      "Send a settlement checklist with milestone timing and surface any solicitor or insurance gaps earlier.",
    recommendedChange:
      "Add a more explicit settlement checklist and timing explainer for the final stage.",
  },
  "application-dormant-after-document-request": {
    key: "application-dormant-after-document-request",
    label: "Application dormant after document request",
    operationalSignal:
      "The application has gone quiet after a missing-document ask or support follow-up and now needs rescue treatment.",
    metricImpacted: "Dormant application rate, recovery rate",
    recommendedIntervention:
      "Trigger rescue follow-up, simplify the next ask, and offer a callback once the file goes quiet.",
    recommendedChange:
      "Trigger a rescue workflow automatically when a high-intent application goes dormant after a document request.",
  },
};

function hasMissing(application: BaseApplication, documents: readonly string[]) {
  return application.missingDocuments.some((document) => documents.includes(document));
}

function hasSupportKeyword(application: BaseApplication, fragments: string[]) {
  const haystack = [
    application.customerConcern,
    application.primaryBlocker,
    application.supportTheme,
    ...application.supportNotes.map((note) => note.customerConcern),
    ...application.supportNotes.map((note) => note.unresolvedQuestion ?? ""),
  ]
    .join(" ")
    .toLowerCase();

  return fragments.some((fragment) => haystack.includes(fragment));
}

function hasRejectedDocument(application: BaseApplication) {
  return application.documents.some((document) => document.status === "Rejected");
}

function reasonFor(
  key: FrictionReasonKey,
  application: BaseApplication,
): ApplicationFrictionReason {
  return {
    ...frictionDefinitions[key],
    affectedStage: application.stage,
  };
}

export function getApplicationFrictionReasons(
  application: BaseApplication,
): ApplicationFrictionReason[] {
  const reasons: ApplicationFrictionReason[] = [];
  const idleDays = daysSince(application.lastCustomerActivityDate);
  const isRefinance = application.loanRequest.loanPurpose.toLowerCase().includes("refinance");

  if (
    hasMissing(application, incomeDocs) ||
    (application.customerProfile.incomeType === "Business income" &&
      hasSupportKeyword(application, ["income", "self-employed", "payslip", "bonus"]))
  ) {
    reasons.push(reasonFor("income-evidence-incomplete", application));
  }

  if (
    isRefinance &&
    (hasMissing(application, payoutDocs) ||
      hasSupportKeyword(application, ["payout", "discharge", "existing lender"]))
  ) {
    reasons.push(reasonFor("refinance-payout-missing", application));
  }

  if (
    application.stage === "Valuation pending" ||
    hasMissing(application, valuationDocs) ||
    hasSupportKeyword(application, ["valuation", "property details", "contract of sale"])
  ) {
    reasons.push(reasonFor("valuation-timing-uncertainty", application));
  }

  if (
    (application.loanRequest.loanPurpose === "Investment refinance" ||
      application.customerProfile.incomeType.includes("Rental")) &&
    (hasMissing(application, rentalDocs) ||
      hasSupportKeyword(application, ["rental", "lease", "investor income"]))
  ) {
    reasons.push(reasonFor("rental-income-evidence-missing", application));
  }

  if (
    ["Assessment ready", "Lending specialist review"].includes(application.stage) &&
    (hasSupportKeyword(application, ["what happens next", "next step", "ready for review"]) ||
      application.missingDocuments.length === 0)
  ) {
    reasons.push(reasonFor("next-step-after-upload-unclear", application));
  }

  if (hasRejectedDocument(application)) {
    reasons.push(reasonFor("document-rejected-not-assessment-ready", application));
  }

  if (
    application.customerProfile.applicantType === "Joint" &&
    (hasMissing(application, jointDocs) ||
      hasSupportKeyword(application, ["second applicant", "partner", "co-borrower", "joint"]))
  ) {
    reasons.push(reasonFor("joint-applicant-information-incomplete", application));
  }

  if (
    hasMissing(application, liabilityDocs) ||
    hasSupportKeyword(application, ["liability", "credit card", "personal loan", "debt position"])
  ) {
    reasons.push(reasonFor("existing-liabilities-need-clarification", application));
  }

  if (
    application.stage === "Settlement preparation" ||
    hasMissing(application, settlementDocs) ||
    hasSupportKeyword(application, ["settlement", "solicitor", "timing"])
  ) {
    reasons.push(reasonFor("settlement-timing-uncertainty", application));
  }

  if (
    application.stage === "Dormant / abandoned" ||
    (application.stage === "Customer action required" &&
      application.missingDocuments.length > 0 &&
      idleDays >= 5)
  ) {
    reasons.push(reasonFor("application-dormant-after-document-request", application));
  }

  return unique(reasons.map((reason) => reason.key)).map(
    (key) => reasons.find((reason) => reason.key === key)!,
  );
}

export function buildFrictionReasonInsights(
  applications: ApplicationWorkspace[],
): FrictionReasonInsight[] {
  const reasonBuckets = new Map<
    FrictionReasonKey,
    { definition: ApplicationFrictionReason; applications: ApplicationWorkspace[] }
  >();

  for (const application of applications) {
    for (const reason of getApplicationFrictionReasons(application)) {
      const existing = reasonBuckets.get(reason.key);
      if (existing) {
        existing.applications.push(application);
      } else {
        reasonBuckets.set(reason.key, { definition: reason, applications: [application] });
      }
    }
  }

  return [...reasonBuckets.values()]
    .map(({ definition, applications: affected }) => ({
      key: definition.key,
      label: definition.label,
      count: affected.length,
      href: `/applications?driver=${encodeURIComponent(definition.label)}`,
      operationalSignal: definition.operationalSignal,
      affectedStages: unique(affected.map((application) => application.stage)),
      metricImpacted: definition.metricImpacted,
      recommendedIntervention: definition.recommendedIntervention,
      recommendedChange: definition.recommendedChange,
      affectedApplications: affected.map(
        (application) => application.customerProfile.customerName,
      ),
    }))
    .sort((left, right) => right.count - left.count);
}
