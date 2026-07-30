export const today = "2026-07-28";

export const applicationStages = [
  "Started",
  "In progress",
  "Documents pending",
  "Customer action required",
  "Lending specialist review",
  "Valuation pending",
  "Assessment ready",
  "Settlement preparation",
  "Settled",
  "Dormant / abandoned",
] as const;

export const lifecycleStages = [
  "Application started",
  "Submitted",
  "Evidence and verification",
  "Ready for lending review",
  "Lending review and conditions",
  "Settlement",
  "Settled",
] as const;

export const operationalStatuses = [
  "On track",
  "Customer action required",
  "Lender action required",
  "Third-party action required",
  "Ready for review",
  "SLA breached",
  "Dormant",
  "Withdrawn",
] as const;

export const readinessLabels = [
  "Not ready",
  "Customer action required",
  "Lending review ready",
  "Settlement prep ready",
] as const;

export const frictionLabels = [
  "Low friction",
  "Moderate friction",
  "High friction",
  "At risk of abandonment",
] as const;

export const slaStatuses = ["On track", "Watch", "Breached"] as const;

export const loanPurposes = [
  "Refinance",
  "Purchase",
  "First-home buyer",
  "Investment refinance",
  "Owner-occupied refinance",
  "Top-up",
] as const;

export type ApplicationStage = (typeof applicationStages)[number];
export type LifecycleStage = (typeof lifecycleStages)[number];
export type OperationalStatus = (typeof operationalStatuses)[number];
export type ReadinessLabel = (typeof readinessLabels)[number];
export type FrictionLabel = (typeof frictionLabels)[number];
export type SlaStatus = (typeof slaStatuses)[number];
export type LoanPurpose = (typeof loanPurposes)[number];

export type ApplicantType = "Single" | "Joint";
export type ExistingCustomerStatus = "Existing customer" | "New to lender";
export type ContactPreference = "Email" | "Phone" | "Web chat";
export type EmploymentType =
  | "Permanent full-time"
  | "Permanent part-time"
  | "Self-employed"
  | "Contractor"
  | "Mixed household";
export type IncomeType =
  | "Salary"
  | "Salary + bonus"
  | "Rental income"
  | "Salary + rental income"
  | "Business income";
export type CustomerSegment =
  | "Refinance retention"
  | "First-home buyer"
  | "Investor"
  | "Top-up"
  | "Direct owner-occupied";
export type RepaymentType = "Principal and interest" | "Interest only";
export type OccupancyType = "Owner occupied" | "Investment";
export type ValuationStatus =
  | "Not required"
  | "Pending"
  | "Booked"
  | "Received"
  | "Reviewed";

export type DocumentType =
  | "Identity verification"
  | "Payslips"
  | "Employment income evidence"
  | "Bank statements"
  | "Existing loan statement"
  | "Payout statement"
  | "Rates notice"
  | "Contract of sale"
  | "Rental income evidence"
  | "Property/valuation information"
  | "Insurance"
  | "Other";

export type DocumentStatus =
  | "Required"
  | "Requested"
  | "Received"
  | "Reviewed"
  | "Missing"
  | "Not applicable"
  | "Rejected";

export type NoteType =
  | "Customer call"
  | "Web chat"
  | "Email"
  | "Internal note"
  | "Lending specialist note"
  | "Valuation note"
  | "Settlement note";

export type FrictionLevel = "Low" | "Moderate" | "High";
export type ActionPriority = "Low" | "Medium" | "High" | "Critical";
export type ActionStatus =
  | "Suggested"
  | "Accepted"
  | "Completed"
  | "Dismissed";
export type DataSource =
  | "Synthetic demo data"
  | "Synthetic LOS"
  | "Uploaded CSV"
  | "Uploaded JSON"
  | "Manual entry";
export type SourceSystem =
  | "Mock LOS"
  | "Mock CRM"
  | "Mock document portal"
  | "Mock valuation provider"
  | "Mock support desk"
  | "Synthetic seed generator"
  | "Manual import";
export type PolicyRuleSeverity = "hard-stop" | "review" | "information";
export type PolicyRuleResult = "meets" | "does-not-meet" | "review" | "not-evaluated";
export type FrictionReasonKey =
  | "income-evidence-incomplete"
  | "refinance-payout-missing"
  | "valuation-timing-uncertainty"
  | "rental-income-evidence-missing"
  | "next-step-after-upload-unclear"
  | "document-rejected-not-assessment-ready"
  | "joint-applicant-information-incomplete"
  | "existing-liabilities-need-clarification"
  | "settlement-timing-uncertainty"
  | "application-dormant-after-document-request";

export interface CustomerProfile {
  customerName: string;
  applicantType: ApplicantType;
  existingCustomerStatus: ExistingCustomerStatus;
  contactPreference: ContactPreference;
  employmentType: EmploymentType;
  incomeType: IncomeType;
  customerSegment: CustomerSegment;
  loanPurpose: LoanPurpose;
  keyCustomerGoal: string;
  keyCustomerConcern: string;
  preferredSupportChannel: string;
  sentimentNote: string;
}

export interface LoanRequest {
  loanPurpose: LoanPurpose;
  requestedAmount: number;
  estimatedPropertyValue: number;
  estimatedLvr: number;
  repaymentType: RepaymentType;
  occupancyType: OccupancyType;
  refinanceLender?: string;
  settlementUrgency: string;
  statedRepaymentSource: string;
  valuationStatus: ValuationStatus;
  applicationOwnerTeam: string;
}

export type JourneyEventType =
  | "stage"
  | "customer"
  | "support"
  | "document"
  | "valuation"
  | "follow-up";

export interface JourneyEvent {
  id: string;
  date: string;
  type: JourneyEventType;
  title: string;
  detail: string;
  stage: ApplicationStage;
}

export interface ApplicationEventTimestamps {
  applicationStartedAt: string;
  submittedAt?: string;
  evidenceCompleteAt?: string;
  reviewReadyAt?: string;
  offerIssuedAt?: string;
  settlementReadyAt?: string;
  settledAt?: string;
  withdrawnAt?: string;
}

export interface SourceSignal {
  id: string;
  sourceSystem: SourceSystem;
  sourceRecordId: string;
  sourceEventId?: string;
  field: string;
  value: string;
  capturedAt: string;
  ingestedAt: string;
  dataClassification: "Synthetic demo" | "Customer operations" | "Document metadata" | "Support interaction";
  isSynthetic: boolean;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: "System" | "Human reviewer";
  action: string;
  summary: string;
  sourceSignalIds: string[];
}

export interface IntegratedApplicationMetadata {
  sourceEvents: Array<{
    id: string;
    eventType: string;
    sourceSystem: string;
    sourceRecordId: string;
    processingStatus: string;
    processingError?: string | null;
    eventTimestamp: string;
    processedAt?: string | null;
    createdAt: string;
  }>;
  policyEvaluations: Array<{
    id: string;
    ruleId: string;
    ruleName: string;
    result: string;
    contributionType?: string | null;
    contributionValue?: number | null;
    rationale?: string | null;
    evaluatedAt: string;
    sourceEventId?: string | null;
  }>;
  decisionTraces: Array<{
    id: string;
    sourceEventId?: string | null;
    previousState: Record<string, unknown>;
    newState: Record<string, unknown>;
    rulesTriggered: Array<{
      ruleId: string;
      ruleName: string;
      conditionEvaluated: string;
      result: string;
      contribution: string;
      contributionValue?: number;
      contributionType?: string;
      rationale: string;
    }>;
    recommendedAction?: string | null;
    createdAt: string;
  }>;
  auditEvents: Array<{
    id: string;
    sourceEventId?: string | null;
    eventType: string;
    description: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
  }>;
  lastSyncedAt: string;
}

export interface PersistedOperatingState {
  readinessScore: number;
  frictionScore: number;
  operatingQueue: string;
  recommendedAction?: string;
}

export interface DocumentChecklistItem {
  id: string;
  type: DocumentType;
  name: string;
  status: DocumentStatus;
  required: boolean;
  blocker: boolean;
  customerGuidanceNote: string;
  sourceEvidenceNote: string;
  lastRequestedDate?: string;
  receivedDate?: string;
  reviewedDate?: string;
  rejectionReason?: string;
}

export interface SupportNote {
  id: string;
  date: string;
  noteType: NoteType;
  channel: string;
  summary: string;
  customerConcern: string;
  promisedAction: string;
  followUpRequired: boolean;
  frictionLevel: FrictionLevel;
  linkedStage: ApplicationStage;
  cxTheme: string;
  unresolvedQuestion?: string;
  escalationCandidate?: boolean;
}

export interface BaseApplication {
  id: string;
  customerProfile: CustomerProfile;
  loanRequest: LoanRequest;
  stage: ApplicationStage;
  lifecycleStage: LifecycleStage;
  operationalStatus: OperationalStatus;
  currentBlocker: string;
  createdAt: string;
  eventTimestamps: ApplicationEventTimestamps;
  daysInCurrentStage: number;
  ownerTeam: string;
  lastCustomerActivityDate: string;
  contactCount: number;
  valuationStatus: ValuationStatus;
  customerConcern: string;
  primaryBlocker: string;
  supportTheme: string;
  slaStatus: SlaStatus;
  missingDocuments: string[];
  journey: JourneyEvent[];
  documents: DocumentChecklistItem[];
  supportNotes: SupportNote[];
  cxThemes: string[];
  stageNotes: string[];
  actionOverrides?: Record<string, ActionStatus>;
  sourceTag?: DataSource;
  sourceSignals: SourceSignal[];
  auditEvents: AuditEvent[];
  integratedMetadata?: IntegratedApplicationMetadata;
  persistedOperatingState?: PersistedOperatingState;
}

export interface ReadinessAssessment {
  percentage: number;
  label: ReadinessLabel;
  criticalBlockers: string[];
  secondaryBlockers: string[];
  mustHappenNext: string[];
  evidence: string[];
}

export interface FrictionAssessment {
  score: number;
  label: FrictionLabel;
  primaryReason: string;
  secondaryReasons: string[];
  topDrivers: string[];
  affectedMetric: string;
  suggestedIntervention: string;
  urgency: "Monitor" | "Act this week" | "Priority follow-up" | "Immediate rescue";
  ownerTeam: string;
}

export interface NextBestAction {
  id: string;
  title: string;
  reason: string;
  priority: ActionPriority;
  suggestedOwner: string;
  customerImpact: string;
  metricImpacted: string;
  draftCustomerMessage?: string;
  dueDate?: string;
  status: ActionStatus;
}

export interface RuleTrace {
  ruleId: string;
  ruleName: string;
  condition: string;
  result: "met" | "not-met" | "review" | "not-evaluated";
  contributionType: "readiness" | "friction" | "priority" | "policy";
  contribution: string;
  rationale: string;
  sourceSignalIds: string[];
}

export interface DecisionTrace {
  sourceSignals: SourceSignal[];
  rulesTriggered: RuleTrace[];
  calculatedResult: {
    readiness: string;
    friction: string;
    priority: ActionPriority;
    operatingQueue: string;
  };
  recommendedAction: {
    action: string;
    suggestedOwner: string;
    dueDate?: string;
    metricImpacted: string;
  };
  humanAccountability: {
    recommendationStatus: "Draft recommendation";
    humanReviewRequired: true;
    creditDecisionMade: false;
    note: string;
  };
  auditEventId: string;
}

export interface PolicyRuleDefinition {
  ruleId: string;
  name: string;
  category: string;
  sourceName: string;
  sourceUrl: string;
  sourceType: "Public eligibility" | "Public document guidance" | "Regulatory guidance";
  sourceLastReviewedDate: string;
  effectiveDate: string;
  lastReviewedDate: string;
  severity: PolicyRuleSeverity;
  requiredInputs: string[];
  customerGuidance: string;
  humanReviewRequired: boolean;
}

export interface PolicyRuleEvaluation extends PolicyRuleDefinition {
  result: PolicyRuleResult;
  rationale: string;
  evidenceUsed: string[];
}

export interface SupportIntelligenceItem {
  id: string;
  extractedConcern: string;
  confusionPoint: string;
  promisedAction: string;
  unresolvedQuestion: string;
  supportTheme: string;
  frictionLevel: FrictionLevel;
  nextAction: string;
  metricImpacted: string;
  sourceNote: string;
}

export interface FollowUpDraft {
  type:
    | "Missing document request"
    | "Income evidence explanation"
    | "Payout statement request"
    | "Valuation process explanation"
    | "Settlement timeline explanation"
    | "Rental income evidence request"
    | "Application continuation reminder"
    | "Callback offer"
    | "Settlement preparation checklist"
    | "Next-step clarification";
  subjectLine: string;
  body: string;
}

export interface FileChatResponse {
  answer: string;
  evidence: string[];
  disclaimer: string;
  humanReviewNote: string;
  metricImpacted?: string;
  affectedApplications?: string[];
  recommendedActions?: string[];
  missingDocuments?: string[];
  supportSignals?: string[];
  nextBestAction?: string;
  draftFollowUp?: string;
}

export interface PortfolioChatResponse {
  answer: string;
  evidence: string[];
  disclaimer: string;
  humanReviewNote: string;
  metricImpacted?: string;
  affectedApplications?: string[];
  recommendedActions?: string[];
}

export interface ApplicationWorkspace extends BaseApplication {
  readiness: ReadinessAssessment;
  friction: FrictionAssessment;
  nextBestActions: NextBestAction[];
  supportIntelligence: SupportIntelligenceItem[];
  followUpDraft: FollowUpDraft;
  decisionTrace: DecisionTrace;
  policyEvaluations: PolicyRuleEvaluation[];
}

export interface SavedView {
  key: string;
  label: string;
  description: string;
}

export interface QueueItem {
  queue: string;
  applicationId: string;
  customerName: string;
  stage: ApplicationStage;
  lifecycleStage: LifecycleStage;
  operationalStatus: OperationalStatus;
  primaryBlocker: string;
  daysStuck: number;
  frictionLabel: FrictionLabel;
  metricImpacted: string;
  recommendedIntervention: string;
  suggestedOwner: string;
  draftMessageAvailable: boolean;
}

export interface MetricFormulaDetails {
  label: string;
  latex: string;
  numerator?: number;
  denominator?: number;
  expression: string;
  cohort: string;
  dateRange: string;
  exclusions: string;
  lastCalculatedAt: string;
  accessibleText: string;
}

export interface MetricCardDefinition {
  key: string;
  title: string;
  value: string;
  description: string;
  formula: string;
  formulaDetails?: MetricFormulaDetails;
  href: string;
}

export interface DrillDownItem {
  label: string;
  count: number;
  href: string;
}

export interface FrictionReasonInsight {
  key: FrictionReasonKey;
  label: string;
  count: number;
  href: string;
  operationalSignal: string;
  affectedStages: ApplicationStage[];
  metricImpacted: string;
  recommendedIntervention: string;
  recommendedChange: string;
  affectedApplications: string[];
}

export interface Recommendation {
  issue: string;
  evidenceSignal: string;
  affectedApplications: string[];
  affectedStage: ApplicationStage | "Cross-journey";
  metricImpacted: string;
  recommendedChange: string;
  operationalIntervention: string;
}

export interface StageStats {
  stage: LifecycleStage;
  applications: number;
  percentageOfCohort: number;
  conversionFromPrevious: number | null;
  averageDays: number;
  medianDays: number;
  percentile75Days: number;
  breached: number;
}

export interface CohortInsight {
  cohort: string;
  frictionRate: number;
  applications: number;
  href: string;
}

export interface InsightSnapshot {
  topFrictionReasons: FrictionReasonInsight[];
  topMissingDocuments: DrillDownItem[];
  repeatedSupportQuestions: DrillDownItem[];
  stuckApplicationsByStage: DrillDownItem[];
  averageDaysByStage: StageStats[];
  cxThemesByLoanPurpose: Array<{
    loanPurpose: LoanPurpose;
    themes: Array<{ label: string; count: number }>;
  }>;
  highestFrictionCohorts: CohortInsight[];
  recommendations: Recommendation[];
}

export interface ImportPreviewRow {
  rowNumber: number;
  record: Record<string, string>;
  errors: string[];
}

export interface ImportPreview {
  source: DataSource;
  validApplications: BaseApplication[];
  rows: ImportPreviewRow[];
}

export interface ManualApplicationInput {
  customerName: string;
  applicantType: ApplicantType;
  loanPurpose: LoanPurpose;
  requestedAmount: number;
  propertyValue: number;
  lvr: number;
  stage: ApplicationStage;
  daysInStage: number;
  lastActivityDate: string;
  ownerTeam: string;
  readinessScore?: number;
  frictionScore?: number;
  missingDocuments?: string;
  supportNotes?: string;
  contactCount?: number;
  valuationStatus: ValuationStatus;
  primaryBlocker: string;
  nextBestAction: string;
}

export interface DataSourceState {
  source: DataSource;
  lastImportTime: string | null;
  applicationCount: number;
}
