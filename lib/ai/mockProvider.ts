import type { AiProvider } from "@/lib/ai/types";
import {
  getInsightSnapshot,
  getInterventionQueues,
  getOverviewMetrics,
  getStageStats,
} from "@/lib/analytics";
import { scoreFriction, scoreReadiness } from "@/lib/scoring";
import type {
  ApplicationWorkspace,
  BaseApplication,
  FileChatResponse,
  FollowUpDraft,
  FrictionLevel,
  NextBestAction,
  PortfolioChatResponse,
  SupportIntelligenceItem,
} from "@/lib/types";
import { addDays, formatDate } from "@/lib/utils";

function concernTheme(concern: string) {
  const lowered = concern.toLowerCase();

  if (lowered.includes("valuation")) {
    return "Valuation uncertainty";
  }

  if (lowered.includes("bonus") || lowered.includes("payslip")) {
    return "Document confusion";
  }

  if (lowered.includes("silent") || lowered.includes("quiet")) {
    return "Application abandonment";
  }

  if (lowered.includes("settlement")) {
    return "Settlement anxiety";
  }

  return "Unclear next step";
}

function actionReason(application: BaseApplication) {
  if (application.missingDocuments.includes("Payout statement")) {
    return "Payout statement remains a blocker for refinance progress.";
  }

  if (application.missingDocuments.includes("Valuation outcome")) {
    return "Valuation timing is driving customer uncertainty.";
  }

  if (application.stage === "Dormant / abandoned") {
    return "Customer inactivity is pushing the file toward abandonment.";
  }

  return application.primaryBlocker;
}

function primaryActionTitle(application: BaseApplication) {
  if (application.stage === "Dormant / abandoned") {
    return "Launch dormant application rescue follow-up";
  }

  if (application.missingDocuments.includes("Payout statement")) {
    return "Request payout statement with refinance-specific guidance";
  }

  if (
    application.missingDocuments.includes("Latest payslips") ||
    application.missingDocuments.includes("Bonus income evidence")
  ) {
    return "Explain income evidence requirement";
  }

  if (application.missingDocuments.includes("Rental income statement")) {
    return "Request rental income evidence";
  }

  if (application.missingDocuments.includes("Valuation outcome")) {
    return "Explain valuation timeline";
  }

  if (application.stage === "Settlement preparation") {
    return "Send settlement preparation checklist";
  }

  return "Clarify the next customer step";
}

function frictionToPriority(level: FrictionLevel): NextBestAction["priority"] {
  if (level === "High") {
    return "Critical";
  }

  if (level === "Moderate") {
    return "High";
  }

  return "Medium";
}

export function analyseSupportNotes(
  application: BaseApplication,
): SupportIntelligenceItem[] {
  return application.supportNotes.map((note) => ({
    id: `${note.id}-intelligence`,
    extractedConcern: note.customerConcern,
    confusionPoint:
      note.unresolvedQuestion ??
      "Customer needs a clearer explanation of the next operational step.",
    promisedAction: note.promisedAction,
    unresolvedQuestion:
      note.unresolvedQuestion ?? "What should happen next and when will it happen?",
    supportTheme: note.cxTheme || concernTheme(note.customerConcern),
    frictionLevel: note.frictionLevel,
    nextAction: primaryActionTitle(application),
    metricImpacted:
      note.frictionLevel === "High" ? "Repeat contact rate" : "Days in stage",
    sourceNote: note.summary,
  }));
}

export function generateNextBestActions(
  application: BaseApplication,
): NextBestAction[] {
  const primaryTitle = primaryActionTitle(application);
  const dueDate = addDays(application.lastCustomerActivityDate, 2);

  const actions: NextBestAction[] = [
    {
      id: `${application.id}-primary`,
      title: primaryTitle,
      reason: actionReason(application),
      priority: frictionToPriority(
        application.supportNotes.some((note) => note.frictionLevel === "High")
          ? "High"
          : application.supportNotes.some((note) => note.frictionLevel === "Moderate")
            ? "Moderate"
            : "Low",
      ),
      suggestedOwner: application.ownerTeam,
      customerImpact: "Reduces uncertainty and helps the customer keep progressing.",
      metricImpacted:
        application.stage === "Dormant / abandoned"
          ? "Dormant application rate"
          : "Days in stage",
      draftCustomerMessage: generateCustomerFollowUpDraft(application).body,
      dueDate,
      status: "Suggested",
    },
  ];

  if (application.contactCount >= 3 || application.stage === "Dormant / abandoned") {
    actions.push({
      id: `${application.id}-callback`,
      title: "Offer callback from lending specialist",
      reason: "Repeated contact or inactivity suggests the customer needs human reassurance.",
      priority: "High",
      suggestedOwner: "Customer operations",
      customerImpact: "Adds a human touch before the file stalls further.",
      metricImpacted: "Customer effort score proxy",
      draftCustomerMessage:
        "If it helps, we can arrange a callback to walk through the remaining steps with you.",
      dueDate,
      status: "Suggested",
    });
  }

  if (
    application.stage === "Assessment ready" ||
    application.stage === "Lending specialist review"
  ) {
    actions.push({
      id: `${application.id}-review-ready`,
      title: "Confirm file is ready for lending review",
      reason: "The remaining dependencies are small enough for a human review handoff.",
      priority: "Medium",
      suggestedOwner: application.ownerTeam,
      customerImpact: "Keeps the file moving without unnecessary delay.",
      metricImpacted: "Submission-to-assessment-ready rate",
      dueDate,
      status: "Suggested",
    });
  }

  return actions;
}

export function generateCustomerFollowUpDraft(
  application: BaseApplication,
): FollowUpDraft {
  if (application.stage === "Dormant / abandoned") {
    return {
      type: "Application continuation reminder",
      subjectLine: "We can help you keep your home-loan application moving",
      body: `Hi ${application.customerProfile.customerName}, we wanted to check in because your application has paused while we wait on ${application.missingDocuments.join(", ").toLowerCase()}. If you would like help finishing the remaining steps, we can also arrange a callback to walk through what is needed and where to upload it.`,
    };
  }

  if (application.missingDocuments.includes("Valuation outcome")) {
    return {
      type: "Valuation process explanation",
      subjectLine: "Your application is currently waiting on valuation",
      body: `Hi ${application.customerProfile.customerName}, thanks for keeping your application moving. Your file is currently waiting on valuation, which helps confirm the property details before the next review step. We will update you as soon as the valuation returns and outline what happens next toward settlement preparation.`,
    };
  }

  if (application.missingDocuments.includes("Rental income statement")) {
    return {
      type: "Rental income evidence request",
      subjectLine: "Remaining evidence needed for your refinance file",
      body: `Hi ${application.customerProfile.customerName}, to keep progressing your refinance application we still need your latest rental income statement together with the remaining lender evidence listed in your checklist. Once these are uploaded, the team can continue preparing the file for the next review step.`,
    };
  }

  if (
    application.missingDocuments.includes("Latest payslips") ||
    application.missingDocuments.includes("Bonus income evidence")
  ) {
    return {
      type: "Income evidence explanation",
      subjectLine: "Next documents for your application",
      body: `Hi ${application.customerProfile.customerName}, thanks for progressing your application. To move the file forward, we still need your latest payslips${application.missingDocuments.includes("Bonus income evidence") ? " and any bonus income evidence that supports the income shown on those payslips" : ""}. Once these are uploaded, the team can continue reviewing your application.`,
    };
  }

  if (application.missingDocuments.includes("Payout statement")) {
    return {
      type: "Payout statement request",
      subjectLine: "Payout statement needed for your refinance",
      body: `Hi ${application.customerProfile.customerName}, to keep your refinance moving we still need a current payout statement from your existing lender. Once that is uploaded, the team can continue preparing the file for lending review.`,
    };
  }

  if (application.stage === "Settlement preparation") {
    return {
      type: "Settlement preparation checklist",
      subjectLine: "Final settlement preparation steps",
      body: `Hi ${application.customerProfile.customerName}, your application is now in settlement preparation. The main remaining step is to complete the final checklist items, including any outstanding evidence noted in your file. Once these are in place, the team can keep settlement preparation moving smoothly.`,
    };
  }

  return {
    type: "Next-step clarification",
    subjectLine: "Next step in your application",
    body: `Hi ${application.customerProfile.customerName}, your application is currently in ${application.stage.toLowerCase()}. The next step is to resolve ${application.primaryBlocker.toLowerCase()}. Once that is complete, the team can continue progressing your file.`,
  };
}

export function generateApplicationSummary(application: BaseApplication) {
  const readiness = scoreReadiness(application);
  const friction = scoreFriction(application);

  return `${application.customerProfile.customerName} is in ${application.stage.toLowerCase()} with a ${readiness.percentage}% readiness score and ${friction.label.toLowerCase()}. Top blocker: ${application.primaryBlocker}.`;
}

export function summariseCXThemes(applications: BaseApplication[]) {
  const counts = new Map<string, number>();
  applications.flatMap((application) => application.cxThemes).forEach((theme) => {
    counts.set(theme, (counts.get(theme) ?? 0) + 1);
  });

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([theme, count]) => `${theme} (${count})`)
    .join(", ");
}

function baseHumanReviewNote() {
  return "Draft guidance only. Human review required.";
}

function inferIntegrationOutcomeType(ruleIds: string[]) {
  if (ruleIds.includes("RULE-CRM-ESCALATION-001")) {
    return "escalated customer friction";
  }

  if (ruleIds.includes("RULE-VAL-001")) {
    return "completed a third-party dependency";
  }

  if (ruleIds.includes("RULE-DOC-PARTIAL-001")) {
    return "produced partial progress";
  }

  if (ruleIds.includes("RULE-DOC-002") || ruleIds.includes("RULE-READY-001")) {
    return "resolved a blocker";
  }

  return "updated the operational state";
}

function changedStateSummary(
  previousState: Record<string, unknown>,
  newState: Record<string, unknown>,
) {
  const changes = [
    ["readiness", previousState.readinessScore, newState.readinessScore, "%"],
    ["friction", previousState.frictionScore, newState.frictionScore, ""],
    ["status", previousState.operationalStatus, newState.operationalStatus, ""],
    ["queue", previousState.operatingQueue, newState.operatingQueue, ""],
    ["blocker", previousState.primaryBlocker ?? "none", newState.primaryBlocker ?? "none", ""],
    ["valuation", previousState.valuationStatus ?? "not captured", newState.valuationStatus ?? "not captured", ""],
    ["interaction count", previousState.interactionCount ?? "not captured", newState.interactionCount ?? "not captured", ""],
  ]
    .filter(([, previous, next]) => previous !== next)
    .map(([label, previous, next, suffix]) => `${label}: ${String(previous)}${suffix} to ${String(next)}${suffix}`);

  const previousDocuments = previousState.documentStatuses as Record<string, string> | undefined;
  const nextDocuments = newState.documentStatuses as Record<string, string> | undefined;

  if (previousDocuments && nextDocuments) {
    for (const [documentName, previousStatus] of Object.entries(previousDocuments)) {
      const nextStatus = nextDocuments[documentName];

      if (nextStatus && nextStatus !== previousStatus) {
        changes.push(`${documentName}: ${previousStatus} to ${nextStatus}`);
      }
    }
  }

  return changes;
}

function portfolioResponse(
  response: PortfolioChatResponse,
): PortfolioChatResponse {
  return {
    ...response,
    affectedApplications: response.affectedApplications ?? [],
    recommendedActions: response.recommendedActions ?? [],
    humanReviewNote: response.humanReviewNote ?? baseHumanReviewNote(),
    metricImpacted: response.metricImpacted ?? "Operational prioritisation",
  };
}

function fileResponse(response: FileChatResponse): FileChatResponse {
  return {
    ...response,
    affectedApplications: response.affectedApplications ?? [],
    recommendedActions: response.recommendedActions ?? [],
    missingDocuments: response.missingDocuments ?? [],
    supportSignals: response.supportSignals ?? [],
    humanReviewNote: response.humanReviewNote ?? baseHumanReviewNote(),
    metricImpacted: response.metricImpacted ?? "Days in stage",
    nextBestAction: response.nextBestAction,
    draftFollowUp: response.draftFollowUp,
  };
}

export function chatWithApplicationFile(
  application: ApplicationWorkspace,
  portfolio: ApplicationWorkspace[],
  prompt: string,
): FileChatResponse {
  const lowered = prompt.toLowerCase();
  const latestTrace = application.integratedMetadata?.decisionTraces[0];
  const latestSourceEvent = application.integratedMetadata?.sourceEvents[0];
  const latestAuditEvent = application.integratedMetadata?.auditEvents[0];

  if (
    latestTrace &&
    (lowered.includes("what changed") || lowered.includes("why did it change"))
  ) {
    const metRules = latestTrace.rulesTriggered
      .filter((rule) => rule.result === "met")
      .map((rule) => `${rule.ruleId}: ${rule.contribution}`);
    const metRuleIds = latestTrace.rulesTriggered
      .filter((rule) => rule.result === "met")
      .map((rule) => rule.ruleId);
    const changes = changedStateSummary(latestTrace.previousState, latestTrace.newState);
    const outcomeType = inferIntegrationOutcomeType(metRuleIds);

    return fileResponse({
      answer: `${application.customerProfile.customerName} changed because ${latestSourceEvent?.eventType ?? "a source event"} was processed from ${latestSourceEvent?.sourceSystem ?? "the integrated source"}. The event ${outcomeType}. ${changes.length ? `Persisted changes: ${changes.join("; ")}.` : "No material state movement was recorded."}`,
      evidence: [
        latestSourceEvent
          ? `Source event: ${latestSourceEvent.eventType} / ${latestSourceEvent.sourceRecordId}`
          : "Source event persisted.",
        `Outcome type: ${outcomeType}`,
        latestAuditEvent
          ? `Audit: ${latestAuditEvent.description}`
          : "Decision trace persisted.",
        ...metRules.slice(0, 4),
      ],
      missingDocuments: application.missingDocuments,
      supportSignals: application.supportIntelligence
        .slice(0, 3)
        .map((item) => `${item.supportTheme}: ${item.unresolvedQuestion}`),
      nextBestAction: latestTrace.recommendedAction ?? application.nextBestActions[0]?.title,
      recommendedActions: [latestTrace.recommendedAction ?? "Human review required"].filter(Boolean),
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: "Lending-review readiness",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This explains persisted operational state only. It does not approve, decline, or vary credit terms.",
    });
  }

  if (lowered.includes("why") && lowered.includes("stuck")) {
    return fileResponse({
      answer: `${application.customerProfile.customerName} is stuck because ${application.primaryBlocker.toLowerCase()}. The file has spent ${application.daysInCurrentStage} days in ${application.stage.toLowerCase()} and still has ${application.missingDocuments.length} blocker item(s).`,
      evidence: [
        `Current stage: ${application.stage}`,
        `Primary blocker: ${application.primaryBlocker}`,
        `Missing documents: ${application.missingDocuments.join(", ") || "None"}`,
      ],
      supportSignals: application.supportIntelligence
        .slice(0, 3)
        .map((item) => `${item.supportTheme}: ${item.unresolvedQuestion}`),
      missingDocuments: application.missingDocuments,
      nextBestAction: application.nextBestActions[0]?.title,
      recommendedActions: application.nextBestActions.slice(0, 3).map((item) => item.title),
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: application.nextBestActions[0]?.metricImpacted ?? "Days in stage",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Based on the current application dataset, the likely blocker is operational rather than credit-decision related.",
    });
  }

  if (lowered.includes("what should we ask the customer")) {
    return fileResponse({
      answer:
        application.missingDocuments.length > 0
          ? `Based on the current application dataset, ask the customer for ${application.missingDocuments.join(", ")} and explain how those items unblock ${application.stage.toLowerCase()}.`
          : `Based on the current application dataset, the customer question should focus on clarifying ${application.customerConcern.toLowerCase()}.`,
      evidence: [
        `Customer concern: ${application.customerConcern}`,
        `Missing documents: ${application.missingDocuments.join(", ") || "None"}`,
        `Current stage: ${application.stage}`,
      ],
      missingDocuments: application.missingDocuments,
      supportSignals: application.supportIntelligence
        .slice(0, 3)
        .map((item) => `${item.supportTheme}: ${item.confusionPoint}`),
      nextBestAction: application.nextBestActions[0]?.title,
      recommendedActions: [
        "Explain why the remaining evidence is needed.",
        "Confirm where the customer should upload the documents.",
        "Offer human callback if the file has repeated contact or inactivity.",
      ],
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: "Customer effort score proxy",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Draft guidance only. Human review required before any customer communication is used.",
    });
  }

  if (lowered.includes("what should we do next")) {
    return fileResponse({
      answer: `${application.nextBestActions[0]?.title ?? "Review the file manually"} is the strongest next step because it directly addresses the current blocker and should reduce customer friction fastest.`,
      evidence: [
        application.nextBestActions[0]?.reason ?? "No deterministic action available",
        `Friction label: ${application.friction.label}`,
        `Readiness label: ${application.readiness.label}`,
      ],
      supportSignals: application.supportIntelligence
        .slice(0, 2)
        .map((item) => `${item.supportTheme}: ${item.unresolvedQuestion}`),
      nextBestAction: application.nextBestActions[0]?.title,
      recommendedActions: application.nextBestActions.slice(0, 3).map((item) => item.title),
      missingDocuments: application.missingDocuments,
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: application.nextBestActions[0]?.metricImpacted ?? "Days in stage",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Recommended next step is based on the current application dataset and does not make a credit decision.",
    });
  }

  if (lowered.includes("documents are missing")) {
    return fileResponse({
      answer:
        application.missingDocuments.length > 0
          ? `The remaining blocker documents are ${application.missingDocuments.join(", ")}.`
          : "There are no blocker documents currently missing, although human review should still confirm readiness.",
      evidence: application.documents
        .filter((document) => document.blocker)
        .map((document) => `${document.name}: ${document.status}`),
      missingDocuments: application.missingDocuments,
      supportSignals: application.supportIntelligence
        .slice(0, 2)
        .map((item) => `${item.supportTheme}: ${item.promisedAction}`),
      nextBestAction: application.nextBestActions[0]?.title,
      recommendedActions: [
        "Clarify the exact evidence still required.",
        "Check whether any previously uploaded file needs rework.",
      ],
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: "Document gap rate",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer: "Document guidance is based on the current synthetic checklist and must be reviewed.",
    });
  }

  if (lowered.includes("lending-review ready")) {
    return fileResponse({
      answer:
        application.readiness.label === "Lending review ready" ||
        application.readiness.label === "Settlement prep ready"
          ? "This file is close to lending-review readiness, subject to human review of the remaining dependencies."
          : `This file is not yet lending-review ready. The likely blocker is ${application.primaryBlocker.toLowerCase()}, and the remaining readiness steps are ${application.readiness.mustHappenNext.slice(0, 3).join("; ")}.`,
      evidence: [
        `Readiness label: ${application.readiness.label}`,
        ...application.readiness.mustHappenNext.slice(0, 3),
      ],
      missingDocuments: application.missingDocuments,
      supportSignals: application.supportIntelligence
        .slice(0, 2)
        .map((item) => `${item.supportTheme}: ${item.sourceNote}`),
      nextBestAction: application.nextBestActions[0]?.title,
      recommendedActions: application.readiness.mustHappenNext.slice(0, 3),
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: "Submission-to-assessment-ready rate",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This does not make a credit decision and should not replace human review.",
    });
  }

  if (lowered.includes("draft a follow-up")) {
    return fileResponse({
      answer: application.followUpDraft.body,
      evidence: [
        `Draft type: ${application.followUpDraft.type}`,
        `Customer concern: ${application.customerConcern}`,
      ],
      missingDocuments: application.missingDocuments,
      supportSignals: application.supportIntelligence
        .slice(0, 2)
        .map((item) => `${item.supportTheme}: ${item.promisedAction}`),
      nextBestAction: application.nextBestActions[0]?.title,
      draftFollowUp: application.followUpDraft.body,
      recommendedActions: ["Review the draft tone and lender policy wording before use."],
      affectedApplications: [application.customerProfile.customerName],
      metricImpacted: "Follow-up completion rate",
      humanReviewNote: "Draft guidance only. Human review required before any communication is used.",
      disclaimer:
        "Customer communications are drafts and must be reviewed before sending.",
    });
  }

  return fileResponse({
    answer:
      "I can answer only from the application evidence and portfolio metrics available in this workspace. If the data is incomplete, the answer will stay limited.",
    evidence: [
      generateApplicationSummary(application),
      `Latest customer activity: ${formatDate(application.lastCustomerActivityDate)}`,
    ],
    missingDocuments: application.missingDocuments,
    supportSignals: application.supportIntelligence
      .slice(0, 2)
      .map((item) => `${item.supportTheme}: ${item.sourceNote}`),
    nextBestAction: application.nextBestActions[0]?.title,
    recommendedActions: application.nextBestActions.slice(0, 2).map((item) => item.title),
    affectedApplications: [application.customerProfile.customerName],
    metricImpacted: "Operational readiness",
    humanReviewNote: baseHumanReviewNote(),
    disclaimer:
      "This workspace does not make credit decisions and does not invent missing evidence.",
  });
}

export function chatWithPortfolio(
  portfolio: ApplicationWorkspace[],
  prompt: string,
): PortfolioChatResponse {
  const lowered = prompt.toLowerCase();
  const insightSnapshot = getInsightSnapshot(portfolio);
  const overviewMetrics = getOverviewMetrics(portfolio);
  const stageStats = getStageStats(portfolio)
    .filter((item) => item.applications > 0)
    .sort((left, right) => right.averageDays - left.averageDays);
  const rescueQueue = getInterventionQueues(portfolio)[0] ?? [];
  const reviewReadyCandidates = [...portfolio]
    .filter(
      (application) =>
        application.readiness.label === "Lending review ready" ||
        application.readiness.label === "Settlement prep ready" ||
        application.stage === "Assessment ready",
    )
    .sort((left, right) => right.readiness.percentage - left.readiness.percentage)
    .slice(0, 5);

  if (lowered.includes("intervention today") || lowered.includes("human intervention")) {
    const candidates = rescueQueue
      .slice(0, 5)
      .map((item) => `${item.customerName} (${item.stage}, ${item.recommendedIntervention})`);

    return portfolioResponse({
      answer: candidates.length
        ? `The clearest intervention priorities today are ${candidates.join("; ")}.`
        : "No applications are currently flagged for immediate intervention from the live portfolio rules.",
      evidence: rescueQueue
        .slice(0, 5)
        .map((item) => `${item.customerName}: ${item.metricImpacted}`),
      affectedApplications: rescueQueue.slice(0, 5).map((item) => item.customerName),
      recommendedActions: rescueQueue
        .slice(0, 3)
        .map((item) => item.recommendedIntervention),
      metricImpacted: "Rescue queue completion rate",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This prioritisation is rules-assisted and should be reviewed by the customer or lending operations lead.",
    });
  }

  if (lowered.includes("driving friction")) {
    return portfolioResponse({
      answer: `The main friction themes this week are ${insightSnapshot.topFrictionReasons
        .slice(0, 3)
        .map((item) => item.label.toLowerCase())
        .join(", ")}.`,
      evidence: insightSnapshot.topFrictionReasons
        .slice(0, 4)
        .map((item) => `${item.label}: ${item.count} applications`),
      affectedApplications: insightSnapshot.topFrictionReasons
        .flatMap((item) => item.affectedApplications)
        .slice(0, 6),
      recommendedActions: insightSnapshot.topFrictionReasons
        .slice(0, 3)
        .map((item) => item.recommendedIntervention),
      metricImpacted: "Customer effort score proxy",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Friction patterns are derived from the current synthetic and imported application dataset.",
    });
  }

  if (lowered.includes("risk of abandonment")) {
    const atRisk = portfolio
      .filter((application) => application.friction.label === "At risk of abandonment")
      .slice(0, 6);

    return portfolioResponse({
      answer: atRisk.length
        ? `Based on the current application dataset, the files at greatest abandonment risk are ${atRisk.map((application) => `${application.customerProfile.customerName} (${application.stage})`).join("; ")}.`
        : "No applications are currently classified as at risk of abandonment.",
      evidence: atRisk.map(
        (application) =>
          `${application.customerProfile.customerName}: ${application.primaryBlocker}`,
      ),
      affectedApplications: atRisk.map((application) => application.customerProfile.customerName),
      recommendedActions: atRisk
        .slice(0, 3)
        .map((application) => application.nextBestActions[0]?.title ?? "Manual review"),
      metricImpacted: "High abandonment risk",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Abandonment risk is a rules-assisted signal and should be reviewed by operations before action.",
    });
  }

  if (lowered.includes("stage has the most delay") || lowered.includes("most delay")) {
    const slowestStage = stageStats[0];

    return portfolioResponse({
      answer: `${slowestStage.stage} is currently the slowest stage at ${slowestStage.averageDays.toFixed(1)} average days, with ${slowestStage.breached} SLA-breached applications.`,
      evidence: [
        `Average days: ${slowestStage.averageDays.toFixed(1)}`,
        `Applications: ${slowestStage.applications}`,
        `SLA breaches: ${slowestStage.breached}`,
      ],
      affectedApplications: portfolio
        .filter((application) => application.stage === slowestStage.stage)
        .slice(0, 5)
        .map((application) => application.customerProfile.customerName),
      recommendedActions: [
        "Review queue backlog in the slowest stage.",
        "Clarify the recurring blocker explanation for customer teams.",
      ],
      metricImpacted: "Average days in stage",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Stage delay is a deterministic summary of the current portfolio and should be reviewed alongside queue context.",
    });
  }

  if (lowered.includes("document gaps")) {
    const blockerDocs = insightSnapshot.topMissingDocuments.slice(0, 4);

    return portfolioResponse({
      answer: blockerDocs.length
        ? `The document gaps most often blocking lending review are ${blockerDocs.map((item) => item.label.toLowerCase()).join(", ")}.`
        : "No document-gap blockers are currently standing out in the portfolio snapshot.",
      evidence: blockerDocs.map((item) => `${item.label}: ${item.count} applications`),
      affectedApplications: portfolio
        .filter((application) => application.missingDocuments.length > 0)
        .slice(0, 6)
        .map((application) => application.customerProfile.customerName),
      recommendedActions: [
        "Clarify evidence guidance in the checklist and follow-up drafts.",
        "Prioritise the files with blocker documents and near-ready readiness scores.",
      ],
      metricImpacted: "Document gaps open",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Document-gap analysis is derived from the current application checklist data.",
    });
  }

  if (lowered.includes("follow-ups should the team prioritise")) {
    const followUps = rescueQueue.slice(0, 5);

    return portfolioResponse({
      answer: followUps.length
        ? `The team should prioritise follow-ups for ${followUps.map((item) => item.customerName).join(", ")} first because those files show the clearest rescue or SLA pressure.`
        : "There are no follow-ups currently standing out as urgent in the live portfolio rules.",
      evidence: followUps.map(
        (item) => `${item.customerName}: ${item.recommendedIntervention}`,
      ),
      affectedApplications: followUps.map((item) => item.customerName),
      recommendedActions: followUps.map((item) => item.recommendedIntervention),
      metricImpacted: "Follow-up completion rate",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Follow-up prioritisation is rules-assisted and should be reviewed against live team capacity.",
    });
  }

  if (lowered.includes("product teams fix first") || lowered.includes("cx issue should product teams fix first")) {
    const primaryIssue = insightSnapshot.topFrictionReasons[0];

    return portfolioResponse({
      answer: `The first CX issue for product teams to address is ${primaryIssue.label.toLowerCase()} because it affects ${primaryIssue.count} applications and has a direct impact on ${primaryIssue.metricImpacted.toLowerCase()}.`,
      evidence: [
        `Affected applications: ${primaryIssue.count}`,
        `Metric impacted: ${primaryIssue.metricImpacted}`,
        `Recommended change: ${primaryIssue.recommendedChange}`,
      ],
      affectedApplications: primaryIssue.affectedApplications.slice(0, 6),
      recommendedActions: [
        primaryIssue.recommendedChange,
        primaryIssue.recommendedIntervention,
      ],
      metricImpacted: primaryIssue.metricImpacted,
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This is a portfolio product recommendation derived from current friction signals, not a policy judgement.",
    });
  }

  if (lowered.includes("closest to becoming lending-review ready")) {
    return portfolioResponse({
      answer: reviewReadyCandidates.length
        ? `The files closest to lending-review readiness are ${reviewReadyCandidates
            .map(
              (application) =>
                `${application.customerProfile.customerName} (${application.readiness.percentage}% readiness)`,
            )
            .join("; ")}.`
        : "There are no applications currently close to lending-review readiness from the live dataset.",
      evidence: reviewReadyCandidates.map(
        (application) =>
          `${application.customerProfile.customerName}: ${application.readiness.label}`,
      ),
      affectedApplications: reviewReadyCandidates.map(
        (application) => application.customerProfile.customerName,
      ),
      recommendedActions: reviewReadyCandidates
        .slice(0, 3)
        .map((application) => application.nextBestActions[0]?.title ?? "Manual review"),
      metricImpacted: "Ready for lending review",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "Readiness remains rules-assisted and must still be confirmed by human review.",
    });
  }

  if (lowered.includes("move more files to lending-review readiness")) {
    const topGaps = insightSnapshot.topMissingDocuments.slice(0, 3);

    return portfolioResponse({
      answer: `The fastest way to move more files toward lending-review readiness is to reduce the top blocker gaps around ${topGaps.map((item) => item.label.toLowerCase()).join(", ")} and work the near-ready queue first.`,
      evidence: topGaps.map((item) => `${item.label}: ${item.count} applications`),
      affectedApplications: reviewReadyCandidates.map(
        (application) => application.customerProfile.customerName,
      ),
      recommendedActions: [
        "Prioritise the near-ready files with small document gaps.",
        "Tighten customer guidance for the most common blocker evidence.",
      ],
      metricImpacted: "Ready for lending review",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This guidance is based on the current application dataset and should be reviewed by operations.",
    });
  }

  if (lowered.includes("team do next") || lowered.includes("what should the team do next")) {
    const primaryRisks = insightSnapshot.topFrictionReasons.slice(0, 3);

    return portfolioResponse({
      answer: `The team should focus first on ${primaryRisks
        .map((item) => item.label.toLowerCase())
        .join(", ")} and work the rescue queue before lower-friction files.`,
      evidence: primaryRisks.map(
        (item) => `${item.label}: ${item.recommendedIntervention}`,
      ),
      affectedApplications: rescueQueue.slice(0, 5).map((item) => item.customerName),
      recommendedActions: primaryRisks.map(
        (item) => item.recommendedIntervention,
      ),
      metricImpacted: "Applications in progress",
      humanReviewNote: baseHumanReviewNote(),
      disclaimer:
        "This is a portfolio-level recommendation and should be adapted to daily team capacity and priorities.",
    });
  }

  const summaryMetrics = [
    "applications-in-progress",
    "high-abandonment-risk",
    "document-gaps",
    "ready-for-review",
  ]
    .map((key) => overviewMetrics.find((metric) => metric.key === key))
    .filter(Boolean)
    .map((metric) => `${metric!.title}: ${metric!.value}`);

  return portfolioResponse({
    answer:
      "I can answer portfolio-level questions about intervention priorities, friction drivers, stage delay, readiness, and which customers need human support today.",
    evidence: summaryMetrics,
    affectedApplications: [],
    recommendedActions: [
      "Choose a guided question to see a dataset-grounded answer.",
    ],
    metricImpacted: "Portfolio oversight",
    humanReviewNote: baseHumanReviewNote(),
    disclaimer:
      "Portfolio answers are grounded only in the current application dataset and remain human-review-first.",
  });
}

export const mockProvider: AiProvider = {
  providerLabel: "Rules-assisted draft",
  modeBadgeLabel: "Guided insights mode",
  freeTextEnabled: false,
  generateApplicationSummary,
  generateNextBestActions,
  analyseSupportNotes,
  generateCustomerFollowUpDraft,
  summariseCXThemes,
  chatWithPortfolio,
  chatWithApplicationFile,
};
