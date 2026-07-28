import type {
  ActionPriority,
  ApplicationWorkspace,
  BaseApplication,
  DecisionTrace,
  FrictionAssessment,
  NextBestAction,
  PolicyRuleEvaluation,
  ReadinessAssessment,
  RuleTrace,
} from "@/lib/types";

function priorityFor(application: BaseApplication, friction: FrictionAssessment): ActionPriority {
  if (friction.label === "At risk of abandonment" || application.slaStatus === "Breached") {
    return "Critical";
  }

  if (friction.label === "High friction" || application.missingDocuments.length >= 2) {
    return "High";
  }

  if (friction.label === "Moderate friction") {
    return "Medium";
  }

  return "Low";
}

function queueFor(application: BaseApplication, friction: FrictionAssessment) {
  if (friction.label === "At risk of abandonment" || application.slaStatus === "Breached") {
    return "Rescue now";
  }

  if (application.operationalStatus === "Customer action required") {
    return "Customer action required";
  }

  if (application.missingDocuments.length > 0) {
    return "Document gaps";
  }

  if (application.operationalStatus === "Ready for review") {
    return "Ready for lending review";
  }

  return "All active applications";
}

function policyToRuleTrace(evaluation: PolicyRuleEvaluation, application: BaseApplication): RuleTrace {
  return {
    ruleId: evaluation.ruleId,
    ruleName: evaluation.name,
    condition: evaluation.requiredInputs.join(", "),
    result:
      evaluation.result === "meets"
        ? "met"
        : evaluation.result === "does-not-meet"
          ? "not-met"
          : evaluation.result,
    contributionType: "policy",
    contribution:
      evaluation.result === "meets"
        ? "No operational blocker added"
        : evaluation.result === "not-evaluated"
          ? "Input unavailable; surfaced for human awareness"
          : "Review required before relying on this file for handoff",
    rationale: evaluation.rationale,
    sourceSignalIds: application.sourceSignals.map((signal) => signal.id).slice(0, 2),
  };
}

export function buildDecisionTrace({
  application,
  readiness,
  friction,
  nextBestActions,
  policyEvaluations,
}: {
  application: BaseApplication;
  readiness: ReadinessAssessment;
  friction: FrictionAssessment;
  nextBestActions: NextBestAction[];
  policyEvaluations: PolicyRuleEvaluation[];
}): DecisionTrace {
  const primaryAction = nextBestActions[0];
  const priority = primaryAction?.priority ?? priorityFor(application, friction);
  const operatingQueue = queueFor(application, friction);
  const triggeredPolicyRules = policyEvaluations
    .filter((evaluation) => evaluation.result !== "meets")
    .slice(0, 5)
    .map((evaluation) => policyToRuleTrace(evaluation, application));

  const rulesTriggered: RuleTrace[] = [
    {
      ruleId: "READY-001",
      ruleName: "Evidence completeness readiness score",
      condition: "Missing blocker documents, received-not-reviewed evidence, unresolved support follow-ups",
      result: readiness.percentage >= 66 ? "met" : "review",
      contributionType: "readiness",
      contribution: `${readiness.percentage}% readiness, ${readiness.label}`,
      rationale: readiness.evidence.join("; "),
      sourceSignalIds: [
        `${application.id}-signal-docs`,
        `${application.id}-signal-stage`,
      ],
    },
    {
      ruleId: "FRICT-001",
      ruleName: "Customer friction and abandonment risk score",
      condition: "Friction reasons, stage dwell time, idle days, repeated support contact",
      result: friction.score >= 55 ? "review" : "met",
      contributionType: "friction",
      contribution: `${friction.score} friction score, ${friction.label}`,
      rationale: [friction.primaryReason, ...friction.secondaryReasons].join("; "),
      sourceSignalIds: [
        `${application.id}-signal-support`,
        `${application.id}-signal-docs`,
      ],
    },
    {
      ruleId: "PRIORITY-001",
      ruleName: "Queue prioritisation",
      condition: "Operational status, SLA status, friction label, and open blockers",
      result: priority === "Critical" || priority === "High" ? "review" : "met",
      contributionType: "priority",
      contribution: `${priority} priority in ${operatingQueue}`,
      rationale: `Operational status is ${application.operationalStatus}; SLA is ${application.slaStatus}; blocker is ${application.currentBlocker}.`,
      sourceSignalIds: [
        `${application.id}-signal-stage`,
        `${application.id}-signal-support`,
      ],
    },
    ...triggeredPolicyRules,
  ];

  return {
    sourceSignals: application.sourceSignals,
    rulesTriggered,
    calculatedResult: {
      readiness: `${readiness.percentage}% - ${readiness.label}`,
      friction: `${friction.score} - ${friction.label}`,
      priority,
      operatingQueue,
    },
    recommendedAction: {
      action: primaryAction?.title ?? friction.suggestedIntervention,
      suggestedOwner: primaryAction?.suggestedOwner ?? application.ownerTeam,
      dueDate: primaryAction?.dueDate,
      metricImpacted: primaryAction?.metricImpacted ?? friction.affectedMetric,
    },
    humanAccountability: {
      recommendationStatus: "Draft recommendation",
      humanReviewRequired: true,
      creditDecisionMade: false,
      note:
        "This workspace prioritises customer-operations follow-up only. A human reviewer remains accountable and no approve/decline decision has been made.",
    },
    auditEventId: application.auditEvents[0]?.id ?? `${application.id}-audit-priority`,
  };
}

export function getDecisionTraceSummary(application: ApplicationWorkspace) {
  return [
    `Priority queue: ${application.decisionTrace.calculatedResult.operatingQueue}`,
    `Readiness: ${application.decisionTrace.calculatedResult.readiness}`,
    `Friction: ${application.decisionTrace.calculatedResult.friction}`,
    `Recommended action: ${application.decisionTrace.recommendedAction.action}`,
    application.decisionTrace.humanAccountability.note,
  ].join("\n");
}
