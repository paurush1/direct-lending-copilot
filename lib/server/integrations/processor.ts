import type { DocumentStatus, LifecycleStage, OperationalStatus } from "@/lib/types";
import { evaluateIntegratedRules, getApplicationState } from "@/lib/server/integrations/rules";
import { createIntegratedDemoSeed, createIntegratedDemoSeeds } from "@/lib/server/integrations/scenarios";
import type {
  IntegratedApplicationRecord,
  IntegratedApplicationSnapshot,
  IntegratedAuditEventRecord,
  IntegratedDecisionTraceRecord,
  IntegratedDocumentRecord,
  IntegratedInteractionRecord,
  IntegratedPolicyEvaluationRecord,
  IntegratedRuleResult,
  IntegratedSourceEventRecord,
  IntegrationEventInput,
  ProcessSourceEventResult,
} from "@/lib/server/integrations/types";

export { createIntegratedDemoSeed, createIntegratedDemoSeeds };

export function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 100000)}`;
}

function coerceLifecycleStage(value: unknown, fallback: LifecycleStage): LifecycleStage {
  const allowed: LifecycleStage[] = [
    "Application started",
    "Submitted",
    "Evidence and verification",
    "Ready for lending review",
    "Lending review and conditions",
    "Settlement",
    "Settled",
  ];

  return allowed.includes(value as LifecycleStage) ? (value as LifecycleStage) : fallback;
}

function coerceOperationalStatus(value: unknown, fallback: OperationalStatus): OperationalStatus {
  const allowed: OperationalStatus[] = [
    "On track",
    "Customer action required",
    "Lender action required",
    "Third-party action required",
    "Ready for review",
    "SLA breached",
    "Dormant",
    "Withdrawn",
  ];

  return allowed.includes(value as OperationalStatus) ? (value as OperationalStatus) : fallback;
}

export function sourceEventKey(event: IntegrationEventInput) {
  return `${event.eventType}:${event.sourceSystem}:${event.sourceRecordId}`;
}

export function buildSourceEventRecord(
  event: IntegrationEventInput,
  now: string,
  id = makeId("event"),
): IntegratedSourceEventRecord {
  return {
    id,
    eventType: event.eventType,
    sourceSystem: event.sourceSystem,
    sourceRecordId: event.sourceRecordId,
    applicationId: event.applicationId,
    eventTimestamp: event.eventTimestamp,
    payload: event.payload,
    processingStatus: "processed",
    processingError: null,
    processedAt: now,
    createdAt: now,
  };
}

export function applyEventToSnapshot({
  snapshot,
  event,
  sourceEventId,
  now,
}: {
  snapshot: IntegratedApplicationSnapshot;
  event: IntegrationEventInput;
  sourceEventId: string;
  now: string;
}) {
  let application: IntegratedApplicationRecord = { ...snapshot.application };
  let documents: IntegratedDocumentRecord[] = snapshot.documents.map((document) => ({ ...document }));
  let interactions: IntegratedInteractionRecord[] = snapshot.interactions.map((interaction) => ({
    ...interaction,
  }));
  const previousState = getApplicationState(application, documents, interactions);

  if (event.eventType === "DOCUMENT_STATUS_CHANGED") {
    const payload = event.payload as {
      documentType: string;
      documentName: string;
      newStatus: DocumentStatus;
    };

    documents = documents.map((document) => {
      const matchesDocument =
        document.sourceRecordId === event.sourceRecordId ||
        (document.documentType === payload.documentType &&
          document.documentName === payload.documentName);

      if (!matchesDocument) {
        return document;
      }

      return {
        ...document,
        status: payload.newStatus,
        receivedAt:
          payload.newStatus === "Received" || payload.newStatus === "Reviewed"
            ? document.receivedAt ?? now
            : document.receivedAt,
        reviewedAt: payload.newStatus === "Reviewed" ? now : document.reviewedAt,
        updatedAt: now,
      };
    });
  }

  if (event.eventType === "CRM_INTERACTION_ADDED") {
    const payload = event.payload as {
      channel: string;
      interactionType: string;
      summary: string;
      unresolvedQuestion?: string;
      promisedAction?: string;
    };

    interactions = [
      {
        id: makeId("interaction"),
        applicationId: event.applicationId,
        channel: payload.channel,
        interactionType: payload.interactionType,
        summary: payload.summary,
        unresolvedQuestion: payload.unresolvedQuestion ?? null,
        promisedAction: payload.promisedAction ?? null,
        occurredAt: event.eventTimestamp,
        sourceSystem: event.sourceSystem,
        sourceRecordId: event.sourceRecordId,
      },
      ...interactions,
    ];
  }

  if (event.eventType === "LOS_STAGE_UPDATED") {
    const payload = event.payload as { lifecycleStage: string };

    application = {
      ...application,
      lifecycleStage: coerceLifecycleStage(payload.lifecycleStage, application.lifecycleStage),
      updatedAt: now,
    };
  }

  if (event.eventType === "VALUATION_COMPLETED") {
    const payload = event.payload as { valuationStatus: string };

    application = {
      ...application,
      valuationStatus: payload.valuationStatus,
      updatedAt: now,
    };
    documents = documents.map((document) => {
      const valuationDocument =
        document.documentType === "Valuation outcome" ||
        document.documentName.toLowerCase().includes("valuation");

      if (!valuationDocument) {
        return document;
      }

      return {
        ...document,
        status: payload.valuationStatus === "Reviewed" ? "Reviewed" : document.status,
        receivedAt: document.receivedAt ?? now,
        reviewedAt: payload.valuationStatus === "Reviewed" ? now : document.reviewedAt,
        updatedAt: now,
      };
    });
  }

  const evaluated = evaluateIntegratedRules({
    application,
    documents,
    interactions,
    eventType: event.eventType,
    now,
  });
  const newState = getApplicationState(evaluated.application, documents, interactions);
  const policyEvaluations = buildPolicyEvaluationRecords({
    applicationId: event.applicationId,
    sourceEventId,
    rulesTriggered: evaluated.rulesTriggered,
    now,
  });
  const decisionTrace = buildDecisionTraceRecord({
    applicationId: event.applicationId,
    sourceEventId,
    previousState,
    newState,
    rulesTriggered: evaluated.rulesTriggered,
    recommendedAction: evaluated.recommendedAction,
    now,
  });
  const auditEvent = buildAuditEventRecord({
    applicationId: event.applicationId,
    sourceEventId,
    previousState,
    newState,
    rulesTriggered: evaluated.rulesTriggered,
    recommendedAction: evaluated.recommendedAction,
    now,
  });

  return {
    application: {
      ...evaluated.application,
      operationalStatus: coerceOperationalStatus(
        evaluated.application.operationalStatus,
        snapshot.application.operationalStatus,
      ),
    },
    documents,
    interactions,
    previousState,
    newState,
    rulesTriggered: evaluated.rulesTriggered,
    recommendedAction: evaluated.recommendedAction,
    policyEvaluations,
    decisionTrace,
    auditEvent,
  };
}

export function buildPolicyEvaluationRecords({
  applicationId,
  sourceEventId,
  rulesTriggered,
  now,
}: {
  applicationId: string;
  sourceEventId: string;
  rulesTriggered: IntegratedRuleResult[];
  now: string;
}): IntegratedPolicyEvaluationRecord[] {
  return rulesTriggered.map((rule) => ({
    id: makeId("policy"),
    applicationId,
    sourceEventId,
    ruleId: rule.ruleId,
    ruleName: rule.ruleName,
    result: rule.result,
    contributionType: rule.contributionType ?? null,
    contributionValue: rule.contributionValue ?? null,
    rationale: rule.rationale,
    evaluatedAt: now,
  }));
}

export function buildDecisionTraceRecord({
  applicationId,
  sourceEventId,
  previousState,
  newState,
  rulesTriggered,
  recommendedAction,
  now,
}: {
  applicationId: string;
  sourceEventId: string;
  previousState: ProcessSourceEventResult["previousState"];
  newState: ProcessSourceEventResult["newState"];
  rulesTriggered: IntegratedRuleResult[];
  recommendedAction: string;
  now: string;
}): IntegratedDecisionTraceRecord {
  return {
    id: makeId("trace"),
    applicationId,
    sourceEventId,
    previousState,
    newState,
    rulesTriggered,
    recommendedAction,
    createdAt: now,
  };
}

export function buildAuditEventRecord({
  applicationId,
  sourceEventId,
  previousState,
  newState,
  rulesTriggered,
  recommendedAction,
  now,
}: {
  applicationId: string;
  sourceEventId: string;
  previousState: ProcessSourceEventResult["previousState"];
  newState: ProcessSourceEventResult["newState"];
  rulesTriggered: IntegratedRuleResult[];
  recommendedAction: string;
  now: string;
}): IntegratedAuditEventRecord {
  const metRules = rulesTriggered.filter((rule) => rule.result === "met").map((rule) => rule.ruleId);

  return {
    id: makeId("audit"),
    applicationId,
    sourceEventId,
    eventType: "INTEGRATION_EVENT_PROCESSED",
    description: `${previousState.customerName} moved from ${previousState.operationalStatus} / ${previousState.operatingQueue} to ${newState.operationalStatus} / ${newState.operatingQueue}.`,
    metadata: {
      previousReadiness: previousState.readinessScore,
      newReadiness: newState.readinessScore,
      previousFriction: previousState.frictionScore,
      newFriction: newState.frictionScore,
      rulesTriggered: metRules,
      recommendedAction,
      humanReviewRequired: true,
      creditDecisionMade: false,
    },
    createdAt: now,
  };
}
