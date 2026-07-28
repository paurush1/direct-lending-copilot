import { getServerEnv } from "@/lib/server/env";
import {
  applyEventToSnapshot,
  buildSourceEventRecord,
  createIntegratedDemoSeed,
  sourceEventKey,
} from "@/lib/server/integrations/processor";
import { getApplicationState } from "@/lib/server/integrations/rules";
import {
  integratedDemoApplicationId,
  type IntegratedApplicationSnapshot,
  type IntegratedRepository,
  type IntegratedSourceEventRecord,
  type IntegrationEventInput,
  type IntegrationStatus,
  type ProcessSourceEventResult,
} from "@/lib/server/integrations/types";

let localSnapshot = createIntegratedDemoSeed();
const processedEventKeys = new Map<string, ProcessSourceEventResult>();

function cloneSnapshot(snapshot: IntegratedApplicationSnapshot): IntegratedApplicationSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as IntegratedApplicationSnapshot;
}

function countsFor(snapshot: IntegratedApplicationSnapshot): IntegrationStatus["counts"] {
  return {
    applications: 1,
    documents: snapshot.documents.length,
    customerInteractions: snapshot.interactions.length,
    sourceEvents: snapshot.sourceEvents.length,
    auditEvents: snapshot.auditEvents.length,
  };
}

function latestEventByStatus(status: IntegratedSourceEventRecord["processingStatus"]) {
  return (
    localSnapshot.sourceEvents
      .filter((event) => event.processingStatus === status)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0] ?? null
  );
}

export const localIntegratedRepository: IntegratedRepository = {
  async getDatabaseHealth() {
    return "not_configured";
  },

  async getIntegrationStatus() {
    const env = getServerEnv();

    return {
      dataMode: env.dataMode,
      supabaseConfigured: env.supabaseConfigured,
      demoEventApiEnabled: env.demoEventApiEnabled,
      databaseHealth: "not_configured",
      configurationState:
        env.dataMode === "hybrid" && !env.supabaseConfigured
          ? "Hybrid mode requested, but Supabase is not configured. Using local fallback."
          : "Local deterministic fallback is active.",
      counts: countsFor(localSnapshot),
      latestProcessedEvent: latestEventByStatus("processed"),
      latestFailedEvent: latestEventByStatus("failed"),
      lastHealthCheckAt: new Date().toISOString(),
    };
  },

  async getIntegratedApplications() {
    return [cloneSnapshot(localSnapshot)];
  },

  async getIntegratedApplication(id: string) {
    if (id !== localSnapshot.application.id) {
      return null;
    }

    return cloneSnapshot(localSnapshot);
  },

  async getDocumentsForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).documents : [];
  },

  async getInteractionsForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).interactions : [];
  },

  async getSourceEventsForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).sourceEvents : [];
  },

  async getPolicyEvaluationsForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).policyEvaluations : [];
  },

  async getDecisionTracesForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).decisionTraces : [];
  },

  async getAuditEventsForApplication(id: string) {
    return id === localSnapshot.application.id ? cloneSnapshot(localSnapshot).auditEvents : [];
  },

  async processSourceEvent(event: IntegrationEventInput) {
    if (event.applicationId !== integratedDemoApplicationId) {
      throw new Error(`Application ${event.applicationId} was not found.`);
    }

    const key = sourceEventKey(event);
    const idempotentResult = processedEventKeys.get(key);

    if (idempotentResult) {
      return {
        ...idempotentResult,
        processingStatus: "already_processed",
      };
    }

    const now = new Date().toISOString();
    const sourceEvent = buildSourceEventRecord(event, now);
    const processed = applyEventToSnapshot({
      snapshot: localSnapshot,
      event,
      sourceEventId: sourceEvent.id,
      now,
    });
    const result: ProcessSourceEventResult = {
      sourceEventId: sourceEvent.id,
      auditEventId: processed.auditEvent.id,
      processingStatus: "processed",
      previousState: processed.previousState,
      newState: processed.newState,
      rulesTriggered: processed.rulesTriggered,
      recommendedAction: processed.recommendedAction,
      processedAt: now,
    };

    localSnapshot = {
      application: processed.application,
      documents: processed.documents,
      interactions: processed.interactions,
      sourceEvents: [sourceEvent, ...localSnapshot.sourceEvents],
      policyEvaluations: [...processed.policyEvaluations, ...localSnapshot.policyEvaluations],
      decisionTraces: [processed.decisionTrace, ...localSnapshot.decisionTraces],
      auditEvents: [processed.auditEvent, ...localSnapshot.auditEvents],
    };
    processedEventKeys.set(key, result);

    return result;
  },

  async resetIntegratedScenario() {
    localSnapshot = createIntegratedDemoSeed();
    processedEventKeys.clear();

    return cloneSnapshot(localSnapshot);
  },
};

export function buildAlreadyProcessedResult({
  event,
  sourceEvent,
  snapshot,
}: {
  event: IntegrationEventInput;
  sourceEvent: IntegratedSourceEventRecord;
  snapshot: IntegratedApplicationSnapshot;
}): ProcessSourceEventResult {
  const trace =
    snapshot.decisionTraces.find((item) => item.sourceEventId === sourceEvent.id) ??
    snapshot.decisionTraces[0];
  const audit =
    snapshot.auditEvents.find((item) => item.sourceEventId === sourceEvent.id) ??
    snapshot.auditEvents[0];
  const fallbackState = getApplicationState(snapshot.application, snapshot.documents);

  return {
    sourceEventId: sourceEvent.id,
    auditEventId: audit?.id ?? null,
    processingStatus: "already_processed",
    previousState: trace?.previousState ?? fallbackState,
    newState: trace?.newState ?? fallbackState,
    rulesTriggered: trace?.rulesTriggered ?? [],
    recommendedAction:
      trace?.recommendedAction ??
      `Event ${event.sourceRecordId} was already processed for ${snapshot.application.customerName}.`,
    processedAt: sourceEvent.processedAt ?? sourceEvent.createdAt,
  };
}
