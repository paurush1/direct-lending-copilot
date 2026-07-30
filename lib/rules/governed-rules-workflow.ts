import { scoringInputFromApplication } from "@/lib/scoring";
import { evaluateScoringEngine, type ScoreEngineInput, type ScoreEngineResult } from "@/lib/scoring-engine";
import type { BaseApplication } from "@/lib/types";
import {
  activeScoringRuleSet,
  cloneRuleSet,
  frictionWeightTotal,
  readinessWeightTotal,
  type ScoringRuleSet,
} from "@/lib/rules/scoring-rule-set";

export type RuleOperator =
  | "equals"
  | "not_equals"
  | "greater_than"
  | "greater_than_or_equal"
  | "less_than"
  | "less_than_or_equal"
  | "in"
  | "not_in"
  | "exists"
  | "not_exists"
  | "days_since_greater_than"
  | "count_greater_than_or_equal";

export type GovernedRuleCategory =
  | "data_completeness"
  | "public_product_fit"
  | "operational_readiness"
  | "customer_friction"
  | "sla_and_routing"
  | "workflow_intervention";

export type GovernedRuleOutcome = "Meets" | "Does not meet" | "Review" | "Not evaluated";
export type GovernedRuleSeverity = "information" | "warning" | "high" | "critical";
export type GovernedRuleSetStatus =
  | "draft"
  | "testing"
  | "awaiting_approval"
  | "approved"
  | "scheduled"
  | "active"
  | "retired";
export type OperationalTaskStatus = "suggested" | "accepted" | "in_progress" | "completed" | "dismissed";

export interface DeclarativeCondition {
  fact: string;
  operator: RuleOperator;
  value?: unknown;
}

export interface GovernedRule {
  ruleId: string;
  ruleName: string;
  category: GovernedRuleCategory;
  sourceName: string;
  sourceUrl: string;
  sourceLastReviewedDate: string;
  requiredInputs: string[];
  condition: DeclarativeCondition;
  evidenceUsed: string[];
  rationale: string;
  severity: GovernedRuleSeverity;
  humanReviewRequired: boolean;
  stateContribution: string;
  resultingAction: string;
}

export interface GovernedRuleEvaluation extends GovernedRule {
  inputValue: string;
  conditionEvaluated: string;
  result: GovernedRuleOutcome;
  missingInputs: string[];
}

export interface GovernedRuleSet {
  ruleSetId: string;
  name: string;
  version: string;
  status: GovernedRuleSetStatus;
  effectiveFrom: string;
  effectiveTo?: string;
  changeReason: string;
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  sourcePackLabel: string;
  disclaimer: string;
  rules: GovernedRule[];
  scoringRuleSet: ScoringRuleSet;
}

export interface CanonicalApplicationFacts {
  applicationId: string;
  customerName: string;
  ownerTeam: string;
  requestedAmount: number;
  estimatedLvr: number;
  applicantCount: number;
  ageAtLeast18?: boolean;
  australianResident?: boolean;
  australianMobile?: boolean;
  loanPurpose: string;
  occupancyType: string;
  repaymentType: string;
  employmentType: string;
  incomeType: string;
  valuationStatus: string | null | undefined;
  mandatoryDocumentCount: number;
  openBlockingDocumentCount: number;
  customerContactCount: number;
  unresolvedFollowUpCount: number;
  daysInCurrentStage: number;
  lastCustomerActivityDate: string;
  productFitEvaluated: boolean;
  constructionLoan: boolean;
  supportedPropertyTitle?: boolean;
  paygEvidenceComplete?: boolean;
  variableIncomeEvidenceComplete?: boolean;
  selfEmployedEvidenceComplete?: boolean;
  rentalIncomeEvidenceComplete?: boolean;
  serviceabilityInputsComplete?: boolean;
  verificationInputsComplete?: boolean;
}

export interface GovernedApplicationEvaluation {
  applicationId: string;
  customerName: string;
  canonicalFacts: CanonicalApplicationFacts;
  sourceFacts: Array<{ label: string; value: string }>;
  publicRuleEvaluations: GovernedRuleEvaluation[];
  operationalRuleEvaluations: GovernedRuleEvaluation[];
  customerFrictionRuleEvaluations: GovernedRuleEvaluation[];
  mattersNotEvaluated: GovernedRuleEvaluation[];
  score: ScoreEngineResult;
  ruleTrace: Array<{
    input: string;
    conditionEvaluated: string;
    result: string;
    stateContribution: string;
    resultingAction: string;
  }>;
  recommendedTasks: OperationalTask[];
  persisted: false;
  safetyNote: string;
}

export interface OperationalTask {
  taskId: string;
  applicationId: string;
  ruleId: string;
  title: string;
  recommendedAction: string;
  status: OperationalTaskStatus;
  humanReviewed: boolean;
}

export interface RuleReleaseRequest {
  ruleSet: GovernedRuleSet;
  requestedBy: string;
  changeReason: string;
  testsPassed: boolean;
  portfolioImpactReviewed: boolean;
  effectiveFrom: string;
}

const publicSource = {
  sourceName: "Public eligibility and evidence guidance",
  sourceUrl: "https://www.unloan.com.au/home-loans",
  sourceLastReviewedDate: "2026-07-29",
};

export const governedRuleSet: GovernedRuleSet = {
  ruleSetId: "dlc-governed-rules",
  name: "Public eligibility and evidence guidance",
  version: activeScoringRuleSet.version,
  status: "active",
  effectiveFrom: activeScoringRuleSet.effectiveDate,
  changeReason: "Initial governed operational rule pack for direct lending demonstrations.",
  createdBy: "system",
  approvedBy: "operations-governance",
  approvedAt: `${activeScoringRuleSet.effectiveDate}T00:00:00Z`,
  sourcePackLabel: "Public eligibility and evidence guidance",
  disclaimer: "This is not the lender's complete internal credit policy and does not produce a credit decision.",
  scoringRuleSet: activeScoringRuleSet,
  rules: [
    publicRule("PUBLIC-AGE-18", "Applicant age at least 18", ["ageAtLeast18"], { fact: "ageAtLeast18", operator: "equals", value: true }, "Applicant age evidence is present and indicates adult applicants."),
    publicRule("PUBLIC-RESIDENCE-MOBILE", "Australian residence and mobile requirement", ["australianResident", "australianMobile"], { fact: "australianResident", operator: "equals", value: true }, "Residence and contactability must be evidenced before relying on public-product fit."),
    publicRule("PUBLIC-MAX-BORROWERS", "Maximum two borrowers", ["applicantCount"], { fact: "applicantCount", operator: "less_than_or_equal", value: 2 }, "The application uses no more than two borrowers."),
    publicRule("PUBLIC-LVR-80", "Estimated LVR no greater than 80%", ["estimatedLvr"], { fact: "estimatedLvr", operator: "less_than_or_equal", value: 0.8 }, "Estimated loan-to-value ratio is within the public product guidance."),
    publicRule("PUBLIC-LENDING-RANGE-MIN", "Requested lending at least $10,000", ["requestedAmount"], { fact: "requestedAmount", operator: "greater_than_or_equal", value: 10000 }, "Requested lending must sit inside the public product amount range."),
    publicRule("PUBLIC-LENDING-RANGE-MAX", "Requested lending no greater than $10 million", ["requestedAmount"], { fact: "requestedAmount", operator: "less_than_or_equal", value: 10000000 }, "Requested lending must sit inside the public product amount range."),
    publicRule("PUBLIC-PURPOSE", "Eligible residential or land purpose", ["loanPurpose"], { fact: "loanPurpose", operator: "in", value: ["Purchase", "Refinance", "First-home buyer", "Investment refinance", "Owner-occupied refinance"] }, "Purpose is aligned to residential lending or land-style public guidance."),
    publicRule("PUBLIC-CONSTRUCTION-EXCLUDED", "Construction loan excluded", ["constructionLoan"], { fact: "constructionLoan", operator: "equals", value: false }, "Construction lending is excluded from this public-product fit pack."),
    publicRule("PUBLIC-PROPERTY-TITLE", "Supported property/title assessment", ["supportedPropertyTitle"], { fact: "supportedPropertyTitle", operator: "equals", value: true }, "Property and title support must be verified by customer/lending teams."),
    publicRule("PUBLIC-PAYG-EVIDENCE", "PAYG evidence requirements", ["paygEvidenceComplete"], { fact: "paygEvidenceComplete", operator: "equals", value: true }, "PAYG income requires appropriate income evidence."),
    publicRule("PUBLIC-VARIABLE-INCOME", "Variable-income evidence requirements", ["variableIncomeEvidenceComplete"], { fact: "variableIncomeEvidenceComplete", operator: "equals", value: true }, "Variable income needs supporting evidence before it can be relied on."),
    publicRule("PUBLIC-SELF-EMPLOYED", "Self-employed evidence requirements", ["selfEmployedEvidenceComplete"], { fact: "selfEmployedEvidenceComplete", operator: "equals", value: true }, "Self-employed applications require business-income evidence."),
    publicRule("PUBLIC-RENTAL-INCOME", "Rental-income evidence requirements", ["rentalIncomeEvidenceComplete"], { fact: "rentalIncomeEvidenceComplete", operator: "equals", value: true }, "Rental-income applications require rental evidence."),
    publicRule("REG-APRA-BUFFER", "APRA serviceability buffer", ["serviceabilityInputsComplete"], { fact: "serviceabilityInputsComplete", operator: "equals", value: true }, "Serviceability cannot be evaluated without complete lender serviceability inputs.", "Review"),
    publicRule("REG-ASIC-INQUIRY-VERIFY", "ASIC inquiry and verification obligations", ["verificationInputsComplete"], { fact: "verificationInputsComplete", operator: "equals", value: true }, "Responsible-lending inquiry and verification obligations require complete evidence.", "Review"),
    operationalRule("OPS-DOC-GAPS", "Open blocker documents", "data_completeness", ["openBlockingDocumentCount"], { fact: "openBlockingDocumentCount", operator: "greater_than", value: 0 }, "Document blockers reduce operational readiness.", "Prioritise evidence completion."),
    operationalRule("OPS-REVIEW-READY", "Ready for lending review", "operational_readiness", ["openBlockingDocumentCount", "valuationStatus"], { fact: "openBlockingDocumentCount", operator: "equals", value: 0 }, "Complete evidence can move the file toward lending review.", "Prepare review handoff."),
    operationalRule("FRICTION-REPEAT-CONTACT", "Repeat contact with unresolved question", "customer_friction", ["unresolvedFollowUpCount"], { fact: "unresolvedFollowUpCount", operator: "count_greater_than_or_equal", value: 2 }, "Repeat unresolved contact increases customer effort.", "Assign human follow-up."),
    operationalRule("SLA-STAGE-DELAY", "Stage delay sensitivity", "sla_and_routing", ["daysInCurrentStage"], { fact: "daysInCurrentStage", operator: "greater_than", value: activeScoringRuleSet.operationalThresholds.stageDelayThreshold }, "Stage dwell time is over the governed threshold.", "Review SLA ownership."),
    operationalRule("WORKFLOW-RESCUE", "Rescue-now workflow intervention", "workflow_intervention", ["customerContactCount"], { fact: "customerContactCount", operator: "greater_than_or_equal", value: activeScoringRuleSet.operationalThresholds.repeatContactThreshold }, "High effort or repeat contact may need rescue support.", "Create customer operations task."),
  ],
};

function publicRule(
  ruleId: string,
  ruleName: string,
  requiredInputs: string[],
  condition: DeclarativeCondition,
  rationale: string,
  defaultReviewResult: GovernedRuleOutcome = "Meets",
): GovernedRule {
  return {
    ruleId,
    ruleName,
    category: "public_product_fit",
    ...publicSource,
    requiredInputs,
    condition,
    evidenceUsed: requiredInputs,
    rationale,
    severity: defaultReviewResult === "Review" ? "warning" : "information",
    humanReviewRequired: true,
    stateContribution: "Public product fit guidance only; no credit decision.",
    resultingAction: defaultReviewResult === "Review" ? "Human review required." : "Record evidence for product-fit review.",
  };
}

function operationalRule(
  ruleId: string,
  ruleName: string,
  category: Exclude<GovernedRuleCategory, "public_product_fit">,
  requiredInputs: string[],
  condition: DeclarativeCondition,
  rationale: string,
  resultingAction: string,
): GovernedRule {
  return {
    ruleId,
    ruleName,
    category,
    sourceName: "Direct Lending Copilot operational rules",
    sourceUrl: "internal://direct-lending-copilot/rules",
    sourceLastReviewedDate: "2026-07-29",
    requiredInputs,
    condition,
    evidenceUsed: requiredInputs,
    rationale,
    severity: category === "workflow_intervention" ? "high" : "warning",
    humanReviewRequired: true,
    stateContribution: "Operational workflow prioritisation only.",
    resultingAction,
  };
}

export function getFactValue(facts: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((current, part) => {
    if (current && typeof current === "object" && part in current) {
      return (current as Record<string, unknown>)[part];
    }

    return undefined;
  }, facts);
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function dateValue(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }

  const parsed = new Date(value.includes("T") ? value : `${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function evaluateCondition(
  condition: DeclarativeCondition,
  facts: Record<string, unknown>,
  now = new Date("2026-07-29T00:00:00Z"),
): { met: boolean; notEvaluated: boolean; inputValue: unknown; conditionEvaluated: string } {
  const inputValue = getFactValue(facts, condition.fact);
  const exists = inputValue !== undefined && inputValue !== null && inputValue !== "";

  if (condition.operator === "exists") {
    return { met: exists, notEvaluated: false, inputValue, conditionEvaluated: `${condition.fact} exists` };
  }

  if (condition.operator === "not_exists") {
    return { met: !exists, notEvaluated: false, inputValue, conditionEvaluated: `${condition.fact} does not exist` };
  }

  if (!exists) {
    return {
      met: false,
      notEvaluated: true,
      inputValue,
      conditionEvaluated: `${condition.fact} ${condition.operator} ${String(condition.value ?? "")}`,
    };
  }

  switch (condition.operator) {
    case "equals":
      return { met: inputValue === condition.value, notEvaluated: false, inputValue, conditionEvaluated: `${condition.fact} equals ${String(condition.value)}` };
    case "not_equals":
      return { met: inputValue !== condition.value, notEvaluated: false, inputValue, conditionEvaluated: `${condition.fact} does not equal ${String(condition.value)}` };
    case "greater_than": {
      const left = numberValue(inputValue);
      const right = numberValue(condition.value);
      return { met: left !== null && right !== null && left > right, notEvaluated: left === null || right === null, inputValue, conditionEvaluated: `${condition.fact} > ${String(condition.value)}` };
    }
    case "greater_than_or_equal": {
      const left = numberValue(inputValue);
      const right = numberValue(condition.value);
      return { met: left !== null && right !== null && left >= right, notEvaluated: left === null || right === null, inputValue, conditionEvaluated: `${condition.fact} >= ${String(condition.value)}` };
    }
    case "less_than": {
      const left = numberValue(inputValue);
      const right = numberValue(condition.value);
      return { met: left !== null && right !== null && left < right, notEvaluated: left === null || right === null, inputValue, conditionEvaluated: `${condition.fact} < ${String(condition.value)}` };
    }
    case "less_than_or_equal": {
      const left = numberValue(inputValue);
      const right = numberValue(condition.value);
      return { met: left !== null && right !== null && left <= right, notEvaluated: left === null || right === null, inputValue, conditionEvaluated: `${condition.fact} <= ${String(condition.value)}` };
    }
    case "in":
      return { met: Array.isArray(condition.value) && condition.value.includes(inputValue), notEvaluated: !Array.isArray(condition.value), inputValue, conditionEvaluated: `${condition.fact} in ${JSON.stringify(condition.value)}` };
    case "not_in":
      return { met: Array.isArray(condition.value) && !condition.value.includes(inputValue), notEvaluated: !Array.isArray(condition.value), inputValue, conditionEvaluated: `${condition.fact} not in ${JSON.stringify(condition.value)}` };
    case "days_since_greater_than": {
      const parsed = dateValue(inputValue);
      const right = numberValue(condition.value);
      const days = parsed ? Math.floor((now.getTime() - parsed.getTime()) / 86_400_000) : null;
      return { met: days !== null && right !== null && days > right, notEvaluated: days === null || right === null, inputValue, conditionEvaluated: `days since ${condition.fact} > ${String(condition.value)}` };
    }
    case "count_greater_than_or_equal": {
      const count = Array.isArray(inputValue) ? inputValue.length : numberValue(inputValue);
      const right = numberValue(condition.value);
      return { met: count !== null && right !== null && count >= right, notEvaluated: count === null || right === null, inputValue, conditionEvaluated: `${condition.fact} count >= ${String(condition.value)}` };
    }
    default:
      return { met: false, notEvaluated: true, inputValue, conditionEvaluated: "Unsupported operator" };
  }
}

export function evaluateDeclarativeRule(
  rule: GovernedRule,
  facts: Record<string, unknown>,
): GovernedRuleEvaluation {
  const missingInputs = rule.requiredInputs.filter((input) => getFactValue(facts, input) === undefined);
  const result = evaluateCondition(rule.condition, facts);

  return {
    ...rule,
    inputValue: formatFact(result.inputValue),
    conditionEvaluated: result.conditionEvaluated,
    result: missingInputs.length > 0 || result.notEvaluated
      ? "Not evaluated"
      : result.met
        ? "Meets"
        : rule.category === "public_product_fit"
          ? "Does not meet"
          : "Review",
    missingInputs,
  };
}

export function factsFromApplication(application: BaseApplication): CanonicalApplicationFacts {
  const scoreInput = scoringInputFromApplication(application);
  const openBlockingDocumentCount = scoreInput.mandatoryDocuments.filter(
    (document) => document.blocker && document.status !== "Reviewed" && document.status !== "Not applicable",
  ).length;
  const applicantCount = application.customerProfile.applicantType === "Joint" ? 2 : 1;
  const incomeType = application.customerProfile.incomeType;
  const employmentType = application.customerProfile.employmentType;
  const incomeEvidenceComplete = scoreInput.incomeAndLiabilityEvidenceComplete === true;

  return {
    applicationId: application.id,
    customerName: application.customerProfile.customerName,
    ownerTeam: application.ownerTeam,
    requestedAmount: application.loanRequest.requestedAmount,
    estimatedLvr: application.loanRequest.estimatedLvr,
    applicantCount,
    ageAtLeast18: undefined,
    australianResident: undefined,
    australianMobile: undefined,
    loanPurpose: application.loanRequest.loanPurpose,
    occupancyType: application.loanRequest.occupancyType,
    repaymentType: application.loanRequest.repaymentType,
    employmentType,
    incomeType,
    valuationStatus: application.loanRequest.valuationStatus,
    mandatoryDocumentCount: scoreInput.mandatoryDocuments.length,
    openBlockingDocumentCount,
    customerContactCount: application.contactCount,
    unresolvedFollowUpCount: scoreInput.unresolvedFollowUpCount ?? 0,
    daysInCurrentStage: application.daysInCurrentStage,
    lastCustomerActivityDate: application.lastCustomerActivityDate,
    productFitEvaluated: false,
    constructionLoan: false,
    supportedPropertyTitle: undefined,
    paygEvidenceComplete: incomeType.includes("Salary") || employmentType.includes("Permanent") ? incomeEvidenceComplete : undefined,
    variableIncomeEvidenceComplete: incomeType.includes("bonus") ? incomeEvidenceComplete : undefined,
    selfEmployedEvidenceComplete: employmentType === "Self-employed" ? incomeEvidenceComplete : undefined,
    rentalIncomeEvidenceComplete: incomeType.includes("Rental") ? incomeEvidenceComplete : undefined,
    serviceabilityInputsComplete: undefined,
    verificationInputsComplete: undefined,
  };
}

export function applyFactOverrides(
  facts: CanonicalApplicationFacts,
  overrides: Partial<CanonicalApplicationFacts>,
) {
  return { ...facts, ...overrides };
}

export function evaluateGovernedApplication(
  application: BaseApplication,
  options: {
    ruleSet?: GovernedRuleSet;
    factOverrides?: Partial<CanonicalApplicationFacts>;
    scoringOverrides?: Partial<ScoreEngineInput>;
  } = {},
): GovernedApplicationEvaluation {
  const ruleSet = options.ruleSet ?? governedRuleSet;
  const canonicalFacts = applyFactOverrides(
    factsFromApplication(application),
    options.factOverrides ?? {},
  );
  const scoreInput = {
    ...scoringInputFromApplication(application),
    ...(options.scoringOverrides ?? {}),
  };
  const score = evaluateScoringEngine(scoreInput, ruleSet.scoringRuleSet);
  const evaluations = ruleSet.rules.map((rule) => evaluateDeclarativeRule(rule, canonicalFacts));
  const publicRuleEvaluations = evaluations.filter((rule) => rule.category === "public_product_fit");
  const operationalRuleEvaluations = evaluations.filter((rule) =>
    ["data_completeness", "operational_readiness", "sla_and_routing", "workflow_intervention"].includes(rule.category),
  );
  const customerFrictionRuleEvaluations = evaluations.filter((rule) => rule.category === "customer_friction");
  const mattersNotEvaluated = evaluations.filter((rule) => rule.result === "Not evaluated");

  return {
    applicationId: application.id,
    customerName: application.customerProfile.customerName,
    canonicalFacts,
    sourceFacts: sourceFactsFor(canonicalFacts),
    publicRuleEvaluations,
    operationalRuleEvaluations,
    customerFrictionRuleEvaluations,
    mattersNotEvaluated,
    score,
    ruleTrace: [
      ...evaluations.slice(0, 8).map((rule) => ({
        input: `${rule.ruleName}: ${rule.inputValue}`,
        conditionEvaluated: rule.conditionEvaluated,
        result: rule.result,
        stateContribution: rule.stateContribution,
        resultingAction: rule.resultingAction,
      })),
      ...score.rulesTriggered.slice(0, 4).map((rule) => ({
        input: rule.inputValue,
        conditionEvaluated: rule.conditionEvaluated,
        result: rule.result,
        stateContribution: rule.contribution,
        resultingAction: rule.resultingAction,
      })),
    ],
    recommendedTasks: createOperationalTasks(application.id, evaluations, score),
    persisted: false,
    safetyNote:
      "Operational workflow prioritisation only - not a credit score, approval score or suitability assessment. Public Policy Fit remains separate.",
  };
}

export function createOperationalTasks(
  applicationId: string,
  evaluations: GovernedRuleEvaluation[],
  score: ScoreEngineResult,
): OperationalTask[] {
  const workflowRules = evaluations.filter(
    (rule) => rule.humanReviewRequired && (rule.result === "Review" || rule.result === "Not evaluated"),
  );

  return workflowRules.slice(0, 5).map((rule) => ({
    taskId: `${applicationId}-${rule.ruleId}`.toLowerCase(),
    applicationId,
    ruleId: rule.ruleId,
    title: rule.ruleName,
    recommendedAction:
      rule.category === "public_product_fit"
        ? "Review missing public-product evidence before relying on product fit."
        : score.recommendedAction,
    status: "suggested",
    humanReviewed: false,
  }));
}

export function transitionOperationalTask(
  task: OperationalTask,
  status: OperationalTaskStatus,
  humanReviewed = status !== "suggested",
): OperationalTask {
  return { ...task, status, humanReviewed };
}

export function createDraftGovernedRuleSet(
  overrides: Partial<Pick<GovernedRuleSet, "version" | "changeReason" | "createdBy">> = {},
): GovernedRuleSet {
  return {
    ...governedRuleSet,
    version: overrides.version ?? `${governedRuleSet.version}-draft`,
    status: "draft",
    changeReason: overrides.changeReason ?? "Draft simulation change.",
    createdBy: overrides.createdBy ?? "maker",
    approvedBy: undefined,
    approvedAt: undefined,
    scoringRuleSet: { ...cloneRuleSet(governedRuleSet.scoringRuleSet), status: "draft" },
    rules: governedRuleSet.rules.map((rule) => ({ ...rule })),
  };
}

export function requestRuleRelease(request: RuleReleaseRequest): GovernedRuleSet {
  if (!request.testsPassed) {
    throw new Error("Rule release cannot move to approval until tests pass.");
  }

  if (!request.portfolioImpactReviewed) {
    throw new Error("Rule release requires portfolio impact review.");
  }

  return {
    ...request.ruleSet,
    status: "awaiting_approval",
    changeReason: request.changeReason,
    createdBy: request.requestedBy,
    effectiveFrom: request.effectiveFrom,
  };
}

export function approveRuleRelease(
  ruleSet: GovernedRuleSet,
  approver: string,
  approvedAt = "2026-07-29T00:00:00Z",
): GovernedRuleSet {
  if (approver === ruleSet.createdBy) {
    throw new Error("Maker-checker violation: approver must be different from creator.");
  }

  if (ruleSet.status !== "awaiting_approval") {
    throw new Error("Only rule sets awaiting approval can be approved.");
  }

  return { ...ruleSet, status: "approved", approvedBy: approver, approvedAt };
}

export function activateApprovedRuleSet(
  ruleSet: GovernedRuleSet,
  asOfDate = "2026-07-29",
): GovernedRuleSet {
  if (ruleSet.status !== "approved" && ruleSet.status !== "scheduled") {
    throw new Error("Only approved or scheduled rule sets can become active.");
  }

  if (ruleSet.effectiveFrom > asOfDate) {
    return { ...ruleSet, status: "scheduled" };
  }

  return { ...ruleSet, status: "active" };
}

export function rollbackRuleSet(active: GovernedRuleSet, previous: GovernedRuleSet) {
  return {
    retiredRuleSet: { ...active, status: "retired" as const, effectiveTo: "2026-07-29" },
    restoredRuleSet: { ...previous, status: "active" as const, effectiveTo: undefined },
    auditSummary: `Rolled back ${active.version} to ${previous.version}.`,
  };
}

export function validateGovernedRuleSet(ruleSet: GovernedRuleSet) {
  return {
    readinessTotal: readinessWeightTotal(ruleSet.scoringRuleSet),
    frictionTotal: frictionWeightTotal(ruleSet.scoringRuleSet),
    readinessValid: readinessWeightTotal(ruleSet.scoringRuleSet) === 100,
    frictionValid: frictionWeightTotal(ruleSet.scoringRuleSet) === 100,
    publicPolicySeparate: ruleSet.rules
      .filter((rule) => rule.category === "public_product_fit")
      .every((rule) => rule.stateContribution.includes("no credit decision")),
  };
}

export function explainDoubleCountingPrevention(result: ScoreEngineResult) {
  const contributionIds = [
    ...result.readinessContributions,
    ...result.frictionContributions,
  ].map((contribution) => contribution.contributionId);
  const uniqueIds = new Set(contributionIds);

  return {
    duplicatedContributionIds: contributionIds.filter((id, index) => contributionIds.indexOf(id) !== index),
    prevented: uniqueIds.size === contributionIds.length,
    rationale: "Readiness and friction components each contribute once to their score; related evidence is documented in the contribution rationale rather than counted twice.",
  };
}

function formatFact(value: unknown) {
  if (value === undefined) {
    return "Missing input";
  }

  if (Array.isArray(value)) {
    return value.join(", ");
  }

  return String(value);
}

function sourceFactsFor(facts: CanonicalApplicationFacts) {
  return [
    { label: "Application ID", value: facts.applicationId },
    { label: "Customer", value: facts.customerName },
    { label: "Owner pod", value: facts.ownerTeam },
    { label: "Requested amount", value: `$${facts.requestedAmount.toLocaleString("en-AU")}` },
    { label: "Estimated LVR", value: `${Math.round(facts.estimatedLvr * 100)}%` },
    { label: "Open blocker documents", value: String(facts.openBlockingDocumentCount) },
    { label: "Customer contacts", value: String(facts.customerContactCount) },
    { label: "Days in current stage", value: String(facts.daysInCurrentStage) },
  ];
}
