import { getAiProvider } from "@/lib/ai/aiProvider";
import { buildDecisionTrace } from "@/lib/decision-trace";
import {
  buildSourceSignals,
  deriveEventTimestamps,
  deriveOperationalStatus,
  mapLegacyStageToLifecycle,
  normalizeLifecycleApplication,
} from "@/lib/lifecycle";
import { evaluatePolicyPack } from "@/lib/policy-pack";
import { scoreFriction, scoreReadiness } from "@/lib/scoring";
import { frictionLabelForScore, readinessLabelForScore } from "@/lib/scoring-engine";
import type {
  ApplicationStage,
  ApplicationWorkspace,
  ApplicantType,
  BaseApplication,
  CustomerSegment,
  DocumentChecklistItem,
  EmploymentType,
  ExistingCustomerStatus,
  FrictionLevel,
  IncomeType,
  LoanPurpose,
  ManualApplicationInput,
  NoteType,
  OccupancyType,
  RepaymentType,
  SupportNote,
  ValuationStatus,
} from "@/lib/types";
import { addDays, slugify, subtractDays } from "@/lib/utils";

const aiProvider = getAiProvider();

const firstNames = [
  "Priya",
  "Arun",
  "Emily",
  "Daniel",
  "Sophie",
  "Liam",
  "Mia",
  "Noah",
  "Ava",
  "Lucas",
  "Grace",
  "Oliver",
  "Amelia",
  "Jack",
  "Hannah",
  "Ethan",
  "Ella",
  "Ruby",
  "Harper",
  "Mason",
  "Leo",
  "Charlotte",
  "Isla",
  "James",
  "Sienna",
  "Aiden",
  "Zoe",
  "William",
  "Nina",
  "Samuel",
];

const lastNames = [
  "Mehta",
  "Carter",
  "Brooks",
  "Nguyen",
  "Patel",
  "Anderson",
  "Walker",
  "Morgan",
  "Bennett",
  "Singh",
  "Lee",
  "Taylor",
  "Johnson",
  "Murphy",
  "Wright",
];

const ownerTeams = [
  "Refinance pod",
  "Home buyer pod",
  "Investor servicing pod",
  "Direct lending operations",
  "Settlement support",
  "Retention pod",
] as const;

interface Scenario {
  purpose: LoanPurpose;
  stage: ApplicationStage;
  applicantType: ApplicantType;
  employmentType: EmploymentType;
  incomeType: IncomeType;
  customerSegment: CustomerSegment;
  occupancyType: OccupancyType;
  repaymentType: RepaymentType;
  valuationStatus: ValuationStatus;
  missingDocuments: string[];
  supportTheme: string;
  cxThemes: string[];
  customerConcern: string;
  primaryBlocker: string;
  noteType: NoteType;
  frictionLevel: FrictionLevel;
  valuationEvent?: string;
  rejectedDocumentName?: string;
  rejectedDocumentReason?: string;
}

const scenarios: Scenario[] = [
  {
    purpose: "Refinance",
    stage: "Documents pending",
    applicantType: "Joint",
    employmentType: "Mixed household",
    incomeType: "Salary + bonus",
    customerSegment: "Refinance retention",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Not required",
    missingDocuments: ["Latest payslips", "Bonus income evidence"],
    supportTheme: "Income evidence clarification",
    cxThemes: ["Income evidence", "Document guidance"],
    customerConcern: "Customer is unsure whether the uploaded payslips and bonus evidence are sufficient for refinance review.",
    primaryBlocker: "Income evidence is incomplete because the latest payslips and bonus documents are not yet assessment-ready.",
    noteType: "Web chat",
    frictionLevel: "High",
    rejectedDocumentName: "Latest payslips",
    rejectedDocumentReason: "Uploaded payslip pack is missing page two and cannot be used for assessment.",
  },
  {
    purpose: "Purchase",
    stage: "Valuation pending",
    applicantType: "Single",
    employmentType: "Permanent full-time",
    incomeType: "Salary",
    customerSegment: "First-home buyer",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Pending",
    missingDocuments: ["Valuation outcome", "Rates notice"],
    supportTheme: "Valuation timing uncertainty",
    cxThemes: ["Valuation timing", "Property step clarity"],
    customerConcern: "Customer wants clarity on valuation timing and whether the property step is holding up review.",
    primaryBlocker: "Valuation outcome and property-detail confirmation are still required before the next review step.",
    noteType: "Customer call",
    frictionLevel: "Moderate",
    valuationEvent: "Valuation ordered and awaiting outcome.",
  },
  {
    purpose: "Investment refinance",
    stage: "Customer action required",
    applicantType: "Single",
    employmentType: "Contractor",
    incomeType: "Salary + rental income",
    customerSegment: "Investor",
    occupancyType: "Investment",
    repaymentType: "Interest only",
    valuationStatus: "Not required",
    missingDocuments: ["Rental income statement", "Lease agreement"],
    supportTheme: "Investor income clarification",
    cxThemes: ["Rental income evidence", "Investor journey"],
    customerConcern: "Customer is unsure which investor rental documents are required and whether the lease evidence matches declared income.",
    primaryBlocker: "Rental income evidence is incomplete because the latest rental statement and lease evidence are still missing.",
    noteType: "Email",
    frictionLevel: "High",
  },
  {
    purpose: "Owner-occupied refinance",
    stage: "Assessment ready",
    applicantType: "Joint",
    employmentType: "Permanent full-time",
    incomeType: "Salary",
    customerSegment: "Direct owner-occupied",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Reviewed",
    missingDocuments: [],
    supportTheme: "Next-step confusion",
    cxThemes: ["Review handoff clarity", "Status messaging"],
    customerConcern: "Customer has uploaded everything and wants to know whether the file is now ready for lending review.",
    primaryBlocker: "The customer has no clear signal about what happens next after document upload and review readiness.",
    noteType: "Email",
    frictionLevel: "Low",
  },
  {
    purpose: "Top-up",
    stage: "In progress",
    applicantType: "Single",
    employmentType: "Permanent part-time",
    incomeType: "Salary",
    customerSegment: "Top-up",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Booked",
    missingDocuments: ["Credit card statements", "Personal loan statements"],
    supportTheme: "Liability clarification",
    cxThemes: ["Liability reconciliation", "Assessment preparation"],
    customerConcern: "Customer does not understand why existing card and personal-loan balances still need to be reconciled.",
    primaryBlocker: "Existing liabilities still need clarification because current debt statements have not been provided.",
    noteType: "Customer call",
    frictionLevel: "Moderate",
    valuationEvent: "Desktop valuation booked.",
  },
  {
    purpose: "First-home buyer",
    stage: "Documents pending",
    applicantType: "Joint",
    employmentType: "Permanent full-time",
    incomeType: "Salary",
    customerSegment: "First-home buyer",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Not required",
    missingDocuments: ["Second applicant identity verification", "Partner payslips"],
    supportTheme: "Joint applicant completion",
    cxThemes: ["Joint applicant completion", "Identity and income"],
    customerConcern: "One applicant has completed their tasks but the second applicant still has missing identity and income steps.",
    primaryBlocker: "The joint application cannot progress until the second applicant completes identity and income evidence requirements.",
    noteType: "Web chat",
    frictionLevel: "Moderate",
  },
  {
    purpose: "Refinance",
    stage: "Lending specialist review",
    applicantType: "Single",
    employmentType: "Self-employed",
    incomeType: "Business income",
    customerSegment: "Refinance retention",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Received",
    missingDocuments: ["Business activity statements"],
    supportTheme: "Self-employed income verification",
    cxThemes: ["Self-employed income", "Assessment readiness"],
    customerConcern: "Customer is checking whether the submitted self-employed income documents are enough for lending review.",
    primaryBlocker: "Self-employed income evidence still needs clarification before the file can move through assessment review.",
    noteType: "Lending specialist note",
    frictionLevel: "Moderate",
  },
  {
    purpose: "Purchase",
    stage: "Settlement preparation",
    applicantType: "Joint",
    employmentType: "Permanent full-time",
    incomeType: "Salary",
    customerSegment: "Direct owner-occupied",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Reviewed",
    missingDocuments: ["Insurance certificate", "Solicitor details"],
    supportTheme: "Settlement timing uncertainty",
    cxThemes: ["Settlement readiness", "Late-stage timing"],
    customerConcern: "Customer is anxious about settlement timing and still needs clarity on the final legal and insurance steps.",
    primaryBlocker: "Settlement checklist is incomplete because insurance and solicitor details are still outstanding.",
    noteType: "Settlement note",
    frictionLevel: "Moderate",
  },
  {
    purpose: "Owner-occupied refinance",
    stage: "Dormant / abandoned",
    applicantType: "Single",
    employmentType: "Permanent full-time",
    incomeType: "Salary",
    customerSegment: "Direct owner-occupied",
    occupancyType: "Owner occupied",
    repaymentType: "Principal and interest",
    valuationStatus: "Not required",
    missingDocuments: ["Payout statement", "Latest payslips"],
    supportTheme: "Dormant after document request",
    cxThemes: ["Dormant recovery", "Refinance rescue"],
    customerConcern: "Customer has stopped responding after repeated requests for missing refinance evidence.",
    primaryBlocker: "The application has gone quiet after document requests for payout and income evidence.",
    noteType: "Email",
    frictionLevel: "High",
  },
  {
    purpose: "Investment refinance",
    stage: "Started",
    applicantType: "Single",
    employmentType: "Contractor",
    incomeType: "Rental income",
    customerSegment: "Investor",
    occupancyType: "Investment",
    repaymentType: "Interest only",
    valuationStatus: "Not required",
    missingDocuments: ["Payout statement", "Existing loan statement"],
    supportTheme: "Refinance payout clarification",
    cxThemes: ["Refinance payout", "Early-stage refinance"],
    customerConcern: "Customer has started the journey but does not understand the refinance payout evidence required before review.",
    primaryBlocker: "The refinance file is missing payout and existing-loan evidence needed to confirm the discharge position.",
    noteType: "Internal note",
    frictionLevel: "Low",
    rejectedDocumentName: "Existing loan statement",
    rejectedDocumentReason: "Uploaded statement was a screenshot and did not show the formal lender balance position.",
  },
];

function nameForIndex(index: number, joint: boolean) {
  const first = firstNames[index % firstNames.length];
  const second = firstNames[(index + 7) % firstNames.length];
  const last = lastNames[index % lastNames.length];
  return joint ? `${first} and ${second} ${last}` : `${first} ${last}`;
}

function documentFromName(name: string): Pick<DocumentChecklistItem, "type" | "customerGuidanceNote"> {
  if (name.toLowerCase().includes("payslip")) {
    return {
      type: "Payslips",
      customerGuidanceNote: "Provide the latest two payslips for each relevant applicant.",
    };
  }

  if (name.toLowerCase().includes("bonus")) {
    return {
      type: "Employment income evidence",
      customerGuidanceNote: "Upload evidence showing how bonus income has been paid.",
    };
  }

  if (name.toLowerCase().includes("business activity")) {
    return {
      type: "Employment income evidence",
      customerGuidanceNote: "Upload the latest business activity statements used to support self-employed income.",
    };
  }

  if (name.toLowerCase().includes("payout")) {
    return {
      type: "Payout statement",
      customerGuidanceNote: "Request a current payout statement from the existing lender.",
    };
  }

  if (name.toLowerCase().includes("rental")) {
    return {
      type: "Rental income evidence",
      customerGuidanceNote: "Upload a current rental statement or agent ledger.",
    };
  }

  if (name.toLowerCase().includes("lease")) {
    return {
      type: "Rental income evidence",
      customerGuidanceNote: "Upload the current signed lease agreement for the investment property.",
    };
  }

  if (name.toLowerCase().includes("valuation")) {
    return {
      type: "Property/valuation information",
      customerGuidanceNote: "No customer action is required while the valuation is pending.",
    };
  }

  if (name.toLowerCase().includes("contract")) {
    return {
      type: "Contract of sale",
      customerGuidanceNote: "Provide the signed contract of sale.",
    };
  }

  if (name.toLowerCase().includes("solicitor")) {
    return {
      type: "Other",
      customerGuidanceNote: "Provide the acting solicitor or conveyancer details for settlement coordination.",
    };
  }

  if (name.toLowerCase().includes("second applicant identity")) {
    return {
      type: "Identity verification",
      customerGuidanceNote: "Ask the second applicant to complete identity verification in the application portal.",
    };
  }

  if (name.toLowerCase().includes("partner payslip")) {
    return {
      type: "Payslips",
      customerGuidanceNote: "Upload the latest payslips for the second applicant.",
    };
  }

  if (name.toLowerCase().includes("insurance")) {
    return {
      type: "Insurance",
      customerGuidanceNote: "Provide the current certificate of currency.",
    };
  }

  if (name.toLowerCase().includes("bank") || name.toLowerCase().includes("saving")) {
    return {
      type: "Bank statements",
      customerGuidanceNote: "Upload the latest account statements showing salary or savings movement.",
    };
  }

  if (
    name.toLowerCase().includes("credit card") ||
    name.toLowerCase().includes("personal loan") ||
    name.toLowerCase().includes("liability")
  ) {
    return {
      type: "Other",
      customerGuidanceNote: "Provide the latest liability statement so the debt position can be reconciled.",
    };
  }

  return {
    type: "Other",
    customerGuidanceNote: "Provide the requested lender evidence in PDF format.",
  };
}

function generateDocuments(
  id: string,
  scenario: Scenario,
  lastActivityDate: string,
): DocumentChecklistItem[] {
  const defaults: DocumentChecklistItem[] = [
    {
      id: `${id}-identity`,
      type: "Identity verification",
      name: "Identity verification",
      status: "Reviewed",
      required: true,
      blocker: false,
      customerGuidanceNote: "Identity verification has been completed.",
      sourceEvidenceNote: "Digital ID verified.",
      lastRequestedDate: subtractDays(lastActivityDate, 8),
      receivedDate: subtractDays(lastActivityDate, 7),
      reviewedDate: subtractDays(lastActivityDate, 6),
    },
    {
      id: `${id}-rates`,
      type: "Rates notice",
      name: "Rates notice",
      status: scenario.occupancyType === "Owner occupied" ? "Reviewed" : "Not applicable",
      required: scenario.occupancyType === "Owner occupied",
      blocker: false,
      customerGuidanceNote: "Rates notice confirms the security address.",
      sourceEvidenceNote: "Property detail verified.",
      lastRequestedDate: subtractDays(lastActivityDate, 9),
      receivedDate: subtractDays(lastActivityDate, 8),
      reviewedDate: subtractDays(lastActivityDate, 7),
    },
  ];

  const blockers = scenario.missingDocuments.map((name, index) => {
    const metadata = documentFromName(name);

    return {
      id: `${id}-missing-${index}`,
      type: metadata.type,
      name,
      status:
        name === scenario.rejectedDocumentName
          ? "Rejected"
          : name === "Valuation outcome"
            ? "Requested"
            : index === 0
              ? "Missing"
              : index === 1
                ? "Requested"
                : "Received",
      required: true,
      blocker: true,
      customerGuidanceNote: metadata.customerGuidanceNote,
      sourceEvidenceNote:
        name === "Valuation outcome"
          ? "Valuation ordered, awaiting lender outcome."
          : "Still required to progress the file to the next review step.",
      lastRequestedDate: subtractDays(lastActivityDate, 3 + index),
      receivedDate:
        name === scenario.rejectedDocumentName || index >= 2
          ? subtractDays(lastActivityDate, 1 + index)
          : undefined,
      reviewedDate: undefined,
      rejectionReason:
        name === scenario.rejectedDocumentName
          ? scenario.rejectedDocumentReason
          : undefined,
    } satisfies DocumentChecklistItem;
  });

  const reviewedExtras: DocumentChecklistItem[] = [
    {
      id: `${id}-bank`,
      type: "Bank statements",
      name: "Primary transaction statements",
      status: scenario.missingDocuments.includes("Bank statements") ? "Missing" : "Reviewed",
      required: true,
      blocker: scenario.missingDocuments.includes("Bank statements"),
      customerGuidanceNote: "Show recent transaction history for income or savings verification.",
      sourceEvidenceNote: scenario.missingDocuments.includes("Bank statements")
        ? "Still outstanding."
        : "Reviewed by customer operations.",
      lastRequestedDate: subtractDays(lastActivityDate, 6),
      receivedDate: scenario.missingDocuments.includes("Bank statements")
        ? undefined
        : subtractDays(lastActivityDate, 4),
      reviewedDate: scenario.missingDocuments.includes("Bank statements")
        ? undefined
        : subtractDays(lastActivityDate, 3),
    },
  ];

  return [
    ...defaults,
    ...blockers,
    ...(!scenario.missingDocuments.includes("Bank statements") ? reviewedExtras : []),
  ];
}

function generateSupportNotes(
  id: string,
  scenario: Scenario,
  lastActivityDate: string,
  contactCount: number,
): SupportNote[] {
  const notes: SupportNote[] = [
    {
      id: `${id}-support-1`,
      date: subtractDays(lastActivityDate, 1),
      noteType: scenario.noteType,
      channel:
        scenario.noteType === "Customer call"
          ? "Phone"
          : scenario.noteType === "Web chat"
            ? "Web chat"
            : "Email",
      summary: scenario.customerConcern,
      customerConcern: scenario.customerConcern,
      promisedAction: `Provide a clear update about ${scenario.primaryBlocker.toLowerCase()}`,
      followUpRequired: true,
      frictionLevel: scenario.frictionLevel,
      linkedStage: scenario.stage,
      cxTheme: scenario.supportTheme,
      unresolvedQuestion: "What is the exact next step and when will it happen?",
      escalationCandidate: scenario.frictionLevel === "High",
    },
  ];

  if (contactCount >= 3) {
    notes.push({
      id: `${id}-support-2`,
      date: lastActivityDate,
      noteType: "Internal note",
      channel: "Internal",
      summary: "Repeated contact indicates growing customer friction.",
      customerConcern: "Customer has repeated the same question across channels.",
      promisedAction: "Offer a callback or provide a more specific written follow-up.",
      followUpRequired: scenario.stage !== "Settled",
      frictionLevel: scenario.frictionLevel === "Low" ? "Moderate" : scenario.frictionLevel,
      linkedStage: scenario.stage,
      cxTheme: scenario.supportTheme,
      unresolvedQuestion: "Has the latest guidance answered the blocker clearly enough?",
      escalationCandidate: scenario.frictionLevel !== "Low",
    });
  }

  return notes;
}

function generateJourney(
  id: string,
  scenario: Scenario,
  createdAt: string,
  lastActivityDate: string,
): BaseApplication["journey"] {
  const base: BaseApplication["journey"] = [
    {
      id: `${id}-journey-1`,
      date: createdAt,
      type: "stage",
      title: "Application started",
      detail: "Customer began the direct digital home-loan journey online.",
      stage: "Started",
    },
    {
      id: `${id}-journey-2`,
      date: addDays(createdAt, 2),
      type: "customer",
      title: "Customer details captured",
      detail: "Core application details and property information were entered.",
      stage: "In progress",
    },
    {
      id: `${id}-journey-3`,
      date: subtractDays(lastActivityDate, 2),
      type: "document",
      title: "Document request updated",
      detail: scenario.primaryBlocker,
      stage: scenario.stage,
    },
    {
      id: `${id}-journey-4`,
      date: lastActivityDate,
      type: "support",
      title: "Latest support interaction",
      detail: scenario.customerConcern,
      stage: scenario.stage,
    },
  ];

  if (scenario.valuationEvent) {
    base.push({
      id: `${id}-journey-5`,
      date: subtractDays(lastActivityDate, 1),
      type: "valuation",
      title: "Valuation event",
      detail: scenario.valuationEvent,
      stage: scenario.stage,
    });
  }

  base.push({
    id: `${id}-journey-6`,
    date: lastActivityDate,
    type: "follow-up",
    title: "Current stuck point",
    detail: scenario.primaryBlocker,
    stage: scenario.stage,
  });

  return base;
}

function buildApplication({
  id: explicitId,
  customerName,
  index,
  scenario,
  requestedAmount,
  propertyValue,
  daysInCurrentStage,
  lastActivityDate,
  ownerTeam,
  contactCount,
  existingCustomerStatus,
  sourceTag,
}: {
  id?: string;
  customerName: string;
  index: number;
  scenario: Scenario;
  requestedAmount: number;
  propertyValue: number;
  daysInCurrentStage: number;
  lastActivityDate: string;
  ownerTeam: string;
  contactCount: number;
  existingCustomerStatus: ExistingCustomerStatus;
  sourceTag?: BaseApplication["sourceTag"];
}) {
  const id = explicitId ?? slugify(customerName);
  const estimatedLvr = Math.round((requestedAmount / propertyValue) * 100);
  const createdAt = subtractDays(lastActivityDate, daysInCurrentStage + 4);
  const lifecycleStage = mapLegacyStageToLifecycle(scenario.stage);
  const eventTimestamps = deriveEventTimestamps({
    createdAt,
    lastCustomerActivityDate: lastActivityDate,
    stage: scenario.stage,
    daysInCurrentStage,
  });

  const application: BaseApplication = {
    id,
    customerProfile: {
      customerName,
      applicantType: scenario.applicantType,
      existingCustomerStatus,
      contactPreference: index % 3 === 0 ? "Email" : index % 3 === 1 ? "Phone" : "Web chat",
      employmentType: scenario.employmentType,
      incomeType: scenario.incomeType,
      customerSegment: scenario.customerSegment,
      loanPurpose: scenario.purpose,
      keyCustomerGoal:
        scenario.purpose === "Purchase" || scenario.purpose === "First-home buyer"
          ? "Progress confidently toward settlement with clear milestones."
          : "Move to lending-review readiness with less admin and less delay.",
      keyCustomerConcern: scenario.customerConcern,
      preferredSupportChannel: index % 2 === 0 ? "Email then callback" : "Phone then email summary",
      sentimentNote:
        scenario.frictionLevel === "High"
          ? "Customer intent is weakening because the next step feels unclear."
          : "Customer remains engaged but needs clearer operational guidance.",
    },
    loanRequest: {
      loanPurpose: scenario.purpose,
      requestedAmount,
      estimatedPropertyValue: propertyValue,
      estimatedLvr,
      repaymentType: scenario.repaymentType,
      occupancyType: scenario.occupancyType,
      refinanceLender:
        scenario.purpose.toLowerCase().includes("refinance")
          ? index % 2 === 0
            ? "Current major lender"
            : "Existing non-bank lender"
          : undefined,
      settlementUrgency:
        scenario.stage === "Settlement preparation"
          ? "Immediate"
          : scenario.stage === "Dormant / abandoned"
            ? "Past preferred timing window"
            : "Within the next 2 to 4 weeks",
      statedRepaymentSource:
        scenario.incomeType === "Business income"
          ? "Business income"
          : scenario.incomeType === "Salary + rental income"
            ? "PAYG salary plus rental income"
            : scenario.incomeType,
      valuationStatus: scenario.valuationStatus,
      applicationOwnerTeam: ownerTeam,
    },
    stage: scenario.stage,
    lifecycleStage,
    operationalStatus: "On track",
    currentBlocker: scenario.primaryBlocker,
    createdAt,
    eventTimestamps,
    daysInCurrentStage,
    ownerTeam,
    lastCustomerActivityDate: lastActivityDate,
    contactCount,
    valuationStatus: scenario.valuationStatus,
    customerConcern: scenario.customerConcern,
    primaryBlocker: scenario.primaryBlocker,
    supportTheme: scenario.supportTheme,
    slaStatus:
      daysInCurrentStage >= 8
        ? "Breached"
        : daysInCurrentStage >= 5
          ? "Watch"
          : "On track",
    missingDocuments: scenario.missingDocuments,
    journey: generateJourney(id, scenario, createdAt, lastActivityDate),
    documents: generateDocuments(id, scenario, lastActivityDate),
    supportNotes: generateSupportNotes(id, scenario, lastActivityDate, contactCount),
    cxThemes: scenario.cxThemes,
    stageNotes: [
      "Direct digital journey supported by customer and lending operations teams.",
      `Current operational focus is ${scenario.primaryBlocker.toLowerCase()}`,
    ],
    sourceTag,
    sourceSignals: [],
    auditEvents: [],
  };

  const operationalStatus = deriveOperationalStatus(application);
  const normalizedApplication = {
    ...application,
    operationalStatus,
  };

  return normalizeLifecycleApplication({
    ...normalizedApplication,
    sourceSignals: buildSourceSignals(normalizedApplication),
  });
}

function makeUniqueId(baseId: string, usedIds: Set<string>) {
  let candidate = baseId;
  let suffix = 2;

  while (usedIds.has(candidate)) {
    candidate = `${baseId}-${suffix}`;
    suffix += 1;
  }

  usedIds.add(candidate);
  return candidate;
}

function renameNestedId(value: string, previousId: string, nextId: string) {
  if (!value.startsWith(previousId)) {
    return value;
  }

  return `${nextId}${value.slice(previousId.length)}`;
}

function rekeyApplication(application: BaseApplication, nextId: string): BaseApplication {
  if (application.id === nextId) {
    return application;
  }

  return {
    ...application,
    id: nextId,
    documents: application.documents.map((document) => ({
      ...document,
      id: renameNestedId(document.id, application.id, nextId),
    })),
    journey: application.journey.map((event) => ({
      ...event,
      id: renameNestedId(event.id, application.id, nextId),
    })),
    supportNotes: application.supportNotes.map((note) => ({
      ...note,
      id: renameNestedId(note.id, application.id, nextId),
    })),
    sourceSignals: (application.sourceSignals ?? []).map((signal) => ({
      ...signal,
      id: renameNestedId(signal.id, application.id, nextId),
      sourceRecordId: signal.sourceRecordId.replace(application.id, nextId),
      sourceEventId: signal.sourceEventId?.replace(application.id, nextId),
    })),
    auditEvents: (application.auditEvents ?? []).map((event) => ({
      ...event,
      id: renameNestedId(event.id, application.id, nextId),
      sourceSignalIds: event.sourceSignalIds.map((signalId) =>
        renameNestedId(signalId, application.id, nextId),
      ),
    })),
  };
}

export function normalizeApplications(applications: BaseApplication[]) {
  const usedIds = new Set<string>();

  return applications.map((application) => {
    const baseId = application.id || slugify(application.customerProfile.customerName);
    const nextId = makeUniqueId(baseId, usedIds);
    return normalizeLifecycleApplication(rekeyApplication(application, nextId));
  });
}

function baseScenarioApplications(): BaseApplication[] {
  const seeded: BaseApplication[] = [];
  const usedIds = new Set<string>();

  seeded.push(
    buildApplication({
      id: makeUniqueId(slugify("Priya and Arun Mehta"), usedIds),
      customerName: "Priya and Arun Mehta",
      index: 0,
      scenario: scenarios[0],
      requestedAmount: 820000,
      propertyValue: 1350000,
      daysInCurrentStage: 5,
      lastActivityDate: "2026-07-18",
      ownerTeam: "Refinance pod",
      contactCount: 3,
      existingCustomerStatus: "New to lender",
      sourceTag: "Synthetic demo data",
    }),
  );

  seeded.push(
    buildApplication({
      id: makeUniqueId(slugify("Emily Carter"), usedIds),
      customerName: "Emily Carter",
      index: 1,
      scenario: scenarios[1],
      requestedAmount: 620000,
      propertyValue: 775000,
      daysInCurrentStage: 3,
      lastActivityDate: "2026-07-20",
      ownerTeam: "Home buyer pod",
      contactCount: 2,
      existingCustomerStatus: "New to lender",
      sourceTag: "Synthetic demo data",
    }),
  );

  seeded.push(
    buildApplication({
      id: makeUniqueId(slugify("Daniel Brooks"), usedIds),
      customerName: "Daniel Brooks",
      index: 2,
      scenario: scenarios[2],
      requestedAmount: 910000,
      propertyValue: 1250000,
      daysInCurrentStage: 8,
      lastActivityDate: "2026-07-14",
      ownerTeam: "Investor servicing pod",
      contactCount: 4,
      existingCustomerStatus: "Existing customer",
      sourceTag: "Synthetic demo data",
    }),
  );

  for (let index = 3; index < 15; index += 1) {
    const scenario = scenarios[index % scenarios.length];
    const joint = scenario.applicantType === "Joint";
    const customerName = nameForIndex(index, joint);
    const requestedAmount = 460000 + ((index * 37000) % 580000);
    const propertyValue = Math.max(
      requestedAmount + 110000,
      requestedAmount + 110000 + ((index * 41000) % 640000),
    );
    const daysInCurrentStage =
      scenario.stage === "Dormant / abandoned"
        ? 9 + (index % 8)
        : scenario.stage === "Settlement preparation"
          ? 2 + (index % 4)
          : 1 + (index % 9);
    const lastActivityDate = subtractDays("2026-07-21", Math.min(daysInCurrentStage, 9));
    const ownerTeam = ownerTeams[index % ownerTeams.length];
    const contactCount =
      scenario.frictionLevel === "High"
        ? 3 + (index % 3)
        : scenario.frictionLevel === "Moderate"
          ? 2 + (index % 2)
          : 1 + (index % 2);

    seeded.push(
      buildApplication({
        id: makeUniqueId(slugify(customerName), usedIds),
        customerName,
        index,
        scenario,
        requestedAmount,
        propertyValue,
        daysInCurrentStage,
        lastActivityDate,
        ownerTeam,
        contactCount,
        existingCustomerStatus: index % 4 === 0 ? "Existing customer" : "New to lender",
        sourceTag: "Synthetic demo data",
      }),
    );
  }

  return seeded;
}

export const seedApplications = baseScenarioApplications();

export function createImportedApplication(input: ManualApplicationInput, sourceTag: BaseApplication["sourceTag"]) {
  const scenario = scenarios.find((item) => item.stage === input.stage) ?? scenarios[0];

  return buildApplication({
    customerName: input.customerName,
    index: Math.max(60, seedApplications.length + Math.round(input.requestedAmount % 17)),
    scenario: {
      ...scenario,
      purpose: input.loanPurpose,
      stage: input.stage,
      applicantType: input.applicantType,
      valuationStatus: input.valuationStatus,
      missingDocuments: input.missingDocuments
        ? input.missingDocuments.split("|").map((item) => item.trim()).filter(Boolean)
        : scenario.missingDocuments,
      customerConcern: input.supportNotes || scenario.customerConcern,
      primaryBlocker: input.primaryBlocker,
    },
    requestedAmount: input.requestedAmount,
    propertyValue: input.propertyValue,
    daysInCurrentStage: input.daysInStage,
    lastActivityDate: input.lastActivityDate,
    ownerTeam: input.ownerTeam,
    contactCount: input.contactCount ?? 1,
    existingCustomerStatus: "New to lender",
    sourceTag,
  });
}

function cleanPersistedRecommendedAction(action?: string | null) {
  const trimmed = action?.trim();

  if (!trimmed) {
    return undefined;
  }

  const lower = trimmed.toLowerCase();
  const implementationLeak =
    lower.includes("supabase") ||
    lower.includes("normalized core") ||
    lower.includes("normalized table") ||
    lower.includes("normalized source") ||
    lower.includes("persisted record") ||
    lower.includes("database record") ||
    lower.includes("foundation table");

  return implementationLeak
    ? "Review the file and confirm the next customer or lending-team action."
    : trimmed;
}

export function deriveApplication(application: BaseApplication): ApplicationWorkspace {
  const normalizedApplication = normalizeLifecycleApplication(application);
  const calculatedReadiness = scoreReadiness(normalizedApplication);
  const calculatedFriction = scoreFriction(normalizedApplication);
  const persistedState = normalizedApplication.persistedOperatingState;
  const persistedRecommendedAction = cleanPersistedRecommendedAction(
    persistedState?.recommendedAction,
  );
  const readiness = persistedState
    ? {
        ...calculatedReadiness,
        percentage: persistedState.readinessScore,
        label: readinessLabelForScore(persistedState.readinessScore),
        criticalBlockers:
          normalizedApplication.missingDocuments.length > 0
            ? normalizedApplication.missingDocuments
            : [],
        mustHappenNext:
          normalizedApplication.missingDocuments.length > 0
            ? calculatedReadiness.mustHappenNext
            : ["Human reviewer confirms the file is ready for lending review handoff."],
        evidence: [
          `Current operating readiness score: ${persistedState.readinessScore}%.`,
          ...calculatedReadiness.evidence.slice(0, 3),
        ],
      }
    : calculatedReadiness;
  const friction = persistedState
    ? {
        ...calculatedFriction,
        score: persistedState.frictionScore,
        label: frictionLabelForScore(persistedState.frictionScore),
        primaryReason: `Current operating friction score: ${persistedState.frictionScore}.`,
      }
    : calculatedFriction;
  const nextBestActions = aiProvider
    .generateNextBestActions(normalizedApplication)
    .map((action) => ({
      ...action,
      title: persistedRecommendedAction ?? action.title,
      reason: persistedState
        ? `Latest operating rules place this file in ${persistedState.operatingQueue}.`
        : action.reason,
      status: normalizedApplication.actionOverrides?.[action.id] ?? action.status,
    }));
  const policyEvaluations = evaluatePolicyPack(normalizedApplication);
  const decisionTrace = buildDecisionTrace({
    application: normalizedApplication,
    readiness,
    friction,
    nextBestActions,
    policyEvaluations,
  });

  if (persistedState) {
    decisionTrace.calculatedResult.operatingQueue = persistedState.operatingQueue;
    decisionTrace.recommendedAction.action =
      persistedRecommendedAction ?? decisionTrace.recommendedAction.action;
  }

  return {
    ...normalizedApplication,
    readiness,
    friction,
    nextBestActions,
    supportIntelligence: aiProvider.analyseSupportNotes(normalizedApplication),
    followUpDraft: aiProvider.generateCustomerFollowUpDraft(normalizedApplication),
    policyEvaluations,
    decisionTrace,
  };
}

export function deriveApplications(applications: BaseApplication[]) {
  return applications.map(deriveApplication);
}
