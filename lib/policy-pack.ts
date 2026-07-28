import type {
  BaseApplication,
  PolicyRuleDefinition,
  PolicyRuleEvaluation,
  PolicyRuleResult,
} from "@/lib/types";
import { today } from "@/lib/types";
import { formatCurrency, formatPercent } from "@/lib/utils";

const publicEligibilitySource = {
  sourceName: "Public eligibility guidance",
  sourceUrl: "https://www.unloan.com.au/eligibility",
  sourceType: "Public eligibility" as const,
};

const publicIncomeSource = {
  sourceName: "Public income-document guidance",
  sourceUrl:
    "https://www.unloan.com.au/learn/what-documents-can-i-use-to-verify-my-income",
  sourceType: "Public document guidance" as const,
};

const apraSource = {
  sourceName: "APRA residential mortgage guidance APG 223",
  sourceUrl: "https://www.apra.gov.au/practice-guides/apg-223",
  sourceType: "Regulatory guidance" as const,
};

const asicSource = {
  sourceName: "ASIC responsible lending guidance",
  sourceUrl:
    "https://asic.gov.au/regulatory-resources/credit/responsible-lending/",
  sourceType: "Regulatory guidance" as const,
};

type Evaluator = (application: BaseApplication) => Pick<
  PolicyRuleEvaluation,
  "result" | "rationale" | "evidenceUsed"
>;

interface Rule extends PolicyRuleDefinition {
  evaluate: Evaluator;
}

function rule(
  definition: PolicyRuleDefinition,
  evaluate: Evaluator,
): Rule {
  return { ...definition, evaluate };
}

function evaluation(
  result: PolicyRuleResult,
  rationale: string,
  evidenceUsed: string[],
) {
  return { result, rationale, evidenceUsed };
}

function missingAny(application: BaseApplication, names: string[]) {
  return application.missingDocuments.some((document) => names.includes(document));
}

export const policyPack = {
  id: "public-eligibility-regulatory-guardrails-demo-pack",
  version: "2026.07.28",
  label: "Public eligibility and regulatory guardrails demo pack",
  disclaimer:
    "Synthetic demonstration pack only. It is not a lender credit policy and does not approve, decline, or determine suitability.",
  rules: [
    rule(
      {
        ruleId: "PUB-ELIG-001",
        name: "Adult applicant requirement",
        category: "Applicant eligibility",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "hard-stop",
        requiredInputs: ["applicant date of birth"],
        customerGuidance: "Confirm each applicant is at least 18 before progressing.",
        humanReviewRequired: true,
      },
      () =>
        evaluation(
          "not-evaluated",
          "The synthetic dataset does not include applicant dates of birth.",
          ["Applicant age not present in the demo record."],
        ),
    ),
    rule(
      {
        ruleId: "PUB-ELIG-002",
        name: "Australian residence and contact requirement",
        category: "Applicant eligibility",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["residential address", "Australian mobile number"],
        customerGuidance: "Confirm Australian residence and contact details.",
        humanReviewRequired: true,
      },
      () =>
        evaluation(
          "not-evaluated",
          "The synthetic dataset does not include residence or mobile-number verification fields.",
          ["Residence/contact verification not present in the demo record."],
        ),
    ),
    rule(
      {
        ruleId: "PUB-ELIG-003",
        name: "Maximum two applicants",
        category: "Applicant eligibility",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["applicant count"],
        customerGuidance: "Confirm no more than two applicants are on the file.",
        humanReviewRequired: true,
      },
      (application) =>
        evaluation(
          "meets",
          `${application.customerProfile.applicantType} application is within the two-applicant demo threshold.`,
          [`Applicant type: ${application.customerProfile.applicantType}`],
        ),
    ),
    rule(
      {
        ruleId: "PUB-ELIG-004",
        name: "General LVR threshold",
        category: "Security and loan parameters",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["requested amount", "estimated property value", "estimated LVR"],
        customerGuidance: "Review files above the public LVR threshold before handoff.",
        humanReviewRequired: true,
      },
      (application) => {
        const evidence = [
          `Requested amount: ${formatCurrency(application.loanRequest.requestedAmount)}`,
          `Estimated property value: ${formatCurrency(application.loanRequest.estimatedPropertyValue)}`,
          `Estimated LVR: ${formatPercent(application.loanRequest.estimatedLvr)}`,
        ];

        return application.loanRequest.estimatedLvr <= 80
          ? evaluation("meets", "Estimated LVR is at or below the public 80% guide.", evidence)
          : evaluation(
              "review",
              "Estimated LVR is above the public 80% guide and needs human review. No credit decision has been made.",
              evidence,
            );
      },
    ),
    rule(
      {
        ruleId: "PUB-ELIG-005",
        name: "Loan amount range",
        category: "Security and loan parameters",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["requested amount"],
        customerGuidance: "Check that the requested loan amount is within supported product parameters.",
        humanReviewRequired: true,
      },
      (application) => {
        const amount = application.loanRequest.requestedAmount;
        return amount >= 10000 && amount <= 10000000
          ? evaluation("meets", "Requested amount is within the public guide range.", [
              `Requested amount: ${formatCurrency(amount)}`,
            ])
          : evaluation("review", "Requested amount is outside the public guide range.", [
              `Requested amount: ${formatCurrency(amount)}`,
            ]);
      },
    ),
    rule(
      {
        ruleId: "PUB-ELIG-006",
        name: "Supported property purpose/type",
        category: "Property eligibility",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["occupancy type", "loan purpose"],
        customerGuidance: "Confirm the security purpose and property type are supported.",
        humanReviewRequired: true,
      },
      (application) =>
        ["Owner occupied", "Investment"].includes(application.loanRequest.occupancyType)
          ? evaluation("meets", "Occupancy purpose is supported in the demo guardrail.", [
              `Occupancy: ${application.loanRequest.occupancyType}`,
              `Loan purpose: ${application.loanRequest.loanPurpose}`,
            ])
          : evaluation("review", "Occupancy purpose needs review.", [
              `Occupancy: ${application.loanRequest.occupancyType}`,
            ]),
    ),
    rule(
      {
        ruleId: "PUB-ELIG-007",
        name: "Title ownership format",
        category: "Property eligibility",
        ...publicEligibilitySource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["title owners", "borrowers"],
        customerGuidance: "Confirm title ownership aligns to borrowers before handoff.",
        humanReviewRequired: true,
      },
      () =>
        evaluation(
          "not-evaluated",
          "The synthetic dataset does not include title-owner records.",
          ["Title ownership details not present in the demo record."],
        ),
    ),
    rule(
      {
        ruleId: "DOC-INCOME-001",
        name: "PAYG evidence period",
        category: "Evidence verification",
        ...publicIncomeSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["employment type", "payslip evidence", "bank-statement evidence"],
        customerGuidance: "Collect recent PAYG payslip and transaction evidence where applicable.",
        humanReviewRequired: true,
      },
      (application) => {
        if (!application.customerProfile.incomeType.includes("Salary")) {
          return evaluation("not-evaluated", "PAYG rule is not applicable to the declared income type.", [
            `Income type: ${application.customerProfile.incomeType}`,
          ]);
        }

        return missingAny(application, ["Latest payslips", "Partner payslips", "Bank statements"])
          ? evaluation("review", "PAYG evidence appears incomplete and needs customer follow-up.", [
              `Missing documents: ${application.missingDocuments.join(", ") || "None"}`,
            ])
          : evaluation("meets", "No PAYG evidence blockers are currently open.", [
              "Payslip/bank-statement blockers not present.",
            ]);
      },
    ),
    rule(
      {
        ruleId: "DOC-INCOME-002",
        name: "Variable-income evidence period",
        category: "Evidence verification",
        ...publicIncomeSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["income type", "bonus/commission/casual evidence"],
        customerGuidance: "Request evidence for bonus, commission, casual, or seasonal income where declared.",
        humanReviewRequired: true,
      },
      (application) => {
        const variableIncome =
          application.customerProfile.incomeType === "Salary + bonus" ||
          application.customerProfile.employmentType === "Contractor";

        if (!variableIncome) {
          return evaluation("not-evaluated", "No variable-income signal is present.", [
            `Income type: ${application.customerProfile.incomeType}`,
            `Employment type: ${application.customerProfile.employmentType}`,
          ]);
        }

        return missingAny(application, ["Bonus income evidence", "Employment letter", "Bank statements"])
          ? evaluation("review", "Variable-income evidence appears incomplete.", [
              `Missing documents: ${application.missingDocuments.join(", ") || "None"}`,
            ])
          : evaluation("meets", "No variable-income evidence blockers are currently open.", [
              "Variable-income blockers not present.",
            ]);
      },
    ),
    rule(
      {
        ruleId: "DOC-INCOME-003",
        name: "Self-employed evidence requirements",
        category: "Evidence verification",
        ...publicIncomeSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["employment type", "tax/BAS/accountant evidence"],
        customerGuidance: "Request self-employed income evidence before readiness handoff.",
        humanReviewRequired: true,
      },
      (application) => {
        if (application.customerProfile.employmentType !== "Self-employed") {
          return evaluation("not-evaluated", "Self-employed rule is not applicable.", [
            `Employment type: ${application.customerProfile.employmentType}`,
          ]);
        }

        return missingAny(application, ["Business activity statements"])
          ? evaluation("review", "Self-employed evidence appears incomplete.", [
              `Missing documents: ${application.missingDocuments.join(", ")}`,
            ])
          : evaluation("meets", "No self-employed evidence blockers are currently open.", [
              "Self-employed blocker documents not present.",
            ]);
      },
    ),
    rule(
      {
        ruleId: "DOC-INCOME-004",
        name: "Rental-income evidence requirements",
        category: "Evidence verification",
        ...publicIncomeSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "review",
        requiredInputs: ["rental-income flag", "rental statement or lease evidence"],
        customerGuidance: "Request current rental-income evidence for investor or rental-income files.",
        humanReviewRequired: true,
      },
      (application) => {
        if (!application.customerProfile.incomeType.includes("Rental")) {
          return evaluation("not-evaluated", "Rental-income rule is not applicable.", [
            `Income type: ${application.customerProfile.incomeType}`,
          ]);
        }

        return missingAny(application, ["Rental income statement", "Lease agreement"])
          ? evaluation("review", "Rental-income evidence appears incomplete.", [
              `Missing documents: ${application.missingDocuments.join(", ")}`,
            ])
          : evaluation("meets", "No rental-income evidence blockers are currently open.", [
              "Rental-income blockers not present.",
            ]);
      },
    ),
    rule(
      {
        ruleId: "REG-APRA-001",
        name: "Serviceability buffer guardrail",
        category: "Regulatory guardrail",
        ...apraSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "information",
        requiredInputs: ["income", "expenses", "debts", "assessment rate"],
        customerGuidance: "Confirm serviceability assessment remains in the lender decisioning process.",
        humanReviewRequired: true,
      },
      () =>
        evaluation(
          "not-evaluated",
          "The copilot does not calculate serviceability or replace the lender decisioning engine.",
          ["Income, expenses, debts and assessment-rate outputs are not present in this workspace."],
        ),
    ),
    rule(
      {
        ruleId: "REG-ASIC-001",
        name: "Reasonable inquiries and verification requirement",
        category: "Regulatory guardrail",
        ...asicSource,
        effectiveDate: "2026-07-28",
        lastReviewedDate: today,
        severity: "information",
        requiredInputs: ["customer requirements/objectives", "financial situation evidence"],
        customerGuidance: "Keep evidence and human review in the lending process before any credit decision.",
        humanReviewRequired: true,
      },
      (application) =>
        application.missingDocuments.length > 0
          ? evaluation("review", "Open evidence gaps indicate verification is incomplete.", [
              `Missing documents: ${application.missingDocuments.join(", ")}`,
            ])
          : evaluation(
              "meets",
              "No current document blockers are open, but human verification remains required.",
              ["Document blockers not present in the operational workspace."],
            ),
    ),
  ] satisfies Rule[],
};

export function evaluatePolicyPack(application: BaseApplication): PolicyRuleEvaluation[] {
  return policyPack.rules.map(({ evaluate, ...definition }) => ({
    ...definition,
    ...evaluate(application),
  }));
}
