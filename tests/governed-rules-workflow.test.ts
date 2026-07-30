import { describe, expect, it } from "vitest";

import { deriveApplications, seedApplications } from "@/lib/demo-data";
import {
  activateApprovedRuleSet,
  approveRuleRelease,
  createDraftGovernedRuleSet,
  evaluateCondition,
  evaluateDeclarativeRule,
  evaluateGovernedApplication,
  explainDoubleCountingPrevention,
  governedRuleSet,
  requestRuleRelease,
  rollbackRuleSet,
  transitionOperationalTask,
  validateGovernedRuleSet,
} from "@/lib/rules/governed-rules-workflow";
import { simulateRuleImpact } from "@/lib/rules/rule-impact-simulator";
import { activeScoringRuleSet, cloneRuleSet } from "@/lib/rules/scoring-rule-set";

const applications = deriveApplications(seedApplications);
const application = applications[0]!;

describe("governed rules and workflow layer", () => {
  it("evaluates supported declarative operators without arbitrary JavaScript", () => {
    const facts = {
      status: "Reviewed",
      score: 82,
      tags: ["reviewed", "payg"],
      lastActivity: "2026-07-26",
      contactCount: 3,
    };

    expect(evaluateCondition({ fact: "status", operator: "equals", value: "Reviewed" }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "status", operator: "not_equals", value: "Missing" }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "score", operator: "greater_than", value: 80 }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "score", operator: "greater_than_or_equal", value: 82 }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "score", operator: "less_than", value: 90 }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "score", operator: "less_than_or_equal", value: 82 }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "status", operator: "in", value: ["Received", "Reviewed"] }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "status", operator: "not_in", value: ["Missing"] }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "score", operator: "exists" }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "missing", operator: "not_exists" }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "lastActivity", operator: "days_since_greater_than", value: 2 }, facts).met).toBe(true);
    expect(evaluateCondition({ fact: "contactCount", operator: "count_greater_than_or_equal", value: 3 }, facts).met).toBe(true);
  });

  it("returns Not evaluated for missing public-policy inputs rather than inventing results", () => {
    const rule = governedRuleSet.rules.find((candidate) => candidate.ruleId === "REG-APRA-BUFFER")!;
    const result = evaluateDeclarativeRule(rule, {});

    expect(result.result).toBe("Not evaluated");
    expect(result.missingInputs).toEqual(["serviceabilityInputsComplete"]);
    expect(result.humanReviewRequired).toBe(true);
  });

  it("keeps scoring component totals at 100 points and avoids double-counting contributions", () => {
    const validation = validateGovernedRuleSet(governedRuleSet);
    const evaluation = evaluateGovernedApplication(application);
    const doubleCounting = explainDoubleCountingPrevention(evaluation.score);

    expect(validation.readinessTotal).toBe(100);
    expect(validation.frictionTotal).toBe(100);
    expect(doubleCounting.prevented).toBe(true);
    expect(doubleCounting.duplicatedContributionIds).toEqual([]);
  });

  it("keeps Public Policy Fit separate from operational scoring and credit decisions", () => {
    const evaluation = evaluateGovernedApplication(application);

    expect(governedRuleSet.sourcePackLabel).toBe("Public eligibility and evidence guidance");
    expect(governedRuleSet.disclaimer).toContain("does not produce a credit decision");
    expect(evaluation.publicRuleEvaluations.length).toBeGreaterThan(0);
    expect(evaluation.operationalRuleEvaluations.length).toBeGreaterThan(0);
    expect(evaluation.safetyNote).toContain("not a credit score");
    expect(evaluation.publicRuleEvaluations.every((rule) => rule.stateContribution.includes("no credit decision"))).toBe(true);
  });

  it("supports temporary test-application overrides without mutating the source application", () => {
    const before = JSON.stringify(application);
    const activeEvaluation = evaluateGovernedApplication(application);
    const draftEvaluation = evaluateGovernedApplication(application, {
      factOverrides: {
        openBlockingDocumentCount: 0,
        supportedPropertyTitle: true,
      },
    });

    expect(JSON.stringify(application)).toBe(before);
    expect(draftEvaluation.persisted).toBe(false);
    expect(draftEvaluation.canonicalFacts.openBlockingDocumentCount).toBe(0);
    expect(activeEvaluation.canonicalFacts.openBlockingDocumentCount).not.toBe(0);
  });

  it("runs portfolio simulation without persisting application or active-rule changes", () => {
    const beforeApplication = JSON.stringify(application);
    const draft = cloneRuleSet(activeScoringRuleSet);
    draft.frictionWeights.customerContactConfusion = 40;
    draft.frictionWeights.evidenceEffort = 20;
    draft.status = "draft";
    const simulation = simulateRuleImpact(applications, draft);

    expect(JSON.stringify(application)).toBe(beforeApplication);
    expect(activeScoringRuleSet.status).toBe("active");
    expect(simulation.ruleSet.status).toBe("draft");
    expect(simulation.summary.applicationsEvaluated).toBe(applications.length);
  });

  it("enforces maker-checker release governance, effective dating and rollback", () => {
    const draft = createDraftGovernedRuleSet({ createdBy: "maker-1" });
    const awaitingApproval = requestRuleRelease({
      ruleSet: draft,
      requestedBy: "maker-1",
      changeReason: "Adjust operational routing thresholds.",
      testsPassed: true,
      portfolioImpactReviewed: true,
      effectiveFrom: "2026-07-30",
    });

    expect(() => approveRuleRelease(awaitingApproval, "maker-1")).toThrow("Maker-checker violation");

    const approved = approveRuleRelease(awaitingApproval, "checker-1");
    const scheduled = activateApprovedRuleSet(approved, "2026-07-29");
    const active = activateApprovedRuleSet(scheduled, "2026-07-30");
    const rollback = rollbackRuleSet(active, governedRuleSet);

    expect(scheduled.status).toBe("scheduled");
    expect(active.status).toBe("active");
    expect(rollback.retiredRuleSet.status).toBe("retired");
    expect(rollback.restoredRuleSet.status).toBe("active");
  });

  it("creates human-reviewed operational task recommendations and supports status transitions", () => {
    const evaluation = evaluateGovernedApplication(application);
    const task = evaluation.recommendedTasks[0]!;
    const accepted = transitionOperationalTask(task, "accepted");
    const completed = transitionOperationalTask(accepted, "completed");

    expect(task.status).toBe("suggested");
    expect(task.humanReviewed).toBe(false);
    expect(accepted.status).toBe("accepted");
    expect(accepted.humanReviewed).toBe(true);
    expect(completed.status).toBe("completed");
  });

  it("distinguishes duplicate customer names by application ID and owner pod", () => {
    const duplicate = {
      ...structuredClone(seedApplications[0]!),
      id: "duplicate-customer-demo",
      ownerTeam: "Second pod",
    };
    const duplicatedPortfolio = deriveApplications([seedApplications[0]!, duplicate]);
    const evaluations = duplicatedPortfolio.map((candidate) => evaluateGovernedApplication(candidate));

    expect(evaluations[0]!.customerName).toBe(evaluations[1]!.customerName);
    expect(evaluations[0]!.applicationId).not.toBe(evaluations[1]!.applicationId);
    expect(evaluations[0]!.canonicalFacts.ownerTeam).not.toBe(evaluations[1]!.canonicalFacts.ownerTeam);
  });
});
