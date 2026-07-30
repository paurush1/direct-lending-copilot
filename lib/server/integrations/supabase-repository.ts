import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerEnv } from "@/lib/server/env";
import { buildAlreadyProcessedResult } from "@/lib/server/integrations/local-repository";
import {
  applyEventToSnapshot,
  buildSourceEventRecord,
  createIntegratedDemoSeed,
} from "@/lib/server/integrations/processor";
import { integrationDemoScenarios } from "@/lib/server/integrations/scenarios";
import type {
  IntegratedApplicationRecord,
  IntegratedApplicationSnapshot,
  IntegratedAuditEventRecord,
  IntegratedDecisionTraceRecord,
  IntegratedDocumentRecord,
  IntegratedInteractionRecord,
  IntegratedPolicyEvaluationRecord,
  IntegratedRepository,
  IntegratedSourceEventRecord,
  IntegrationEventInput,
  ProcessSourceEventResult,
  ProcessingStatus,
  SupportedIntegrationEventType,
} from "@/lib/server/integrations/types";
import { integratedDemoApplicationIds } from "@/lib/server/integrations/types";

type JsonObject = Record<string, unknown>;
type Row = Record<string, unknown>;

function text(value: unknown) {
  return String(value ?? "");
}

function nullableText(value: unknown) {
  return value === null || value === undefined ? null : String(value);
}

function numberValue(value: unknown) {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function booleanValue(value: unknown) {
  return Boolean(value);
}

function jsonObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

function jsonArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function getClient(): SupabaseClient {
  const env = getServerEnv();

  if (!env.supabaseConfigured || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new Error("Supabase is not configured.");
  }

  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function mapApplication(row: Row): IntegratedApplicationRecord {
  return {
    id: text(row.id),
    customerName: text(row.customer_name),
    lifecycleStage: text(row.lifecycle_stage) as IntegratedApplicationRecord["lifecycleStage"],
    operationalStatus: text(row.operational_status) as IntegratedApplicationRecord["operationalStatus"],
    readinessScore: numberValue(row.readiness_score),
    frictionScore: numberValue(row.friction_score),
    operatingQueue: text(row.operating_queue),
    primaryBlocker: nullableText(row.primary_blocker),
    ownerTeam: nullableText(row.owner_team),
    daysInStatus: numberValue(row.days_in_status),
    valuationStatus: nullableText(row.valuation_status),
    updatedAt: text(row.updated_at),
  };
}

function mapDocument(row: Row): IntegratedDocumentRecord {
  return {
    id: text(row.id),
    applicationId: text(row.application_id),
    documentType: text(row.document_type),
    documentName: text(row.document_name),
    status: text(row.status) as IntegratedDocumentRecord["status"],
    required: booleanValue(row.required),
    blocker: booleanValue(row.blocker),
    sourceSystem: nullableText(row.source_system),
    sourceRecordId: nullableText(row.source_record_id),
    receivedAt: nullableText(row.received_at),
    reviewedAt: nullableText(row.reviewed_at),
    updatedAt: text(row.updated_at),
  };
}

function mapInteraction(row: Row): IntegratedInteractionRecord {
  return {
    id: text(row.id),
    applicationId: text(row.application_id),
    channel: nullableText(row.channel),
    interactionType: nullableText(row.interaction_type),
    summary: nullableText(row.summary),
    unresolvedQuestion: nullableText(row.unresolved_question),
    promisedAction: nullableText(row.promised_action),
    occurredAt: text(row.occurred_at),
    sourceSystem: nullableText(row.source_system),
    sourceRecordId: nullableText(row.source_record_id),
  };
}

function mapSourceEvent(row: Row): IntegratedSourceEventRecord {
  return {
    id: text(row.id),
    eventType: text(row.event_type) as SupportedIntegrationEventType,
    sourceSystem: text(row.source_system),
    sourceRecordId: text(row.source_record_id),
    applicationId: text(row.application_id),
    eventTimestamp: text(row.event_timestamp),
    payload: jsonObject(row.payload),
    processingStatus: text(row.processing_status) as ProcessingStatus,
    processingError: nullableText(row.processing_error),
    processedAt: nullableText(row.processed_at),
    createdAt: text(row.created_at),
  };
}

function mapPolicyEvaluation(row: Row): IntegratedPolicyEvaluationRecord {
  return {
    id: text(row.id),
    applicationId: text(row.application_id),
    sourceEventId: nullableText(row.source_event_id),
    ruleId: text(row.rule_id),
    ruleName: text(row.rule_name),
    result: text(row.result),
    contributionType: nullableText(row.contribution_type),
    contributionValue: row.contribution_value === null ? null : numberValue(row.contribution_value),
    rationale: nullableText(row.rationale),
    evaluatedAt: text(row.evaluated_at),
  };
}

function mapDecisionTrace(row: Row): IntegratedDecisionTraceRecord {
  return {
    id: text(row.id),
    applicationId: text(row.application_id),
    sourceEventId: nullableText(row.source_event_id),
    previousState: jsonObject(row.previous_state) as unknown as IntegratedDecisionTraceRecord["previousState"],
    newState: jsonObject(row.new_state) as unknown as IntegratedDecisionTraceRecord["newState"],
    rulesTriggered: jsonArray(row.rules_triggered),
    recommendedAction: nullableText(row.recommended_action),
    createdAt: text(row.created_at),
  };
}

function mapAuditEvent(row: Row): IntegratedAuditEventRecord {
  return {
    id: text(row.id),
    applicationId: text(row.application_id),
    sourceEventId: nullableText(row.source_event_id),
    eventType: text(row.event_type),
    description: text(row.description),
    metadata: row.metadata === null ? null : jsonObject(row.metadata),
    createdAt: text(row.created_at),
  };
}

async function queryOrThrow<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await promise;

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

async function loadSnapshot(client: SupabaseClient, id: string): Promise<IntegratedApplicationSnapshot | null> {
  const application = await queryOrThrow(
    client.from("applications").select("*").eq("id", id).maybeSingle(),
  );

  if (!application) {
    return null;
  }

  const [
    documents,
    interactions,
    sourceEvents,
    policyEvaluations,
    decisionTraces,
    auditEvents,
  ] = await Promise.all([
    queryOrThrow(client.from("documents").select("*").eq("application_id", id).order("updated_at", { ascending: false })),
    queryOrThrow(client.from("customer_interactions").select("*").eq("application_id", id).order("occurred_at", { ascending: false })),
    queryOrThrow(client.from("source_events").select("*").eq("application_id", id).order("created_at", { ascending: false })),
    queryOrThrow(client.from("policy_evaluations").select("*").eq("application_id", id).order("evaluated_at", { ascending: false })),
    queryOrThrow(client.from("decision_traces").select("*").eq("application_id", id).order("created_at", { ascending: false })),
    queryOrThrow(client.from("audit_events").select("*").eq("application_id", id).order("created_at", { ascending: false })),
  ]);

  return {
    application: mapApplication(application),
    documents: (documents ?? []).map(mapDocument),
    interactions: (interactions ?? []).map(mapInteraction),
    sourceEvents: (sourceEvents ?? []).map(mapSourceEvent),
    policyEvaluations: (policyEvaluations ?? []).map(mapPolicyEvaluation),
    decisionTraces: (decisionTraces ?? []).map(mapDecisionTrace),
    auditEvents: (auditEvents ?? []).map(mapAuditEvent),
  };
}

async function getDemoTableCount(client: SupabaseClient, table: string) {
  const column = table === "applications" ? "id" : "application_id";
  const { count, error } = await client
    .from(table)
    .select("*", { count: "exact", head: true })
    .in(column, [...integratedDemoApplicationIds]);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

function applicationPayload(application: IntegratedApplicationRecord) {
  return {
    id: application.id,
    customer_name: application.customerName,
    lifecycle_stage: application.lifecycleStage,
    operational_status: application.operationalStatus,
    readiness_score: application.readinessScore,
    friction_score: application.frictionScore,
    operating_queue: application.operatingQueue,
    primary_blocker: application.primaryBlocker,
    owner_team: application.ownerTeam,
    days_in_status: application.daysInStatus,
    valuation_status: application.valuationStatus,
    updated_at: application.updatedAt,
  };
}

function documentPayload(document: IntegratedDocumentRecord) {
  return {
    application_id: document.applicationId,
    document_type: document.documentType,
    document_name: document.documentName,
    status: document.status,
    required: document.required,
    blocker: document.blocker,
    source_system: document.sourceSystem,
    source_record_id: document.sourceRecordId,
    received_at: document.receivedAt,
    reviewed_at: document.reviewedAt,
    updated_at: document.updatedAt,
  };
}

function interactionPayload(interaction: IntegratedInteractionRecord) {
  return {
    application_id: interaction.applicationId,
    channel: interaction.channel,
    interaction_type: interaction.interactionType,
    summary: interaction.summary,
    unresolved_question: interaction.unresolvedQuestion,
    promised_action: interaction.promisedAction,
    occurred_at: interaction.occurredAt,
    source_system: interaction.sourceSystem,
    source_record_id: interaction.sourceRecordId,
  };
}

export const supabaseIntegratedRepository: IntegratedRepository = {
  async getDatabaseHealth() {
    try {
      const client = getClient();
      await queryOrThrow(client.from("applications").select("id").limit(1));
      return "healthy";
    } catch {
      return "unhealthy";
    }
  },

  async getIntegrationStatus() {
    const env = getServerEnv();
    const client = getClient();
    const health = await this.getDatabaseHealth();

    if (health !== "healthy") {
      return {
        dataMode: env.dataMode,
        supabaseConfigured: env.supabaseConfigured,
        demoEventApiEnabled: env.demoEventApiEnabled,
        databaseHealth: health,
        configurationState: "Supabase is configured, but the database health query failed.",
        counts: {
          applications: 0,
          documents: 0,
          customerInteractions: 0,
          sourceEvents: 0,
          auditEvents: 0,
        },
        latestProcessedEvent: null,
        latestFailedEvent: null,
        lastHealthCheckAt: new Date().toISOString(),
      };
    }

    const [applications, documents, interactions, sourceEvents, auditEvents, latestProcessed, latestFailed] =
      await Promise.all([
        getDemoTableCount(client, "applications"),
        getDemoTableCount(client, "documents"),
        getDemoTableCount(client, "customer_interactions"),
        getDemoTableCount(client, "source_events"),
        getDemoTableCount(client, "audit_events"),
        queryOrThrow(
          client
            .from("source_events")
            .select("*")
            .eq("processing_status", "processed")
            .in("application_id", [...integratedDemoApplicationIds])
            .order("created_at", { ascending: false })
            .limit(1),
        ),
        queryOrThrow(
          client
            .from("source_events")
            .select("*")
            .eq("processing_status", "failed")
            .in("application_id", [...integratedDemoApplicationIds])
            .order("created_at", { ascending: false })
            .limit(1),
        ),
      ]);

    return {
      dataMode: env.dataMode,
      supabaseConfigured: env.supabaseConfigured,
      demoEventApiEnabled: env.demoEventApiEnabled,
      databaseHealth: "healthy",
      configurationState: "Supabase query succeeded. Hybrid integration slice is available.",
      counts: {
        applications,
        documents,
        customerInteractions: interactions,
        sourceEvents,
        auditEvents,
      },
      latestProcessedEvent: latestProcessed?.[0] ? mapSourceEvent(latestProcessed[0]) : null,
      latestFailedEvent: latestFailed?.[0] ? mapSourceEvent(latestFailed[0]) : null,
      lastHealthCheckAt: new Date().toISOString(),
    };
  },

  async getIntegratedApplications() {
    const client = getClient();
    const applications = await queryOrThrow(
      client
        .from("applications")
        .select("id")
        .in("id", [...integratedDemoApplicationIds])
        .order("updated_at", { ascending: false }),
    );
    const snapshots = await Promise.all(
      (applications ?? []).map((application) => loadSnapshot(client, application.id)),
    );
    return snapshots.filter(Boolean) as IntegratedApplicationSnapshot[];
  },

  async getIntegratedApplication(id: string) {
    return loadSnapshot(getClient(), id);
  },

  async getDocumentsForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("documents").select("*").eq("application_id", id))) ?? []
    ).map(mapDocument);
  },

  async getInteractionsForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("customer_interactions").select("*").eq("application_id", id))) ?? []
    ).map(mapInteraction);
  },

  async getSourceEventsForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("source_events").select("*").eq("application_id", id))) ?? []
    ).map(mapSourceEvent);
  },

  async getPolicyEvaluationsForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("policy_evaluations").select("*").eq("application_id", id))) ?? []
    ).map(mapPolicyEvaluation);
  },

  async getDecisionTracesForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("decision_traces").select("*").eq("application_id", id))) ?? []
    ).map(mapDecisionTrace);
  },

  async getAuditEventsForApplication(id: string) {
    const client = getClient();
    return (
      (await queryOrThrow(client.from("audit_events").select("*").eq("application_id", id))) ?? []
    ).map(mapAuditEvent);
  },

  async processSourceEvent(event: IntegrationEventInput) {
    const client = getClient();
    const snapshot = await loadSnapshot(client, event.applicationId);

    if (!snapshot) {
      throw new Error(`Application ${event.applicationId} was not found.`);
    }

    const existing = await queryOrThrow(
      client
        .from("source_events")
        .select("*")
        .eq("event_type", event.eventType)
        .eq("source_system", event.sourceSystem)
        .eq("source_record_id", event.sourceRecordId)
        .maybeSingle(),
    );

    if (existing?.processing_status === "processed") {
      const latestSnapshot = (await loadSnapshot(client, event.applicationId)) ?? snapshot;
      return buildAlreadyProcessedResult({
        event,
        sourceEvent: mapSourceEvent(existing),
        snapshot: latestSnapshot,
      });
    }

    const now = new Date().toISOString();
    const sourceEvent = buildSourceEventRecord(event, now, crypto.randomUUID());
    const insertedSourceEvent = await queryOrThrow(
      client
        .from("source_events")
        .insert({
          id: sourceEvent.id,
          event_type: sourceEvent.eventType,
          source_system: sourceEvent.sourceSystem,
          source_record_id: sourceEvent.sourceRecordId,
          application_id: sourceEvent.applicationId,
          event_timestamp: sourceEvent.eventTimestamp,
          payload: sourceEvent.payload,
          processing_status: sourceEvent.processingStatus,
          processing_error: sourceEvent.processingError,
          processed_at: sourceEvent.processedAt,
          created_at: sourceEvent.createdAt,
        })
        .select("*")
        .single(),
    );
    const processed = applyEventToSnapshot({
      snapshot,
      event,
      sourceEventId: insertedSourceEvent.id,
      now,
    });

    await queryOrThrow(
      client
        .from("applications")
        .update({
          lifecycle_stage: processed.application.lifecycleStage,
          operational_status: processed.application.operationalStatus,
          readiness_score: processed.application.readinessScore,
          friction_score: processed.application.frictionScore,
          operating_queue: processed.application.operatingQueue,
          primary_blocker: processed.application.primaryBlocker,
          valuation_status: processed.application.valuationStatus,
          updated_at: processed.application.updatedAt,
        })
        .eq("id", processed.application.id)
        .select("id")
        .single(),
    );

    for (const document of processed.documents) {
      await queryOrThrow(
        client
          .from("documents")
          .update({
            status: document.status,
            received_at: document.receivedAt,
            reviewed_at: document.reviewedAt,
            updated_at: document.updatedAt,
          })
          .eq("id", document.id)
          .select("id")
          .single(),
      );
    }

    if (event.eventType === "CRM_INTERACTION_ADDED") {
      const interaction = processed.interactions[0];
      await queryOrThrow(
        client
          .from("customer_interactions")
          .insert({
            application_id: interaction.applicationId,
            channel: interaction.channel,
            interaction_type: interaction.interactionType,
            summary: interaction.summary,
            unresolved_question: interaction.unresolvedQuestion,
            promised_action: interaction.promisedAction,
            occurred_at: interaction.occurredAt,
            source_system: interaction.sourceSystem,
            source_record_id: interaction.sourceRecordId,
          })
          .select("id")
          .single(),
      );
    }

    await queryOrThrow(
      client.from("policy_evaluations").insert(
        processed.policyEvaluations.map((rule) => ({
          application_id: rule.applicationId,
          source_event_id: rule.sourceEventId,
          rule_id: rule.ruleId,
          rule_name: rule.ruleName,
          result: rule.result,
          contribution_type: rule.contributionType,
          contribution_value: rule.contributionValue,
          rationale: rule.rationale,
          evaluated_at: rule.evaluatedAt,
        })),
      ),
    );

    const decisionTrace = await queryOrThrow(
      client
        .from("decision_traces")
        .insert({
          application_id: processed.decisionTrace.applicationId,
          source_event_id: processed.decisionTrace.sourceEventId,
          previous_state: processed.decisionTrace.previousState,
          new_state: processed.decisionTrace.newState,
          rules_triggered: processed.decisionTrace.rulesTriggered,
          recommended_action: processed.decisionTrace.recommendedAction,
          created_at: processed.decisionTrace.createdAt,
        })
        .select("*")
        .single(),
    );
    const auditEvent = await queryOrThrow(
      client
        .from("audit_events")
        .insert({
          application_id: processed.auditEvent.applicationId,
          source_event_id: processed.auditEvent.sourceEventId,
          event_type: processed.auditEvent.eventType,
          description: processed.auditEvent.description,
          metadata: processed.auditEvent.metadata,
          created_at: processed.auditEvent.createdAt,
        })
        .select("*")
        .single(),
    );

    return {
      sourceEventId: insertedSourceEvent.id,
      auditEventId: auditEvent.id,
      processingStatus: "processed",
      previousState: processed.previousState,
      newState: processed.newState,
      rulesTriggered: processed.rulesTriggered,
      recommendedAction: processed.recommendedAction,
      processedAt: decisionTrace.created_at,
    } satisfies ProcessSourceEventResult;
  },

  async resetIntegratedScenario(id) {
    const client = getClient();
    const seed = createIntegratedDemoSeed(id);

    await queryOrThrow(
      client.from("audit_events").delete().eq("application_id", seed.application.id),
    );
    await queryOrThrow(
      client.from("decision_traces").delete().eq("application_id", seed.application.id),
    );
    await queryOrThrow(
      client.from("policy_evaluations").delete().eq("application_id", seed.application.id),
    );
    await queryOrThrow(
      client.from("source_events").delete().eq("application_id", seed.application.id),
    );
    await queryOrThrow(
      client.from("customer_interactions").delete().eq("application_id", seed.application.id),
    );
    await queryOrThrow(
      client.from("documents").delete().eq("application_id", seed.application.id),
    );

    await queryOrThrow(
      client.from("applications").upsert(applicationPayload(seed.application)),
    );

    if (seed.documents.length > 0) {
      await queryOrThrow(
        client.from("documents").insert(seed.documents.map(documentPayload)),
      );
    }

    if (seed.interactions.length > 0) {
      await queryOrThrow(
        client.from("customer_interactions").insert(seed.interactions.map(interactionPayload)),
      );
    }

    return (await loadSnapshot(client, seed.application.id)) ?? seed;
  },

  async resetAllIntegratedScenarios() {
    const snapshots: IntegratedApplicationSnapshot[] = [];

    for (const scenario of integrationDemoScenarios) {
      snapshots.push(await this.resetIntegratedScenario(scenario.applicationId));
    }

    return snapshots;
  },
};
