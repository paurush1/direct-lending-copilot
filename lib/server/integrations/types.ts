import type { DocumentStatus, LifecycleStage, OperationalStatus } from "@/lib/types";

export const integratedDemoApplicationId = "APP-INTEGRATION-DEMO-001";
export const integratedDemoApplicationIds = [
  "APP-INTEGRATION-DEMO-001",
  "APP-INTEGRATION-DEMO-002",
  "APP-INTEGRATION-DEMO-003",
  "APP-INTEGRATION-DEMO-004",
] as const;

export type IntegratedDemoApplicationId = (typeof integratedDemoApplicationIds)[number];
export type ExpectedOutcomeType =
  | "blocker-resolved"
  | "partial-progress"
  | "third-party-completed"
  | "friction-escalated";

export type IntegrationDataMode = "local" | "hybrid";
export type ProcessingStatus = "processed" | "already_processed" | "failed";
export type SupportedIntegrationEventType =
  | "DOCUMENT_STATUS_CHANGED"
  | "CRM_INTERACTION_ADDED"
  | "LOS_STAGE_UPDATED"
  | "VALUATION_COMPLETED";

export interface IntegratedApplicationRecord {
  id: string;
  customerName: string;
  lifecycleStage: LifecycleStage;
  operationalStatus: OperationalStatus;
  readinessScore: number;
  frictionScore: number;
  operatingQueue: string;
  primaryBlocker: string | null;
  ownerTeam: string | null;
  daysInStatus: number;
  valuationStatus: string | null;
  updatedAt: string;
}

export interface IntegratedDocumentRecord {
  id: string;
  applicationId: string;
  documentType: string;
  documentName: string;
  status: DocumentStatus;
  required: boolean;
  blocker: boolean;
  sourceSystem: string | null;
  sourceRecordId: string | null;
  receivedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface IntegratedInteractionRecord {
  id: string;
  applicationId: string;
  channel: string | null;
  interactionType: string | null;
  summary: string | null;
  unresolvedQuestion: string | null;
  promisedAction: string | null;
  occurredAt: string;
  sourceSystem: string | null;
  sourceRecordId: string | null;
}

export interface IntegratedSourceEventRecord {
  id: string;
  eventType: SupportedIntegrationEventType;
  sourceSystem: string;
  sourceRecordId: string;
  applicationId: string;
  eventTimestamp: string;
  payload: Record<string, unknown>;
  processingStatus: ProcessingStatus;
  processingError: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface IntegratedRuleResult {
  ruleId: string;
  ruleName: string;
  conditionEvaluated: string;
  result: "met" | "not_met" | "not_applicable";
  contribution: string;
  contributionValue?: number;
  contributionType?: "readiness" | "friction" | "status" | "queue" | "priority";
  rationale: string;
}

export interface IntegratedPolicyEvaluationRecord {
  id: string;
  applicationId: string;
  sourceEventId: string | null;
  ruleId: string;
  ruleName: string;
  result: string;
  contributionType: string | null;
  contributionValue: number | null;
  rationale: string | null;
  evaluatedAt: string;
}

export interface IntegratedDecisionTraceRecord {
  id: string;
  applicationId: string;
  sourceEventId: string | null;
  previousState: IntegratedApplicationState;
  newState: IntegratedApplicationState;
  rulesTriggered: IntegratedRuleResult[];
  recommendedAction: string | null;
  createdAt: string;
}

export interface IntegratedAuditEventRecord {
  id: string;
  applicationId: string;
  sourceEventId: string | null;
  eventType: string;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface IntegratedApplicationState {
  applicationId: string;
  customerName: string;
  lifecycleStage: LifecycleStage;
  operationalStatus: OperationalStatus;
  readinessScore: number;
  frictionScore: number;
  operatingQueue: string;
  primaryBlocker: string | null;
  documentStatus: DocumentStatus | null;
  documentStatuses: Record<string, DocumentStatus>;
  valuationStatus: string | null;
  interactionCount: number;
  updatedAt: string;
}

export interface IntegratedApplicationSnapshot {
  application: IntegratedApplicationRecord;
  documents: IntegratedDocumentRecord[];
  interactions: IntegratedInteractionRecord[];
  sourceEvents: IntegratedSourceEventRecord[];
  policyEvaluations: IntegratedPolicyEvaluationRecord[];
  decisionTraces: IntegratedDecisionTraceRecord[];
  auditEvents: IntegratedAuditEventRecord[];
}

export interface IntegrationStatus {
  dataMode: IntegrationDataMode;
  supabaseConfigured: boolean;
  demoEventApiEnabled: boolean;
  databaseHealth: "healthy" | "not_configured" | "unhealthy";
  configurationState: string;
  counts: {
    applications: number;
    documents: number;
    customerInteractions: number;
    sourceEvents: number;
    auditEvents: number;
  };
  latestProcessedEvent: IntegratedSourceEventRecord | null;
  latestFailedEvent: IntegratedSourceEventRecord | null;
  lastHealthCheckAt: string;
}

export interface IntegrationEventInput {
  eventType: SupportedIntegrationEventType;
  sourceSystem: string;
  sourceRecordId: string;
  applicationId: string;
  eventTimestamp: string;
  payload: Record<string, unknown>;
}

export interface ProcessSourceEventResult {
  sourceEventId: string;
  auditEventId: string | null;
  processingStatus: ProcessingStatus;
  previousState: IntegratedApplicationState;
  newState: IntegratedApplicationState;
  rulesTriggered: IntegratedRuleResult[];
  recommendedAction: string;
  processedAt: string;
}

export interface IntegratedRepository {
  getDatabaseHealth(): Promise<IntegrationStatus["databaseHealth"]>;
  getIntegrationStatus(): Promise<IntegrationStatus>;
  getIntegratedApplications(): Promise<IntegratedApplicationSnapshot[]>;
  getIntegratedApplication(id: string): Promise<IntegratedApplicationSnapshot | null>;
  getDocumentsForApplication(id: string): Promise<IntegratedDocumentRecord[]>;
  getInteractionsForApplication(id: string): Promise<IntegratedInteractionRecord[]>;
  getSourceEventsForApplication(id: string): Promise<IntegratedSourceEventRecord[]>;
  getPolicyEvaluationsForApplication(id: string): Promise<IntegratedPolicyEvaluationRecord[]>;
  getDecisionTracesForApplication(id: string): Promise<IntegratedDecisionTraceRecord[]>;
  getAuditEventsForApplication(id: string): Promise<IntegratedAuditEventRecord[]>;
  processSourceEvent(event: IntegrationEventInput): Promise<ProcessSourceEventResult>;
  resetIntegratedScenario(id?: string): Promise<IntegratedApplicationSnapshot>;
  resetAllIntegratedScenarios(): Promise<IntegratedApplicationSnapshot[]>;
}
