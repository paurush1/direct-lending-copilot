import { getServerEnv } from "@/lib/server/env";
import {
  applyEventToSnapshot,
  buildSourceEventRecord,
  createIntegratedDemoSeed,
  createIntegratedDemoSeeds,
  sourceEventKey,
} from "@/lib/server/integrations/processor";
import { getApplicationState } from "@/lib/server/integrations/rules";
import {
  type IntegratedApplicationSnapshot,
  type IntegratedRepository,
  type IntegratedSourceEventRecord,
  type IntegrationEventInput,
  type IntegrationStatus,
  type ProcessSourceEventResult,
} from "@/lib/server/integrations/types";

let localSnapshots = new Map(
  createIntegratedDemoSeeds().map((snapshot) => [snapshot.application.id, snapshot]),
);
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

function aggregateCounts(): IntegrationStatus["counts"] {
  return [...localSnapshots.values()].reduce<IntegrationStatus["counts"]>(
    (counts, snapshot) => {
      const snapshotCounts = countsFor(snapshot);
      return {
        applications: counts.applications + snapshotCounts.applications,
        documents: counts.documents + snapshotCounts.documents,
        customerInteractions: counts.customerInteractions + snapshotCounts.customerInteractions,
        sourceEvents: counts.sourceEvents + snapshotCounts.sourceEvents,
        auditEvents: counts.auditEvents + snapshotCounts.auditEvents,
      };
    },
    {
      applications: 0,
      documents: 0,
      customerInteractions: 0,
      sourceEvents: 0,
      auditEvents: 0,
    },
  );
}

function latestEventByStatus(status: IntegratedSourceEventRecord["processingStatus"]) {
  return (
    [...localSnapshots.values()]
      .flatMap((snapshot) => snapshot.sourceEvents)
      .filter((event) => event.processingStatus === status)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0] ?? null
  );
}

function resetProcessedKeysForApplication(applicationId: string) {
  for (const [key, result] of processedEventKeys.entries()) {
    if (
      result.previousState.applicationId === applicationId ||
      result.newState.applicationId === applicationId
    ) {
      processedEventKeys.delete(key);
    }
  }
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
      counts: aggregateCounts(),
      latestProcessedEvent: latestEventByStatus("processed"),
      latestFailedEvent: latestEventByStatus("failed"),
      lastHealthCheckAt: new Date().toISOString(),
    };
  },

  async getIntegratedApplications() {
    return [...localSnapshots.values()].map(cloneSnapshot);
  },

  async getIntegratedApplication(id: string) {
    const snapshot = localSnapshots.get(id);
    return snapshot ? cloneSnapshot(snapshot) : null;
  },

  async getDocumentsForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).documents : [];
  },

  async getInteractionsForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).interactions : [];
  },

  async getSourceEventsForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).sourceEvents : [];
  },

  async getPolicyEvaluationsForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).policyEvaluations : [];
  },

  async getDecisionTracesForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).decisionTraces : [];
  },

  async getAuditEventsForApplication(id: string) {
    return localSnapshots.has(id) ? cloneSnapshot(localSnapshots.get(id)!).auditEvents : [];
  },

  async processSourceEvent(event: IntegrationEventInput) {
    const snapshot = localSnapshots.get(event.applicationId);

    if (!snapshot) {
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
      snapshot,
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

    localSnapshots.set(event.applicationId, {
      application: processed.application,
      documents: processed.documents,
      interactions: processed.interactions,
      sourceEvents: [sourceEvent, ...snapshot.sourceEvents],
      policyEvaluations: [...processed.policyEvaluations, ...snapshot.policyEvaluations],
      decisionTraces: [processed.decisionTrace, ...snapshot.decisionTraces],
      auditEvents: [processed.auditEvent, ...snapshot.auditEvents],
    });
    processedEventKeys.set(key, result);

    return result;
  },

  async resetIntegratedScenario(id) {
    const seed = createIntegratedDemoSeed(id);
    localSnapshots.set(seed.application.id, seed);
    resetProcessedKeysForApplication(seed.application.id);

    return cloneSnapshot(seed);
  },

  async resetAllIntegratedScenarios() {
    localSnapshots = new Map(
      createIntegratedDemoSeeds().map((snapshot) => [snapshot.application.id, snapshot]),
    );
    processedEventKeys.clear();

    return [...localSnapshots.values()].map(cloneSnapshot);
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
  const fallbackState = getApplicationState(snapshot.application, snapshot.documents, snapshot.interactions);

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
