import { createImportedApplication } from "@/lib/demo-data";
import type {
  ApplicationStage,
  BaseApplication,
  LoanPurpose,
  ManualApplicationInput,
  ValuationStatus,
} from "@/lib/types";
import { slugify, subtractDays } from "@/lib/utils";

export type SyntheticLosPortfolioSize = 5 | 10 | 15 | 25 | 50 | 100;
export type SyntheticLosPreset =
  | "Balanced portfolio"
  | "Document-heavy"
  | "Customer-friction-heavy"
  | "Valuation delays"
  | "Review-ready portfolio"
  | "Data-quality test";
export type SyntheticLosUpdateScenario =
  | "New application batch"
  | "Missing document received"
  | "Document rejected"
  | "Valuation completed"
  | "Customer contacted again"
  | "Unresolved question resolved"
  | "Application stage advanced"
  | "Application withdrawn";

export interface SyntheticLosGeneratorInput {
  portfolioSize: SyntheticLosPortfolioSize;
  preset: SyntheticLosPreset;
  seed: string;
  updateScenario?: SyntheticLosUpdateScenario;
  existingApplications?: BaseApplication[];
  advanced?: {
    purchaseRefinanceMix?: number;
    ownerOccupiedInvestmentMix?: number;
    singleJointMix?: number;
    paygSelfEmployedMix?: number;
    newExistingCustomerMix?: number;
    dataQualityIssueRate?: number;
  };
}

export interface SyntheticLosApplicantRecord {
  sourceCustomerId: string;
  fullName: string;
  applicantType: "primary" | "co_applicant";
  employmentType: "PAYG" | "Self-employed";
  incomeType: "Salary" | "Variable" | "Business" | "Rental";
  existingCustomer: boolean;
  mobilePresent: boolean;
  australianResident: boolean;
}

export interface SyntheticLosRecord {
  sourceApplicationId: string;
  sourceCustomerIds: string[];
  sourceTimestamps: {
    createdAt: string;
    updatedAt: string;
    lastCustomerActivityAt: string;
  };
  applicationStatus: ApplicationStage;
  applicants: SyntheticLosApplicantRecord[];
  loanRequest: {
    loanPurpose: LoanPurpose;
    requestedAmount: number;
    propertyValue: number;
    lvr: number;
    repaymentType: "Principal and interest" | "Interest only";
    occupancyType: "Owner occupied" | "Investment";
  };
  property: {
    addressState: string;
    titleType: "Torrens" | "Strata" | "Company title";
    valuationStatus: ValuationStatus;
  };
  employmentIncome: Array<{
    sourceCustomerId: string;
    employmentType: string;
    annualIncome: number;
    evidenceStatus: "missing" | "received" | "reviewed";
  }>;
  liabilities: Array<{
    type: "credit_card" | "personal_loan" | "existing_home_loan";
    balance: number;
    evidenceStatus: "missing" | "received" | "reviewed";
  }>;
  documentStatuses: Array<{
    documentType: string;
    documentName: string;
    status: "Missing" | "Requested" | "Received" | "Reviewed" | "Rejected" | "Not applicable";
    blocker: boolean;
  }>;
  valuationStatus: ValuationStatus;
  customerActivitySignals: {
    contactCount: number;
    unresolvedQuestion: boolean;
    lastContactChannel: "Email" | "Phone" | "Web chat";
    sentiment: "calm" | "uncertain" | "frustrated";
  };
  dataQualityIssues: Array<{
    issueType: "missing field" | "invalid value" | "source conflict" | "duplicate candidate" | "unknown enumeration";
    severity: "warning" | "error";
    summary: string;
  }>;
}

export interface SyntheticLosGenerationResult {
  sourceSystem: "SYNTHETIC_LOS";
  records: SyntheticLosRecord[];
  applications: BaseApplication[];
  validationIssues: Array<{
    sourceApplicationId: string;
    issueType: string;
    severity: "warning" | "error";
    summary: string;
  }>;
  beforeAfter: Array<{
    applicationId: string;
    before: {
      stage: string;
      valuationStatus: string;
      contactCount: number;
      missingDocuments: string[];
    } | null;
    after: {
      stage: string;
      valuationStatus: string;
      contactCount: number;
      missingDocuments: string[];
    };
  }>;
}

const firstNames = ["Alex", "Jordan", "Taylor", "Sam", "Casey", "Morgan", "Riley", "Jamie", "Avery", "Quinn"];
const lastNames = ["Morgan", "Nguyen", "Patel", "Carter", "Bennett", "Singh", "Walker", "Lee", "Taylor", "Brooks"];
const teams = ["Direct lending operations", "Home buyer pod", "Refinance pod", "Retention pod", "Investor servicing pod"];

function rng(seed: string) {
  let state = [...seed].reduce((total, character) => total + character.charCodeAt(0), 2166136261);

  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return Math.abs(state >>> 0) / 4294967295;
  };
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

function stageForPreset(preset: SyntheticLosPreset, index: number, random: () => number): ApplicationStage {
  if (preset === "Document-heavy") {
    return pick(["Documents pending", "Customer action required", "In progress"], random);
  }

  if (preset === "Customer-friction-heavy") {
    return pick(["Customer action required", "Dormant / abandoned", "Documents pending"], random);
  }

  if (preset === "Valuation delays") {
    return "Valuation pending";
  }

  if (preset === "Review-ready portfolio") {
    return pick(["Assessment ready", "Lending specialist review", "Settlement preparation"], random);
  }

  if (preset === "Data-quality test") {
    return index % 4 === 0 ? "In progress" : pick(["Documents pending", "Valuation pending"], random);
  }

  return pick(["In progress", "Documents pending", "Valuation pending", "Assessment ready", "Customer action required"], random);
}

function missingDocumentsFor(preset: SyntheticLosPreset, stage: ApplicationStage, index: number) {
  if (stage === "Assessment ready" || stage === "Lending specialist review") {
    return [];
  }

  if (preset === "Valuation delays" || stage === "Valuation pending") {
    return ["Valuation outcome", "Rates notice"];
  }

  if (preset === "Customer-friction-heavy") {
    return index % 2 === 0 ? ["Payout statement", "Latest payslips"] : ["Rental income statement", "Lease agreement"];
  }

  if (preset === "Document-heavy") {
    return ["Latest payslips", "Payout statement", index % 2 === 0 ? "Bank statements" : "Existing loan statement"];
  }

  return index % 3 === 0 ? ["Latest payslips"] : index % 3 === 1 ? ["Payout statement"] : [];
}

function recordToManualInput(record: SyntheticLosRecord): ManualApplicationInput {
  const primaryApplicant = record.applicants[0]!;
  const missingDocuments = record.documentStatuses
    .filter((document) => document.blocker && document.status !== "Reviewed" && document.status !== "Not applicable")
    .map((document) => document.documentName);

  return {
    customerName: primaryApplicant.fullName,
    applicantType: record.applicants.length > 1 ? "Joint" : "Single",
    loanPurpose: record.loanRequest.loanPurpose,
    requestedAmount: record.loanRequest.requestedAmount,
    propertyValue: record.loanRequest.propertyValue,
    lvr: record.loanRequest.lvr,
    stage: record.applicationStatus,
    daysInStage: Math.max(1, Math.round((Date.parse(record.sourceTimestamps.updatedAt) - Date.parse(record.sourceTimestamps.createdAt)) / 86_400_000)),
    lastActivityDate: record.sourceTimestamps.lastCustomerActivityAt.slice(0, 10),
    ownerTeam: teams[Math.abs(record.sourceApplicationId.length) % teams.length]!,
    missingDocuments: missingDocuments.join("|"),
    supportNotes: record.customerActivitySignals.unresolvedQuestion
      ? "Customer has an unresolved question about the next step."
      : "Latest customer activity has been recorded.",
    contactCount: record.customerActivitySignals.contactCount,
    valuationStatus: record.valuationStatus,
    primaryBlocker: missingDocuments.length
      ? `${missingDocuments.slice(0, 2).join(" and ")} ${missingDocuments.length === 1 ? "is" : "are"} still blocking readiness.`
      : record.valuationStatus === "Pending"
        ? "Valuation outcome is still pending."
        : "Application is ready for the next operational review step.",
    nextBestAction: missingDocuments.length
      ? "Ask the customer operations team to resolve the open evidence gap."
      : "Prepare the file for lending review.",
  };
}

function applyUpdateScenario(record: SyntheticLosRecord, scenario: SyntheticLosUpdateScenario): SyntheticLosRecord {
  if (scenario === "Missing document received") {
    let blockerUpdated = false;

    return {
      ...record,
      documentStatuses: record.documentStatuses.map((document) => {
        if (!blockerUpdated && document.blocker) {
          blockerUpdated = true;
          return { ...document, status: "Reviewed", blocker: false };
        }

        return document;
      }),
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Document rejected") {
    let blockerUpdated = false;

    return {
      ...record,
      applicationStatus: "Customer action required",
      documentStatuses: record.documentStatuses.map((document) => {
        if (!blockerUpdated && document.blocker) {
          blockerUpdated = true;
          return { ...document, status: "Rejected", blocker: true };
        }

        return document;
      }),
      customerActivitySignals: {
        ...record.customerActivitySignals,
        unresolvedQuestion: true,
        sentiment: "frustrated",
      },
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Valuation completed") {
    return {
      ...record,
      applicationStatus: record.applicationStatus === "Valuation pending" ? "Assessment ready" : record.applicationStatus,
      valuationStatus: "Reviewed",
      property: { ...record.property, valuationStatus: "Reviewed" },
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Customer contacted again") {
    return {
      ...record,
      customerActivitySignals: {
        ...record.customerActivitySignals,
        contactCount: record.customerActivitySignals.contactCount + 1,
        unresolvedQuestion: true,
        sentiment: "frustrated",
      },
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Unresolved question resolved") {
    return {
      ...record,
      customerActivitySignals: {
        ...record.customerActivitySignals,
        unresolvedQuestion: false,
        sentiment: "calm",
      },
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Application stage advanced") {
    return {
      ...record,
      applicationStatus: "Assessment ready",
      documentStatuses: record.documentStatuses.map((document) => ({ ...document, status: "Reviewed", blocker: false })),
      valuationStatus: "Reviewed",
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  if (scenario === "Application withdrawn") {
    return {
      ...record,
      applicationStatus: "Dormant / abandoned",
      customerActivitySignals: {
        ...record.customerActivitySignals,
        unresolvedQuestion: false,
      },
      sourceTimestamps: { ...record.sourceTimestamps, updatedAt: "2026-07-29T10:00:00.000Z" },
    };
  }

  return record;
}

function losRecordFromApplication(application: BaseApplication): SyntheticLosRecord {
  const sourceApplicationId = application.id;
  const applicants: SyntheticLosApplicantRecord[] = [
    {
      sourceCustomerId: `${sourceApplicationId}-cust-1`,
      fullName: application.customerProfile.customerName,
      applicantType: "primary",
      employmentType: application.customerProfile.employmentType === "Self-employed" ? "Self-employed" : "PAYG",
      incomeType: application.customerProfile.incomeType.includes("Rental")
        ? "Rental"
        : application.customerProfile.incomeType === "Business income"
          ? "Business"
          : application.customerProfile.incomeType.includes("bonus")
            ? "Variable"
            : "Salary",
      existingCustomer: application.customerProfile.existingCustomerStatus === "Existing customer",
      mobilePresent: true,
      australianResident: true,
    },
  ];

  return {
    sourceApplicationId,
    sourceCustomerIds: applicants.map((applicant) => applicant.sourceCustomerId),
    sourceTimestamps: {
      createdAt: `${application.createdAt}T00:00:00.000Z`,
      updatedAt: `${application.lastCustomerActivityDate}T09:00:00.000Z`,
      lastCustomerActivityAt: `${application.lastCustomerActivityDate}T09:00:00.000Z`,
    },
    applicationStatus: application.stage,
    applicants,
    loanRequest: {
      loanPurpose: application.loanRequest.loanPurpose,
      requestedAmount: application.loanRequest.requestedAmount,
      propertyValue: application.loanRequest.estimatedPropertyValue,
      lvr: Math.round(application.loanRequest.estimatedLvr * 100),
      repaymentType: application.loanRequest.repaymentType,
      occupancyType: application.loanRequest.occupancyType,
    },
    property: {
      addressState: "NSW",
      titleType: "Torrens",
      valuationStatus: application.loanRequest.valuationStatus,
    },
    employmentIncome: applicants.map((applicant) => ({
      sourceCustomerId: applicant.sourceCustomerId,
      employmentType: applicant.employmentType,
      annualIncome: 145000,
      evidenceStatus: application.missingDocuments.some((document) => document.toLowerCase().includes("income") || document.toLowerCase().includes("payslip"))
        ? "missing"
        : "reviewed",
    })),
    liabilities: application.loanRequest.loanPurpose.includes("refinance")
      ? [{ type: "existing_home_loan", balance: Math.round(application.loanRequest.requestedAmount * 0.9), evidenceStatus: "missing" }]
      : [],
    documentStatuses: application.documents.map((document) => ({
      documentType: document.type,
      documentName: document.name,
      status: document.status === "Required" ? "Requested" : document.status,
      blocker: document.blocker,
    })),
    valuationStatus: application.loanRequest.valuationStatus,
    customerActivitySignals: {
      contactCount: application.contactCount,
      unresolvedQuestion: application.supportNotes.some((note) => note.followUpRequired),
      lastContactChannel: application.customerProfile.contactPreference,
      sentiment: application.contactCount >= 4 || application.stage === "Dormant / abandoned" ? "frustrated" : "uncertain",
    },
    dataQualityIssues: [],
  };
}

function buildNewRecord(index: number, input: SyntheticLosGeneratorInput, random: () => number): SyntheticLosRecord {
  const joint = random() < (input.advanced?.singleJointMix ?? 0.35);
  const first = pick(firstNames, random);
  const last = pick(lastNames, random);
  const fullName = joint ? `${first} and ${pick(firstNames, random)} ${last}` : `${first} ${last}`;
  const sourceApplicationId = `synlos-${slugify(input.seed)}-${String(index + 1).padStart(3, "0")}`;
  const stage = stageForPreset(input.preset, index, random);
  const loanPurpose: LoanPurpose = random() < (input.advanced?.purchaseRefinanceMix ?? 0.45) ? "Purchase" : "Refinance";
  const requestedAmount = 420000 + Math.round(random() * 680000);
  const lvr = 55 + Math.round(random() * 25);
  const propertyValue = Math.round(requestedAmount / (lvr / 100));
  const missingDocuments = missingDocumentsFor(input.preset, stage, index);
  const valuationStatus: ValuationStatus =
    stage === "Valuation pending" ? "Pending" : stage === "Assessment ready" ? "Reviewed" : random() > 0.7 ? "Booked" : "Not required";
  const createdAt = subtractDays("2026-07-29", 4 + Math.floor(random() * 12));
  const lastActivityDate = subtractDays("2026-07-29", Math.floor(random() * 4));
  const contactCount = input.preset === "Customer-friction-heavy" ? 3 + Math.floor(random() * 3) : 1 + Math.floor(random() * 3);
  const applicants: SyntheticLosApplicantRecord[] = [
    {
      sourceCustomerId: `${sourceApplicationId}-cust-1`,
      fullName,
      applicantType: "primary",
      employmentType: random() < (input.advanced?.paygSelfEmployedMix ?? 0.82) ? "PAYG" : "Self-employed",
      incomeType: random() > 0.82 ? "Rental" : random() > 0.7 ? "Variable" : "Salary",
      existingCustomer: random() < (input.advanced?.newExistingCustomerMix ?? 0.4),
      mobilePresent: input.preset !== "Data-quality test" || index % 5 !== 0,
      australianResident: true,
    },
  ];

  if (joint) {
    applicants.push({
      ...applicants[0]!,
      sourceCustomerId: `${sourceApplicationId}-cust-2`,
      fullName: `${pick(firstNames, random)} ${last}`,
      applicantType: "co_applicant",
    });
  }

  const qualityRate = input.advanced?.dataQualityIssueRate ?? (input.preset === "Data-quality test" ? 0.28 : 0.03);
  const dataQualityIssues = random() < qualityRate
    ? [{ issueType: "missing field" as const, severity: "warning" as const, summary: "Synthetic LOS record is missing optional contact enrichment." }]
    : [];

  return {
    sourceApplicationId,
    sourceCustomerIds: applicants.map((applicant) => applicant.sourceCustomerId),
    sourceTimestamps: {
      createdAt: `${createdAt}T09:00:00.000Z`,
      updatedAt: `${lastActivityDate}T10:00:00.000Z`,
      lastCustomerActivityAt: `${lastActivityDate}T10:00:00.000Z`,
    },
    applicationStatus: stage,
    applicants,
    loanRequest: {
      loanPurpose,
      requestedAmount,
      propertyValue,
      lvr,
      repaymentType: loanPurpose.includes("Investment") ? "Interest only" : "Principal and interest",
      occupancyType: random() < (input.advanced?.ownerOccupiedInvestmentMix ?? 0.75) ? "Owner occupied" : "Investment",
    },
    property: { addressState: pick(["NSW", "VIC", "QLD", "WA"], random), titleType: "Torrens", valuationStatus },
    employmentIncome: applicants.map((applicant) => ({
      sourceCustomerId: applicant.sourceCustomerId,
      employmentType: applicant.employmentType,
      annualIncome: 90000 + Math.round(random() * 160000),
      evidenceStatus: missingDocuments.some((document) => document.toLowerCase().includes("payslip")) ? "missing" : "reviewed",
    })),
    liabilities: loanPurpose.includes("Refinance")
      ? [{ type: "existing_home_loan", balance: Math.round(requestedAmount * 0.9), evidenceStatus: missingDocuments.includes("Payout statement") ? "missing" : "reviewed" }]
      : [],
    documentStatuses: [
      { documentType: "Identity verification", documentName: "Identity verification", status: "Reviewed", blocker: false },
      ...missingDocuments.map((documentName) => ({
        documentType: documentName,
        documentName,
        status: documentName === "Valuation outcome" ? "Requested" as const : "Missing" as const,
        blocker: true,
      })),
    ],
    valuationStatus,
    customerActivitySignals: {
      contactCount,
      unresolvedQuestion: contactCount >= 3,
      lastContactChannel: pick(["Email", "Phone", "Web chat"], random),
      sentiment: contactCount >= 4 ? "frustrated" : contactCount >= 2 ? "uncertain" : "calm",
    },
    dataQualityIssues,
  };
}

export function validateSyntheticLosRecord(record: SyntheticLosRecord) {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!record.sourceApplicationId) {
    errors.push("Missing sourceApplicationId.");
  }

  if (!record.applicants.length) {
    errors.push("At least one applicant is required.");
  }

  if (record.applicants.length > 2) {
    warnings.push("More than two applicants requires manual review.");
  }

  if (record.loanRequest.lvr > 80) {
    warnings.push("Estimated LVR is above public-product guidance.");
  }

  if (!record.sourceTimestamps.updatedAt || Number.isNaN(Date.parse(record.sourceTimestamps.updatedAt))) {
    errors.push("Updated timestamp is invalid.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function mapSyntheticLosRecordToApplication(record: SyntheticLosRecord): BaseApplication {
  const application = createImportedApplication(recordToManualInput(record), "Synthetic LOS");

  return {
    ...application,
    id: record.sourceApplicationId,
    sourceTag: "Synthetic LOS",
    integratedMetadata: {
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
      lastSyncedAt: record.sourceTimestamps.updatedAt,
    },
  };
}

export function generateSyntheticLosRecords(input: SyntheticLosGeneratorInput): SyntheticLosGenerationResult {
  const random = rng(`${input.seed}:${input.preset}:${input.updateScenario ?? "new"}`);
  const updateMode = input.updateScenario && input.updateScenario !== "New application batch";
  const generationSize = updateMode
    ? Math.min(input.portfolioSize, input.existingApplications?.length ?? 0)
    : input.portfolioSize;
  const records = Array.from({ length: generationSize }, (_, index) => {
    const existing = updateMode ? input.existingApplications?.[index] : null;
    const baseRecord = existing ? losRecordFromApplication(existing) : buildNewRecord(index, input, random);
    return applyUpdateScenario(baseRecord, input.updateScenario ?? "New application batch");
  });
  const validationIssues = records.flatMap((record) => {
    const validation = validateSyntheticLosRecord(record);
    return [
      ...validation.errors.map((summary) => ({
        sourceApplicationId: record.sourceApplicationId,
        issueType: "failed transformation",
        severity: "error" as const,
        summary,
      })),
      ...validation.warnings.map((summary) => ({
        sourceApplicationId: record.sourceApplicationId,
        issueType: "validation warning",
        severity: "warning" as const,
        summary,
      })),
      ...record.dataQualityIssues.map((issue) => ({
        sourceApplicationId: record.sourceApplicationId,
        issueType: issue.issueType,
        severity: issue.severity,
        summary: issue.summary,
      })),
    ];
  });
  const applications = records.map(mapSyntheticLosRecordToApplication);
  const beforeAfter = records.map((record, index) => {
    const existing = updateMode ? input.existingApplications?.[index] ?? null : null;
    const after = applications[index]!;

    return {
      applicationId: after.id,
      before: existing
        ? {
            stage: existing.stage,
            valuationStatus: existing.loanRequest.valuationStatus,
            contactCount: existing.contactCount,
            missingDocuments: existing.missingDocuments,
          }
        : null,
      after: {
        stage: after.stage,
        valuationStatus: after.loanRequest.valuationStatus,
        contactCount: after.contactCount,
        missingDocuments: after.missingDocuments,
      },
    };
  });

  return {
    sourceSystem: "SYNTHETIC_LOS",
    records,
    applications,
    validationIssues,
    beforeAfter,
  };
}
