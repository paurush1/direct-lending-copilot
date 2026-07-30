import { beforeEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { chatWithApplicationFile } from "@/lib/ai/mockProvider";
import { deriveApplication, deriveApplications, seedApplications } from "@/lib/demo-data";
import { mapIntegratedSnapshotToApplication } from "@/lib/integrated-application-mapper";
import {
  filterApplicationsForQueue,
  getOperatingQueueSummaries,
} from "@/lib/operating-queues";
import { evaluatePolicyPack, policyPack } from "@/lib/policy-pack";
import {
  activeScoringRuleSet,
  cloneRuleSet,
  frictionWeightTotal,
  readinessWeightTotal,
  ruleSimulationPresets,
  validateFrictionWeights,
  validatePriorityWeights,
  validateReadinessWeights,
} from "@/lib/rules/scoring-rule-set";
import {
  filterRuleImpactRows,
  simulateRuleImpact,
  type RuleImpactSimulation,
} from "@/lib/rules/rule-impact-simulator";
import {
  canRunSimulation,
  componentSeverityGuidance,
  createDraftRuleSet,
  defaultRuleImpactFilter,
  defaultRuleImpactLimit,
  draftMatchesActive,
  frictionWeightControls,
  getDisplayRows,
  getPrimaryRuleChange,
  getQueueChangeCount,
  getWeightValidationMessage,
  readinessWeightControls,
  ruleSetsMatch,
  setFrictionWeight,
  setOperationalThreshold,
  setReadinessWeight,
} from "@/lib/rules/rule-simulation-ui";
import {
  createActiveRuleSimulation,
  getDisplayedApplication,
  getDisplayedApplications,
  getSimulationResult,
  isSimulationActive,
  shouldClearSimulationForApiDemoAction,
} from "@/lib/rules/simulation-display";
import {
  evaluateScoringEngine,
  frictionLabelForScore,
  readinessComponentMaximums,
  readinessLabelForScore,
  type ScoreEngineInput,
} from "@/lib/scoring-engine";
import { assertValidDemoToken } from "@/lib/server/env";
import { localIntegratedRepository } from "@/lib/server/integrations/local-repository";
import { scoringInputFromIntegratedSnapshot } from "@/lib/server/integrations/rules";
import {
  applyEventToSnapshot,
  buildSourceEventRecord,
  createIntegratedDemoSeed,
} from "@/lib/server/integrations/processor";
import {
  buildScenarioEvent,
  integrationDemoScenarios,
} from "@/lib/server/integrations/scenarios";
import { integrationEventSchema } from "@/lib/server/integrations/schema";
import {
  integratedDemoApplicationId,
  type ExpectedOutcomeType,
} from "@/lib/server/integrations/types";
import { addDays } from "@/lib/utils";

const alexEvent = buildScenarioEvent(
  "payout-statement-reviewed",
  "2026-07-28T10:00:00.000Z",
);

function cxWeightedDraft() {
  return setFrictionWeight(
    setFrictionWeight(createDraftRuleSet(), "customerContactConfusion", 40),
    "evidenceEffort",
    20,
  );
}

function documentWeightedDraft() {
  return setReadinessWeight(
    setReadinessWeight(createDraftRuleSet(), "mandatoryDocumentsComplete", 35),
    "applicationIdentityComplete",
    20,
  );
}

beforeEach(async () => {
  process.env.DIRECT_LENDING_DATA_MODE = "local";
  process.env.DEMO_EVENT_TOKEN = "test-token";
  delete process.env.OPENAI_API_KEY;
  await localIntegratedRepository.resetAllIntegratedScenarios();
});

describe("integration vertical slice", () => {
  it("adds days to date-only and full ISO timestamp values", () => {
    expect(addDays("2026-07-28", 2)).toBe("2026-07-30");
    expect(addDays("2026-07-28T10:00:00.000Z", 2)).toBe("2026-07-30");
  });

  it("raises a controlled error for invalid date values", () => {
    expect(() => addDays("not-a-real-date", 2)).toThrow(
      "Invalid date value: not-a-real-date",
    );
    expect(() => addDays("2026-02-30", 2)).toThrow(
      "Invalid date value: 2026-02-30",
    );
  });

  it("validates supported source event schemas", () => {
    expect(integrationEventSchema.parse(alexEvent).eventType).toBe(
      "DOCUMENT_STATUS_CHANGED",
    );
    expect(
      integrationEventSchema.parse(buildScenarioEvent("valuation-completed")).payload,
    ).toMatchObject({
      valuationStatus: "Reviewed",
      estimatedPropertyValue: 775000,
    });
    expect(() =>
      integrationEventSchema.parse({
        ...alexEvent,
        payload: {
          documentType: "Payout statement",
          documentName: "Current lender payout statement",
          newStatus: "Invisible",
        },
      }),
    ).toThrow();
  });

  it("rejects invalid demo event tokens on the protected generic event API", () => {
    expect(() => assertValidDemoToken("wrong-token")).toThrow("Invalid demo event token");
    expect(() => assertValidDemoToken("test-token")).not.toThrow();
  });

  it("defines exactly four materially different demo scenarios", () => {
    expect(integrationDemoScenarios).toHaveLength(4);
    expect(new Set(integrationDemoScenarios.map((scenario) => scenario.applicationId)).size).toBe(4);
    expect(new Set(integrationDemoScenarios.map((scenario) => scenario.expectedOutcomeType))).toEqual(
      new Set<ExpectedOutcomeType>([
        "blocker-resolved",
        "partial-progress",
        "third-party-completed",
        "friction-escalated",
      ]),
    );
  });

  it("labels the public policy pack with explicit control boundaries", () => {
    expect(policyPack.label).toBe("Public eligibility and evidence guidance");
    expect(policyPack.disclaimer).toBe(
      "This is not the lender’s complete internal credit policy and does not produce a credit decision.",
    );
  });

  it("contains the required versioned public and regulatory rule set", () => {
    const ruleNames = policyPack.rules.map((rule) => rule.name);

    expect(ruleNames).toEqual(
      expect.arrayContaining([
        "Applicant age at least 18",
        "Australian residence and mobile requirement",
        "Maximum two borrowers",
        "Estimated LVR no greater than 80%",
        "Requested lending between $10,000 and $10 million",
        "Eligible residential or land purpose",
        "Construction loan excluded",
        "Supported property/title assessment",
        "PAYG evidence period",
        "Variable-income evidence period",
        "Self-employed evidence requirements",
        "Rental-income evidence requirements",
        "Serviceability buffer guardrail",
        "Reasonable inquiries and verification requirement",
      ]),
    );

    for (const rule of policyPack.rules) {
      expect(rule.ruleId).toBeTruthy();
      expect(rule.name).toBeTruthy();
      expect(rule.sourceName).toBeTruthy();
      expect(rule.sourceUrl).toMatch(/^https:\/\//);
      expect(rule.sourceLastReviewedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(rule.lastReviewedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(rule.requiredInputs.length).toBeGreaterThan(0);
      expect(rule.severity).toMatch(/hard-stop|review|information/);
      expect(rule.humanReviewRequired).toBe(true);
    }
  });

  it("returns not evaluated for regulatory guardrails when complete lender inputs are unavailable", () => {
    const application = deriveApplication(
      mapIntegratedSnapshotToApplication(
        createIntegratedDemoSeed("APP-INTEGRATION-DEMO-001", "2026-07-28T09:00:00.000Z"),
      ),
    );
    const evaluations = evaluatePolicyPack(application);

    expect(evaluations.find((rule) => rule.ruleId === "REG-APRA-001")?.result).toBe("not-evaluated");
    expect(evaluations.find((rule) => rule.ruleId === "REG-ASIC-001")?.result).toBe("not-evaluated");
    expect(evaluations.find((rule) => rule.ruleId === "PUB-ELIG-006")?.result).toBe("not-evaluated");
    expect(evaluations.find((rule) => rule.ruleId === "PUB-ELIG-008")?.result).toBe("not-evaluated");
  });

  it("readiness component maximums and stakeholder weights total 100", () => {
    expect(Object.values(readinessComponentMaximums).reduce((total, points) => total + points, 0)).toBe(100);
    expect(readinessWeightTotal(activeScoringRuleSet)).toBe(100);
    expect(frictionWeightTotal(activeScoringRuleSet)).toBe(100);
    expect(validateReadinessWeights(activeScoringRuleSet)).toBe(true);
    expect(validateFrictionWeights(activeScoringRuleSet)).toBe(true);
    expect(readinessWeightControls.map((control) => control.label)).toEqual([
      "Application and identity complete",
      "Financial evidence complete",
      "Property and valuation complete",
      "Mandatory documents complete",
      "Credit and settlement stages complete",
    ]);
    expect(frictionWeightControls.map((control) => control.label)).toEqual([
      "Evidence effort",
      "Customer contact and confusion",
      "Delay and SLA risk",
      "Rework and application complexity",
    ]);
  });

  it("disables simulation and raises controlled errors when weight totals are invalid", () => {
    const invalidReadiness = setReadinessWeight(createDraftRuleSet(), "mandatoryDocumentsComplete", 31);
    const invalidFriction = setFrictionWeight(createDraftRuleSet(), "customerContactConfusion", 31);

    expect(canRunSimulation(activeScoringRuleSet)).toBe(true);
    expect(canRunSimulation(invalidReadiness)).toBe(false);
    expect(canRunSimulation(invalidFriction)).toBe(false);
    expect(getWeightValidationMessage(invalidReadiness)).toContain(
      "Readiness weights total 101; they must total 100.",
    );
    expect(getWeightValidationMessage(invalidFriction)).toContain(
      "Friction weights total 101; they must total 100.",
    );
    expect(() =>
      evaluateScoringEngine(scoringInputFromIntegratedSnapshot(createIntegratedDemoSeed()), invalidReadiness),
    ).toThrow("Readiness component weights must total 100.");
    expect(() =>
      evaluateScoringEngine(scoringInputFromIntegratedSnapshot(createIntegratedDemoSeed()), invalidFriction),
    ).toThrow("Friction component weights must total 100.");
  });

  it("scores Alex Morgan baseline from non-overlapping weighted components", () => {
    const result = evaluateScoringEngine(
      scoringInputFromIntegratedSnapshot(
        createIntegratedDemoSeed("APP-INTEGRATION-DEMO-001", "2026-07-28T09:00:00.000Z"),
      ),
    );

    expect(result.readinessScore).toBe(54);
    expect(result.frictionScore).toBe(76);
    expect(result.operationalPriorityIndex).toBe(64);
    expect(result.operationalPriorityBand).toBe("High");
    expect(result.recommendedQueue).toBe("Rescue now");
    expect(result.triggeredRules).toEqual(result.rulesTriggered);
    expect(result.readinessContributions.map((item) => [item.contributionId, item.name, item.points])).toEqual([
      ["READINESS-APP-IDENTITY", "Application and identity complete", 25],
      ["READINESS-FINANCIAL-EVIDENCE", "Financial evidence complete", 15],
      ["READINESS-VALUATION", "Property and valuation complete", 10],
      ["READINESS-DOCS", "Mandatory documents complete", 4],
      ["READINESS-CREDIT-SETTLEMENT", "Credit and settlement stages complete", 0],
    ]);
    expect(result.frictionContributions.map((item) => [item.contributionId, item.name, item.points, item.severity])).toEqual([
      ["FRICTION-EVIDENCE-EFFORT", "Evidence effort", 30, "Critical"],
      ["FRICTION-CONTACT-CONFUSION", "Customer contact and confusion", 30, "Critical"],
      ["FRICTION-DELAY-SLA", "Delay and SLA risk", 12.5, "Moderate"],
      ["FRICTION-REWORK-COMPLEXITY", "Rework and application complexity", 3.75, "Low"],
    ]);
  });

  it("score totals reconcile to the component ledger", () => {
    const result = evaluateScoringEngine(scoringInputFromIntegratedSnapshot(createIntegratedDemoSeed()));
    const readinessComponentTotal = result.readinessContributions.reduce(
      (total, contribution) => total + contribution.points,
      0,
    );
    const frictionComponentTotal = Math.round(
      result.frictionContributions.reduce((total, contribution) => total + contribution.points, 0),
    );

    expect(result.readinessScore).toBe(readinessComponentTotal);
    expect(result.frictionScore).toBe(frictionComponentTotal);
    expect(result.readinessContributions.every((item) => item.evidenceUsed.length > 0 || item.result === "not_evaluated")).toBe(true);
    expect(result.frictionContributions.every((item) => item.severity && item.severityMultiplier !== undefined)).toBe(true);
  });

  it("consolidates overlapping customer-contact signals into one friction component", () => {
    const result = evaluateScoringEngine({
      coreApplicationComplete: true,
      identityKycComplete: true,
      incomeAndLiabilityEvidenceComplete: true,
      valuationStatus: "Reviewed",
      mandatoryDocuments: [],
      customerContactCount: 6,
      unresolvedQuestionPresent: true,
      highFrictionSupportNotePresent: true,
      unresolvedFollowUpCount: 4,
      daysInCurrentStage: 0,
      daysSinceLastCustomerActivity: 0,
      rejectedDocumentPresent: false,
    });

    expect(result.frictionContributions.filter((item) => item.contributionId === "FRICTION-CONTACT-CONFUSION")).toHaveLength(1);
    expect(result.frictionContributions).toHaveLength(4);
    expect(result.frictionContributions.find((item) => item.contributionId === "FRICTION-CONTACT-CONFUSION")).toMatchObject({
      severity: "Critical",
      points: 30,
    });
  });

  it("threshold changes alter friction labels without changing public policy fit", () => {
    const input: ScoreEngineInput = {
      coreApplicationComplete: true,
      identityKycComplete: true,
      incomeAndLiabilityEvidenceComplete: true,
      valuationStatus: "Reviewed",
      mandatoryDocuments: [
        {
          documentType: "Payout statement",
          documentName: "Payout statement",
          status: "Reviewed",
          required: true,
          blocker: true,
        },
      ],
      customerContactCount: 3,
      unresolvedQuestionPresent: true,
      daysInCurrentStage: 5,
      daysSinceLastCustomerActivity: 5,
      highFrictionSupportNotePresent: true,
      unresolvedFollowUpCount: 0,
      rejectedDocumentPresent: false,
    };
    const draft = cloneRuleSet(activeScoringRuleSet);
    draft.scoreThresholds.friction.highFriction = 70;
    const activeResult = evaluateScoringEngine(input);
    const simulatedResult = evaluateScoringEngine(input, draft);

    expect(activeResult.frictionScore).toBe(66);
    expect(activeResult.frictionLabel).toBe("High friction");
    expect(simulatedResult.frictionScore).toBe(66);
    expect(simulatedResult.frictionLabel).toBe("Moderate friction");
  });

  it("default rule-set simulation reproduces active application scores", () => {
    const applications = deriveApplications(seedApplications);
    const simulation = simulateRuleImpact(applications, activeScoringRuleSet);

    expect(activeScoringRuleSet.status).toBe("active");
    expect(activeScoringRuleSet.operationalPriorityWeights).toEqual({
      frictionWeight: 0.6,
      readinessGapWeight: 0.4,
    });
    expect(simulation.summary.applicationsAffected).toBe(0);
    expect(
      simulation.rows.every(
        (row) =>
          row.currentReadiness === row.simulatedReadiness &&
          row.currentFriction === row.simulatedFriction &&
          row.currentPriorityIndex === row.simulatedPriorityIndex &&
          row.currentQueue === row.simulatedQueue,
      ),
    ).toBe(true);
  });

  it("requires operational priority weights to total 1", () => {
    const draft = cloneRuleSet(activeScoringRuleSet);
    draft.operationalPriorityWeights = {
      frictionWeight: 0.7,
      readinessGapWeight: 0.2,
    };

    expect(validatePriorityWeights(activeScoringRuleSet.operationalPriorityWeights)).toBe(true);
    expect(validatePriorityWeights(draft.operationalPriorityWeights)).toBe(false);
    expect(() =>
      evaluateScoringEngine(scoringInputFromIntegratedSnapshot(createIntegratedDemoSeed()), draft),
    ).toThrow("Operational priority weights must total 1.");
  });

  it("simulated queue outcomes are deterministic and source applications are not mutated", () => {
    const applications = deriveApplications(seedApplications);
    const before = JSON.stringify(applications);
    const draft = setOperationalThreshold(createDraftRuleSet(), "rescueNowFrictionThreshold", 60);
    const first = simulateRuleImpact(applications, draft);
    const second = simulateRuleImpact(applications, draft);

    expect(second.rows.map((row) => [row.applicationId, row.simulatedQueue, row.simulatedPriorityIndex])).toEqual(
      first.rows.map((row) => [row.applicationId, row.simulatedQueue, row.simulatedPriorityIndex]),
    );
    expect(JSON.stringify(applications)).toBe(before);
    expect(filterRuleImpactRows(first.rows, "changed").length).toBe(first.summary.applicationsAffected);
    expect(filterRuleImpactRows(first.rows, "queue-changed").every((row) => row.currentQueue !== row.simulatedQueue)).toBe(true);
  });

  it("simulation does not persist source events, traces or audit events", async () => {
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);
    expect(snapshot).toBeTruthy();

    const application = deriveApplication(mapIntegratedSnapshotToApplication(snapshot!));
    simulateRuleImpact([application], cxWeightedDraft());
    const afterSimulation = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(afterSimulation?.sourceEvents).toHaveLength(snapshot?.sourceEvents.length ?? 0);
    expect(afterSimulation?.policyEvaluations).toHaveLength(snapshot?.policyEvaluations.length ?? 0);
    expect(afterSimulation?.decisionTraces).toHaveLength(snapshot?.decisionTraces.length ?? 0);
    expect(afterSimulation?.auditEvents).toHaveLength(snapshot?.auditEvents.length ?? 0);
    expect(afterSimulation?.application.readinessScore).toBe(snapshot?.application.readinessScore);
    expect(afterSimulation?.application.frictionScore).toBe(snapshot?.application.frictionScore);
  });

  it("presets create valid draft configurations and reset returns exact baseline results", () => {
    const applications = deriveApplications(seedApplications);
    const cxPreset = ruleSimulationPresets.find((preset) => preset.presetId === "cx-sensitive-policy");
    const slaPreset = ruleSimulationPresets.find((preset) => preset.presetId === "sla-sensitive-policy");
    const documentPreset = ruleSimulationPresets.find((preset) => preset.presetId === "document-completion-focus");
    const resetSimulation = simulateRuleImpact(applications, cloneRuleSet(activeScoringRuleSet));

    expect(cxPreset).toBeTruthy();
    expect(slaPreset).toBeTruthy();
    expect(documentPreset).toBeTruthy();
    expect(cxPreset!.apply(activeScoringRuleSet).frictionWeights.customerContactConfusion).toBeGreaterThan(
      activeScoringRuleSet.frictionWeights.customerContactConfusion,
    );
    expect(slaPreset!.apply(activeScoringRuleSet).operationalThresholds.stageDelayThreshold).toBeLessThan(
      activeScoringRuleSet.operationalThresholds.stageDelayThreshold,
    );
    expect(documentPreset!.apply(activeScoringRuleSet).readinessWeights.mandatoryDocumentsComplete).toBeGreaterThan(
      activeScoringRuleSet.readinessWeights.mandatoryDocumentsComplete,
    );
    expect(ruleSimulationPresets.every((preset) => readinessWeightTotal(preset.apply(activeScoringRuleSet)) === 100)).toBe(true);
    expect(ruleSimulationPresets.every((preset) => frictionWeightTotal(preset.apply(activeScoringRuleSet)) === 100)).toBe(true);
    expect(ruleSimulationPresets.map((preset) => preset.name)).toEqual([
      "Current rules",
      "Customer-experience focus",
      "Faster SLA escalation",
      "Document-completion focus",
    ]);
    expect(resetSimulation.summary.applicationsAffected).toBe(0);
    expect(activeScoringRuleSet.status).toBe("active");
  });

  it("executive controls populate draft weights and thresholds without changing active rules", () => {
    const draft = createDraftRuleSet();
    const documentDraft = documentWeightedDraft();
    const contactDraft = cxWeightedDraft();
    const stageDelayDraft = setOperationalThreshold(draft, "stageDelayThreshold", 4);
    const rescueThresholdDraft = setOperationalThreshold(draft, "rescueNowFrictionThreshold", 68);

    expect(documentDraft.readinessWeights.mandatoryDocumentsComplete).toBe(35);
    expect(readinessWeightTotal(documentDraft)).toBe(100);
    expect(contactDraft.frictionWeights.customerContactConfusion).toBe(40);
    expect(frictionWeightTotal(contactDraft)).toBe(100);
    expect(stageDelayDraft.operationalThresholds.stageDelayThreshold).toBe(4);
    expect(rescueThresholdDraft.operationalThresholds.rescueNowFrictionThreshold).toBe(68);
    expect(rescueThresholdDraft.scoreThresholds.friction.atRiskOfAbandonment).toBe(68);
    expect(activeScoringRuleSet.readinessWeights.mandatoryDocumentsComplete).toBe(30);
    expect(draftMatchesActive(createDraftRuleSet())).toBe(true);
    expect(draftMatchesActive(rescueThresholdDraft)).toBe(false);
  });

  it("advanced component guidance is read-only and explains severity determination", () => {
    expect(componentSeverityGuidance.map((component) => component.component)).toEqual([
      "Evidence effort",
      "Customer contact and confusion",
      "Delay and SLA risk",
      "Rework and application complexity",
    ]);
    expect(componentSeverityGuidance.every((component) => component.sourceInputs.length > 0)).toBe(true);
    expect(componentSeverityGuidance.every((component) => component.none && component.low && component.moderate && component.high && component.critical)).toBe(true);
  });

  it("hides impact results when no values change and updates results only after run simulation", () => {
    const applications = deriveApplications(seedApplications);
    const activeDraft = createDraftRuleSet();
    const editedDraft = cxWeightedDraft();
    let lastRun: RuleImpactSimulation | null = null;

    expect(draftMatchesActive(activeDraft)).toBe(true);
    expect(lastRun).toBeNull();

    lastRun = simulateRuleImpact(applications, activeDraft);
    expect(lastRun.summary.applicationsAffected).toBe(0);
    expect(ruleSetsMatch(lastRun.ruleSet, activeScoringRuleSet)).toBe(true);

    expect(editedDraft.frictionWeights.customerContactConfusion).toBe(40);
    expect(lastRun.summary.applicationsAffected).toBe(0);

    lastRun = simulateRuleImpact(applications, editedDraft);
    expect(lastRun.summary.applicationsAffected).toBeGreaterThan(0);
  });

  it("defaults to changed applications only and limits changed results to the top 10", () => {
    const duplicatedPortfolio = deriveApplications([
      ...seedApplications,
      ...seedApplications.map((application, index) => ({
        ...JSON.parse(JSON.stringify(application)),
        id: `${application.id}-DUP-${index}`,
      })),
      ...seedApplications.map((application, index) => ({
        ...JSON.parse(JSON.stringify(application)),
        id: `${application.id}-DUP2-${index}`,
      })),
    ]);
    const simulation = simulateRuleImpact(duplicatedPortfolio, cxWeightedDraft());
    const allChanged = getDisplayRows({ simulation, filter: defaultRuleImpactFilter, showAll: true });
    const topRows = getDisplayRows({ simulation, filter: defaultRuleImpactFilter, showAll: false });

    expect(defaultRuleImpactFilter).toBe("changed");
    expect(allChanged.length).toBeGreaterThan(defaultRuleImpactLimit);
    expect(topRows).toHaveLength(defaultRuleImpactLimit);
    expect(topRows).toEqual(
      allChanged
        .slice()
        .sort((left, right) => Math.abs(right.priorityDelta) - Math.abs(left.priorityDelta))
        .slice(0, defaultRuleImpactLimit),
    );
  });

  it("distinguishes duplicate customer names using application ID and pod", () => {
    const duplicateNamePortfolio = deriveApplications([
      ...seedApplications.slice(0, 2),
      {
        ...JSON.parse(JSON.stringify(seedApplications[0])),
        id: "APP-DUPLICATE-CUSTOMER-NAME",
        ownerTeam: "Duplicate customer pod",
      },
    ]);
    const rows = simulateRuleImpact(duplicateNamePortfolio, cxWeightedDraft()).rows.filter(
      (row) => row.customerName === duplicateNamePortfolio[0].customerProfile.customerName,
    );

    expect(rows.length).toBeGreaterThan(1);
    expect(new Set(rows.map((row) => row.applicationId)).size).toBe(rows.length);
    expect(new Set(rows.map((row) => row.ownerTeam)).size).toBeGreaterThan(1);
  });

  it("application explanations show the primary changed component, queue impact and action", () => {
    const applications = deriveApplications(seedApplications);
    const row = getDisplayRows({
      simulation: simulateRuleImpact(applications, cxWeightedDraft()),
      filter: defaultRuleImpactFilter,
      showAll: true,
    })[0];
    const primaryRule = getPrimaryRuleChange(row);

    expect(primaryRule).toBeTruthy();
    expect(primaryRule?.ruleId).toBe("FRICTION-CONTACT-CONFUSION");
    expect(primaryRule?.baselinePoints).toBe(22.5);
    expect(primaryRule?.simulatedPoints).toBe(30);
    expect(primaryRule?.scoreDelta).toBe(7.5);
    expect(row.currentRecommendedAction).toBeTruthy();
    expect(row.simulatedRecommendedAction).toBeTruthy();
    expect(row.currentQueue).toBeTruthy();
    expect(row.simulatedQueue).toBeTruthy();
  });

  it("portfolio result summary exposes queue changes for simplified results", () => {
    const applications = deriveApplications(seedApplications);
    const simulation = simulateRuleImpact(
      applications,
      setOperationalThreshold(createDraftRuleSet(), "rescueNowFrictionThreshold", 60),
    );

    expect(getQueueChangeCount(simulation)).toBe(
      simulation.rows.filter((row) => row.currentQueue !== row.simulatedQueue).length,
    );
  });

  it("CX-sensitive preset produces a meaningful multi-application demo impact", () => {
    const applications = deriveApplications(seedApplications);
    const cxPreset = ruleSimulationPresets.find((preset) => preset.presetId === "cx-sensitive-policy");
    const simulation = simulateRuleImpact(applications, cxPreset!.apply(activeScoringRuleSet));

    expect(simulation.summary.applicationsAffected).toBeGreaterThan(1);
    expect(simulation.rows.some((row) => row.currentFrictionLabel !== row.simulatedFrictionLabel)).toBe(true);
    expect(simulation.rows.some((row) => row.frictionDelta !== 0)).toBe(true);
  });

  it("activating simulation is keyed by application ID and does not mutate baseline applications", () => {
    const applications = deriveApplications(seedApplications);
    const before = JSON.stringify(applications);
    const draft = cxWeightedDraft();
    const simulation = simulateRuleImpact(applications, draft);
    const activeSimulation = createActiveRuleSimulation({
      ruleSet: draft,
      simulation,
      activatedAt: "2026-07-29T10:00:00.000Z",
    });
    const displayed = getDisplayedApplications(applications, activeSimulation);

    expect(JSON.stringify(applications)).toBe(before);
    expect(isSimulationActive(activeSimulation)).toBe(true);
    expect(Object.keys(activeSimulation.resultsByApplicationId)).toEqual(
      expect.arrayContaining(applications.map((application) => application.id)),
    );
    expect(Object.keys(activeSimulation.resultsByApplicationId)).not.toContain(
      applications[0].customerProfile.customerName,
    );
    expect(displayed.some((application) => application.simulation?.isAffected)).toBe(true);
  });

  it("Workbench display values, saved-view counts and filters use simulated results", () => {
    const applications = deriveApplications(seedApplications);
    const draft = cxWeightedDraft();
    const simulation = simulateRuleImpact(applications, draft);
    const activeSimulation = createActiveRuleSimulation({ ruleSet: draft, simulation });
    const displayed = getDisplayedApplications(applications, activeSimulation);
    const changedResult = simulation.rows.find(
      (row) => row.currentQueue !== row.simulatedQueue || row.frictionDelta !== 0,
    );

    expect(changedResult).toBeTruthy();

    const displayedChanged = displayed.find((application) => application.id === changedResult!.applicationId);
    const rescueSummary = getOperatingQueueSummaries(displayed).find((summary) => summary.key === "Rescue now");
    const rescueRows = filterApplicationsForQueue(displayed, "Rescue now");

    expect(displayedChanged?.friction.score).toBe(changedResult?.simulatedFriction);
    expect(displayedChanged?.readiness.percentage).toBe(changedResult?.simulatedReadiness);
    expect(displayedChanged?.decisionTrace.calculatedResult.operatingQueue).toBe(changedResult?.simulatedQueue);
    expect(rescueSummary?.count).toBe(rescueRows.length);
    expect(rescueRows.every((application) => application.decisionTrace.calculatedResult.operatingQueue === "Rescue now")).toBe(true);
    expect(displayed.filter((application) => application.simulation?.isAffected).length).toBe(
      simulation.summary.applicationsAffected,
    );
  });

  it("application detail display matches Workbench simulation values and keeps baseline visible", () => {
    const applications = deriveApplications(seedApplications);
    const draft = cxWeightedDraft();
    const simulation = simulateRuleImpact(applications, draft);
    const activeSimulation = createActiveRuleSimulation({ ruleSet: draft, simulation });
    const displayedApplications = getDisplayedApplications(applications, activeSimulation);
    const workbenchApplication = displayedApplications.find((application) => application.simulation?.isAffected);

    expect(workbenchApplication).toBeTruthy();

    const detailApplication = getDisplayedApplication(applications, workbenchApplication!.id, activeSimulation);
    const result = getSimulationResult(activeSimulation, workbenchApplication!.id);

    expect(detailApplication?.readiness.percentage).toBe(workbenchApplication?.readiness.percentage);
    expect(detailApplication?.friction.score).toBe(workbenchApplication?.friction.score);
    expect(detailApplication?.decisionTrace.calculatedResult.operatingQueue).toBe(
      workbenchApplication?.decisionTrace.calculatedResult.operatingQueue,
    );
    expect(result?.currentReadiness).toBeDefined();
    expect(result?.simulatedReadiness).toBe(detailApplication?.readiness.percentage);
    expect(result?.currentFriction).toBeDefined();
    expect(result?.simulatedFriction).toBe(detailApplication?.friction.score);
  });

  it("unaffected applications remain unchanged under the simulation overlay", () => {
    const applications = deriveApplications(seedApplications);
    const draft = createDraftRuleSet();
    const simulation = simulateRuleImpact(applications, draft);
    const activeSimulation = createActiveRuleSimulation({ ruleSet: draft, simulation });
    const unaffectedRow = simulation.rows.find((row) => !row.rulesCausingChange.length);
    const unaffectedApplication = getDisplayedApplication(applications, unaffectedRow!.applicationId, activeSimulation);
    const unaffectedResult = getSimulationResult(activeSimulation, unaffectedRow!.applicationId);

    expect(unaffectedRow).toBeTruthy();
    expect(unaffectedApplication?.simulation?.isAffected).toBe(false);
    expect(unaffectedApplication?.friction.score).toBe(unaffectedResult?.currentFriction);
    expect(unaffectedApplication?.readiness.percentage).toBe(unaffectedResult?.currentReadiness);
  });

  it("Exit simulation restores exact baseline display values", () => {
    const applications = deriveApplications(seedApplications);
    const draft = cxWeightedDraft();
    const activeSimulation = createActiveRuleSimulation({
      ruleSet: draft,
      simulation: simulateRuleImpact(applications, draft),
    });
    const displayedWithSimulation = getDisplayedApplications(applications, activeSimulation);
    const displayedAfterExit = getDisplayedApplications(applications, null);

    expect(displayedWithSimulation).not.toEqual(applications);
    expect(JSON.stringify(displayedAfterExit)).toBe(JSON.stringify(applications));
  });

  it("API processing actions clear stale simulation mode without writing simulated records", async () => {
    const applications = deriveApplications(seedApplications);
    const draft = cxWeightedDraft();
    const activeSimulation = createActiveRuleSimulation({
      ruleSet: draft,
      simulation: simulateRuleImpact(applications, draft),
    });
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(shouldClearSimulationForApiDemoAction(activeSimulation, "send")).toBe(true);
    expect(shouldClearSimulationForApiDemoAction(activeSimulation, "reset")).toBe(true);
    expect(shouldClearSimulationForApiDemoAction(activeSimulation, "reset-all")).toBe(true);

    getDisplayedApplications(applications, activeSimulation);
    const afterDisplay = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(afterDisplay?.sourceEvents).toHaveLength(snapshot?.sourceEvents.length ?? 0);
    expect(afterDisplay?.decisionTraces).toHaveLength(snapshot?.decisionTraces.length ?? 0);
    expect(afterDisplay?.auditEvents).toHaveLength(snapshot?.auditEvents.length ?? 0);
    expect(afterDisplay?.application.readinessScore).toBe(snapshot?.application.readinessScore);
    expect(afterDisplay?.application.frictionScore).toBe(snapshot?.application.frictionScore);
  });

  it("previews payout statement reviewed as readiness 80 and friction 60 without persistence", async () => {
    const { POST } = await import("@/app/api/demo/score-preview/route");
    const response = await POST(
      new Request("http://localhost/api/demo/score-preview", {
        method: "POST",
        body: JSON.stringify({ payoutStatementStatus: "Reviewed" }),
      }),
    );
    const payload = await response.json();
    const snapshotAfterPreview = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(response.status).toBe(200);
    expect(payload.persistedCurrentState.readinessScore).toBe(54);
    expect(payload.persistedCurrentState.frictionScore).toBe(76);
    expect(payload.previewState.readinessScore).toBe(80);
    expect(payload.previewState.frictionScore).toBe(60);
    expect(payload.readinessDelta).toBe(26);
    expect(payload.frictionDelta).toBe(-16);
    expect(payload.persisted).toBe(false);
    expect(snapshotAfterPreview?.documents[0]?.status).toBe("Missing");
    expect(snapshotAfterPreview?.sourceEvents).toHaveLength(0);
  });

  it("preview and actual API event return matching Alex scores", async () => {
    const { POST: previewPost } = await import("@/app/api/demo/score-preview/route");
    const previewResponse = await previewPost(
      new Request("http://localhost/api/demo/score-preview", {
        method: "POST",
        body: JSON.stringify({ payoutStatementStatus: "Reviewed" }),
      }),
    );
    const previewPayload = await previewResponse.json();
    const actual = await localIntegratedRepository.processSourceEvent(alexEvent);

    expect(actual.processingStatus).toBe("processed");
    expect(actual.newState.readinessScore).toBe(previewPayload.previewState.readinessScore);
    expect(actual.newState.frictionScore).toBe(previewPayload.previewState.frictionScore);
    expect(actual.newState.operatingQueue).toBe(previewPayload.previewState.operatingQueue);
  });

  it("caps score boundaries and applies exact readiness/friction labels", () => {
    const capped = evaluateScoringEngine({
      coreApplicationComplete: true,
      identityKycComplete: true,
      incomeAndLiabilityEvidenceComplete: true,
      valuationStatus: "Pending",
      mandatoryDocuments: [
        {
          documentType: "Rejected",
          documentName: "Rejected evidence",
          status: "Rejected",
          required: true,
          blocker: true,
        },
      ],
      creditAssessmentComplete: true,
      settlementPreparationComplete: true,
      customerContactCount: 9,
      unresolvedQuestionPresent: true,
      daysInCurrentStage: 30,
      daysSinceLastCustomerActivity: 30,
      highFrictionSupportNotePresent: true,
      unresolvedFollowUpCount: 9,
      rejectedDocumentPresent: true,
    });

    expect(capped.readinessScore).toBeGreaterThanOrEqual(0);
    expect(capped.readinessScore).toBeLessThanOrEqual(100);
    expect(capped.frictionScore).toBeGreaterThanOrEqual(0);
    expect(capped.frictionScore).toBeLessThanOrEqual(100);
    expect(readinessLabelForScore(41)).toBe("Not ready");
    expect(readinessLabelForScore(42)).toBe("Customer action required");
    expect(readinessLabelForScore(66)).toBe("Lending review ready");
    expect(readinessLabelForScore(84)).toBe("Settlement prep ready");
    expect(frictionLabelForScore(29)).toBe("Low friction");
    expect(frictionLabelForScore(30)).toBe("Moderate friction");
    expect(frictionLabelForScore(55)).toBe("High friction");
    expect(frictionLabelForScore(75)).toBe("At risk of abandonment");
  });

  it("returns visible not-evaluated contributions for missing inputs", () => {
    const result = evaluateScoringEngine({
      mandatoryDocuments: [],
    });

    expect(result.mattersNotEvaluated.map((item) => item.contributionId)).toEqual(
      expect.arrayContaining([
        "READINESS-APP-IDENTITY",
        "READINESS-FINANCIAL-EVIDENCE",
        "READINESS-VALUATION",
        "READINESS-DOCS",
      ]),
    );
  });

  it("keeps public policy outcomes separate from numerical scores", () => {
    const seed = createIntegratedDemoSeed("APP-INTEGRATION-DEMO-001", "2026-07-28T09:00:00.000Z");
    const input = scoringInputFromIntegratedSnapshot(seed);
    const beforePolicy = evaluateScoringEngine(input);
    const application = deriveApplication(mapIntegratedSnapshotToApplication(seed));
    const policyEvaluations = evaluatePolicyPack(application);
    const afterPolicy = evaluateScoringEngine(input);

    expect(policyEvaluations.some((rule) => rule.result === "not-evaluated")).toBe(true);
    expect(afterPolicy.readinessScore).toBe(beforePolicy.readinessScore);
    expect(afterPolicy.frictionScore).toBe(beforePolicy.frictionScore);
  });

  it("keeps Alex Morgan blocker resolution ready for lending review", () => {
    const seed = createIntegratedDemoSeed("APP-INTEGRATION-DEMO-001", "2026-07-28T09:00:00.000Z");
    const processed = applyEventToSnapshot({
      snapshot: seed,
      event: alexEvent,
      sourceEventId: "event-1",
      now: "2026-07-28T10:00:00.000Z",
    });

    expect(processed.previousState.readinessScore).toBe(54);
    expect(processed.previousState.documentStatus).toBe("Missing");
    expect(processed.newState.documentStatuses["Current lender payout statement"]).toBe("Reviewed");
    expect(processed.newState.readinessScore).toBe(80);
    expect(processed.newState.frictionScore).toBe(60);
    expect(processed.newState.operationalStatus).toBe("Ready for review");
    expect(processed.newState.operatingQueue).toBe("Ready for lending review");
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-DOC-002" && rule.result === "met")).toBe(true);
    expect(processed.auditEvent.metadata?.creditDecisionMade).toBe(false);
  });

  it("keeps Priya and Arun Mehta in partial-progress document handling", () => {
    const event = buildScenarioEvent("income-evidence-partial", "2026-07-28T10:00:00.000Z");
    const seed = createIntegratedDemoSeed("APP-INTEGRATION-DEMO-002", "2026-07-28T09:00:00.000Z");
    const processed = applyEventToSnapshot({ snapshot: seed, event, sourceEventId: "event-2", now: "2026-07-28T10:00:00.000Z" });

    expect(processed.newState.readinessScore).toBe(47);
    expect(processed.newState.readinessScore).toBeLessThan(80);
    expect(processed.newState.operationalStatus).toBe("Customer action required");
    expect(processed.newState.operatingQueue).toBe("Documents pending");
    expect(processed.newState.documentStatuses["Latest payslips"]).toBe("Reviewed");
    expect(processed.newState.documentStatuses["Bonus income evidence"]).toBe("Missing");
    expect(processed.newState.primaryBlocker).toBe("Bonus income evidence missing");
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-DOC-PARTIAL-001" && rule.result === "met")).toBe(true);
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-READY-001" && rule.result === "met")).toBe(false);
  });

  it("moves Emily Carter from valuation dependency to lending-review readiness", () => {
    const event = buildScenarioEvent("valuation-completed", "2026-07-28T10:00:00.000Z");
    const seed = createIntegratedDemoSeed("APP-INTEGRATION-DEMO-003", "2026-07-28T09:00:00.000Z");
    const processed = applyEventToSnapshot({ snapshot: seed, event, sourceEventId: "event-3", now: "2026-07-28T10:00:00.000Z" });

    expect(processed.newState.readinessScore).toBeGreaterThanOrEqual(80);
    expect(processed.newState.frictionScore).toBe(39);
    expect(processed.newState.operationalStatus).toBe("Ready for review");
    expect(processed.newState.operatingQueue).toBe("Ready for lending review");
    expect(processed.newState.valuationStatus).toBe("Reviewed");
    expect(processed.newState.primaryBlocker).toBeNull();
    expect(processed.documents.find((document) => document.documentType === "Valuation outcome")?.status).toBe("Reviewed");
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-VAL-001" && rule.result === "met")).toBe(true);
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-FRICTION-VAL-001" && rule.result === "met")).toBe(true);
  });

  it("persists Daniel Brooks CRM escalation without changing document readiness", () => {
    const event = buildScenarioEvent("repeat-contact-escalated", "2026-07-28T10:00:00.000Z");
    const seed = createIntegratedDemoSeed("APP-INTEGRATION-DEMO-004", "2026-07-28T09:00:00.000Z");
    const processed = applyEventToSnapshot({ snapshot: seed, event, sourceEventId: "event-4", now: "2026-07-28T10:00:00.000Z" });

    expect(processed.newState.readinessScore).toBe(72);
    expect(processed.newState.frictionScore).toBeGreaterThanOrEqual(75);
    expect(processed.newState.operationalStatus).toBe("Customer action required");
    expect(processed.newState.operatingQueue).toBe("Human intervention today");
    expect(processed.newState.documentStatuses["Rental income statement"]).toBe("Missing");
    expect(processed.newState.documentStatuses["Current lease agreement"]).toBe("Missing");
    expect(processed.interactions).toHaveLength(3);
    expect(processed.recommendedAction.toLowerCase()).toContain("specialist callback");
    expect(processed.rulesTriggered.some((rule) => rule.ruleId === "RULE-CRM-ESCALATION-001" && rule.result === "met")).toBe(true);
  });

  it("maps an integrated source-event timestamp to a date-only last activity field", () => {
    const seed = createIntegratedDemoSeed("2026-07-28T09:00:00.000Z");
    const snapshotWithSourceEvent = {
      ...seed,
      sourceEvents: [buildSourceEventRecord(alexEvent, "2026-07-28T10:05:00.000Z", "event-1")],
    };
    const application = mapIntegratedSnapshotToApplication(snapshotWithSourceEvent);

    expect(application.lastCustomerActivityDate).toBe("2026-07-28");
  });

  it("derives an integrated application after document review without throwing", () => {
    const seed = createIntegratedDemoSeed("2026-07-28T09:00:00.000Z");
    const sourceEvent = buildSourceEventRecord(alexEvent, "2026-07-28T10:05:00.000Z", "event-1");
    const processed = applyEventToSnapshot({
      snapshot: seed,
      event: alexEvent,
      sourceEventId: sourceEvent.id,
      now: "2026-07-28T10:05:00.000Z",
    });
    const application = mapIntegratedSnapshotToApplication({
      application: processed.application,
      documents: processed.documents,
      interactions: processed.interactions,
      sourceEvents: [sourceEvent],
      policyEvaluations: processed.policyEvaluations,
      decisionTraces: [processed.decisionTrace],
      auditEvents: [processed.auditEvent],
    });

    expect(() => deriveApplication(application)).not.toThrow();

    const derived = deriveApplication(application);
    expect(derived.readiness.percentage).toBeGreaterThanOrEqual(80);
    expect(derived.operationalStatus).toBe("Ready for review");
    expect(derived.decisionTrace.calculatedResult.operatingQueue).toBe("Ready for lending review");
  });

  it("does not expose backend storage wording as a recommended action", () => {
    const application = deriveApplication({
      ...structuredClone(seedApplications[0]!),
      persistedOperatingState: {
        readinessScore: 52,
        frictionScore: 89,
        operatingQueue: "Rescue now",
        recommendedAction: "Persisted Supabase record loaded from normalized core tables.",
      },
    });

    expect(application.nextBestActions[0]?.title).toBe(
      "Review the file and confirm the next customer or lending-team action.",
    );
    expect(application.nextBestActions[0]?.title).not.toMatch(/supabase|normalized core|persisted/i);
    expect(application.decisionTrace.recommendedAction.action).not.toMatch(
      /supabase|normalized core|persisted/i,
    );
  });

  it("persists all four scenario outcomes in local fallback", async () => {
    const expectations: Record<string, (result: Awaited<ReturnType<typeof localIntegratedRepository.processSourceEvent>>) => void> = {
      "payout-statement-reviewed": (result) => {
        expect(result.newState.operatingQueue).toBe("Ready for lending review");
        expect(result.newState.readinessScore).toBeGreaterThanOrEqual(80);
      },
      "income-evidence-partial": (result) => {
        expect(result.newState.operatingQueue).toBe("Documents pending");
        expect(result.newState.readinessScore).toBe(47);
      },
      "valuation-completed": (result) => {
        expect(result.newState.valuationStatus).toBe("Reviewed");
        expect(result.newState.operatingQueue).toBe("Ready for lending review");
      },
      "repeat-contact-escalated": (result) => {
        expect(result.newState.readinessScore).toBe(72);
        expect(result.newState.operatingQueue).toBe("Human intervention today");
      },
    };

    for (const scenario of integrationDemoScenarios) {
      const result = await localIntegratedRepository.processSourceEvent(
        buildScenarioEvent(scenario.scenarioId, "2026-07-28T10:00:00.000Z"),
      );
      const snapshot = await localIntegratedRepository.getIntegratedApplication(scenario.applicationId);

      expect(result.processingStatus).toBe("processed");
      expect(result.sourceEventId).toBeTruthy();
      expect(result.auditEventId).toBeTruthy();
      expect(snapshot?.sourceEvents).toHaveLength(1);
      expect(snapshot?.decisionTraces).toHaveLength(1);
      expect(snapshot?.auditEvents).toHaveLength(1);
      expectations[scenario.scenarioId]?.(result);
    }
  });

  it("returns already_processed for identical duplicate source events", async () => {
    const first = await localIntegratedRepository.processSourceEvent(alexEvent);
    const duplicate = await localIntegratedRepository.processSourceEvent(alexEvent);
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(first.sourceEventId).toBe(duplicate.sourceEventId);
    expect(duplicate.processingStatus).toBe("already_processed");
    expect(snapshot?.sourceEvents).toHaveLength(1);
    expect(snapshot?.decisionTraces).toHaveLength(1);
    expect(snapshot?.auditEvents).toHaveLength(1);
  });

  it("resets only the selected integrated demo scenario", async () => {
    await localIntegratedRepository.processSourceEvent(alexEvent);
    await localIntegratedRepository.processSourceEvent(
      buildScenarioEvent("valuation-completed", "2026-07-28T10:00:00.000Z"),
    );

    const reset = await localIntegratedRepository.resetIntegratedScenario(integratedDemoApplicationId);
    const other = await localIntegratedRepository.getIntegratedApplication("APP-INTEGRATION-DEMO-003");

    expect(reset.application.id).toBe(integratedDemoApplicationId);
    expect(reset.application.readinessScore).toBe(54);
    expect(reset.application.frictionScore).toBe(76);
    expect(reset.application.operatingQueue).toBe("Rescue now");
    expect(reset.application.operationalStatus).toBe("Customer action required");
    expect(reset.documents[0]?.status).toBe("Missing");
    expect(reset.sourceEvents).toHaveLength(0);
    expect(reset.policyEvaluations).toHaveLength(0);
    expect(reset.decisionTraces).toHaveLength(0);
    expect(reset.auditEvents).toHaveLength(0);
    expect(other?.sourceEvents).toHaveLength(1);
  });

  it("resets all integrated demo scenarios", async () => {
    for (const scenario of integrationDemoScenarios) {
      await localIntegratedRepository.processSourceEvent(buildScenarioEvent(scenario.scenarioId));
    }

    const resets = await localIntegratedRepository.resetAllIntegratedScenarios();
    const allSnapshots = await localIntegratedRepository.getIntegratedApplications();

    expect(resets).toHaveLength(4);
    expect(allSnapshots).toHaveLength(4);
    expect(allSnapshots.every((snapshot) => snapshot.sourceEvents.length === 0)).toBe(true);
    expect(allSnapshots.find((snapshot) => snapshot.application.id === integratedDemoApplicationId)?.application.readinessScore).toBe(54);
  });

  it("makes the same demonstration event replayable after reset", async () => {
    const first = await localIntegratedRepository.processSourceEvent(alexEvent);
    const duplicate = await localIntegratedRepository.processSourceEvent(alexEvent);

    expect(first.processingStatus).toBe("processed");
    expect(duplicate.processingStatus).toBe("already_processed");

    const reset = await localIntegratedRepository.resetIntegratedScenario(integratedDemoApplicationId);
    const replay = await localIntegratedRepository.processSourceEvent(alexEvent);
    const snapshot = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(reset.application.readinessScore).toBe(54);
    expect(reset.documents[0]?.status).toBe("Missing");
    expect(replay.processingStatus).toBe("processed");
    expect(replay.sourceEventId).not.toBe(first.sourceEventId);
    expect(replay.previousState.readinessScore).toBe(54);
    expect(replay.previousState.operatingQueue).toBe("Rescue now");
    expect(replay.newState.readinessScore).toBeGreaterThanOrEqual(80);
    expect(replay.newState.operatingQueue).toBe("Ready for lending review");
    expect(snapshot?.sourceEvents).toHaveLength(1);
    expect(snapshot?.decisionTraces).toHaveLength(1);
    expect(snapshot?.auditEvents).toHaveLength(1);
  });

  it("applies exactly one state transition for each processed event", async () => {
    const first = await localIntegratedRepository.processSourceEvent(alexEvent);
    const duplicate = await localIntegratedRepository.processSourceEvent(alexEvent);
    const afterDuplicate = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(first.processingStatus).toBe("processed");
    expect(duplicate.processingStatus).toBe("already_processed");
    expect(afterDuplicate?.sourceEvents).toHaveLength(1);
    expect(afterDuplicate?.policyEvaluations).toHaveLength(first.rulesTriggered.length);
    expect(afterDuplicate?.decisionTraces).toHaveLength(1);
    expect(afterDuplicate?.auditEvents).toHaveLength(1);

    await localIntegratedRepository.resetIntegratedScenario(integratedDemoApplicationId);
    const replay = await localIntegratedRepository.processSourceEvent(alexEvent);
    const afterReplay = await localIntegratedRepository.getIntegratedApplication(integratedDemoApplicationId);

    expect(replay.processingStatus).toBe("processed");
    expect(afterReplay?.sourceEvents).toHaveLength(1);
    expect(afterReplay?.policyEvaluations).toHaveLength(replay.rulesTriggered.length);
    expect(afterReplay?.decisionTraces).toHaveLength(1);
    expect(afterReplay?.auditEvents).toHaveLength(1);
  });

  it("explains all four outcome types through the deterministic guided Copilot", async () => {
    const expectedPhrases: Record<ExpectedOutcomeType, string> = {
      "blocker-resolved": "resolved a blocker",
      "partial-progress": "produced partial progress",
      "third-party-completed": "completed a third-party dependency",
      "friction-escalated": "escalated customer friction",
    };

    for (const scenario of integrationDemoScenarios) {
      await localIntegratedRepository.resetIntegratedScenario(scenario.applicationId);
      await localIntegratedRepository.processSourceEvent(buildScenarioEvent(scenario.scenarioId));
      const snapshot = await localIntegratedRepository.getIntegratedApplication(scenario.applicationId);

      expect(snapshot).toBeTruthy();

      const application = deriveApplication(mapIntegratedSnapshotToApplication(snapshot!));
      const response = chatWithApplicationFile(application, [application], "What changed in this application and why?");

      expect(response.answer).toContain(expectedPhrases[scenario.expectedOutcomeType]);
      expect(response.evidence.some((item) => item.includes("Source event:"))).toBe(true);
      expect(response.evidence.some((item) => item.includes("Outcome type:"))).toBe(true);
      expect(response.disclaimer).toContain("does not approve");
    }
  });

  it("runs scenario send API without exposing the protected demo token to the browser", async () => {
    delete process.env.DEMO_EVENT_TOKEN;
    const { POST } = await import("@/app/api/demo/scenarios/[scenarioId]/send/route");
    const response = await POST(new Request("http://localhost/api/demo/scenarios/payout-statement-reviewed/send"), {
      params: Promise.resolve({ scenarioId: "payout-statement-reviewed" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.processingStatus).toBe("processed");
    expect(payload.application.policyEvaluations.length).toBeGreaterThanOrEqual(14);
    expect(
      payload.application.policyEvaluations.find((rule: { ruleId: string }) => rule.ruleId === "REG-APRA-001")
        ?.result,
    ).toBe("not-evaluated");
  });

  it("reports local fallback without Supabase", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    const status = await localIntegratedRepository.getIntegrationStatus();

    expect(status.dataMode).toBe("local");
    expect(status.databaseHealth).toBe("not_configured");
    expect(status.supabaseConfigured).toBe(false);
    expect(status.counts.applications).toBe(4);
  });

  it("does not reference server secret env names in client-facing source", () => {
    const checkedFiles = collectClientFiles(["app", "components", "lib"]).filter(
      (file) => !file.includes(`${join("app", "api")}`) && !file.includes(`${join("lib", "server")}`),
    );
    const clientSource = checkedFiles.map((file) => readFileSync(file, "utf8")).join("\n");

    expect(clientSource).not.toContain("SUPABASE_SECRET_KEY");
    expect(clientSource).not.toContain("DEMO_EVENT_TOKEN");
  });
});

function collectClientFiles(paths: string[]) {
  const files: string[] = [];

  for (const path of paths) {
    const absolutePath = join(process.cwd(), path);

    if (statSync(absolutePath).isDirectory()) {
      for (const child of readdirSync(absolutePath)) {
        files.push(...collectClientFiles([join(path, child)]));
      }
    } else if (absolutePath.endsWith(".ts") || absolutePath.endsWith(".tsx")) {
      files.push(absolutePath);
    }
  }

  return files;
}
