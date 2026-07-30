import type {
  ExpectedOutcomeType,
  IntegratedApplicationSnapshot,
  IntegratedDemoApplicationId,
  IntegrationEventInput,
  SupportedIntegrationEventType,
} from "@/lib/server/integrations/types";
import { integratedDemoApplicationIds } from "@/lib/server/integrations/types";

export type IntegrationDemoScenarioId =
  | "payout-statement-reviewed"
  | "income-evidence-partial"
  | "valuation-completed"
  | "repeat-contact-escalated";

export interface IntegrationDemoScenario {
  scenarioId: IntegrationDemoScenarioId;
  applicationId: IntegratedDemoApplicationId;
  customerName: string;
  title: string;
  description: string;
  sourceSystem: string;
  eventType: SupportedIntegrationEventType;
  expectedOutcomeType: ExpectedOutcomeType;
  initialState: IntegratedApplicationSnapshot;
  eventPayload: Omit<IntegrationEventInput, "eventTimestamp">;
  resetConfiguration: {
    restoreApplication: true;
    restoreDocuments: true;
    restoreInteractions: true;
    deleteGeneratedRows: [
      "source_events",
      "policy_evaluations",
      "decision_traces",
      "audit_events",
    ];
  };
}

const baselineDate = "2026-07-28T09:00:00.000Z";
const resetConfiguration: IntegrationDemoScenario["resetConfiguration"] = {
  restoreApplication: true,
  restoreDocuments: true,
  restoreInteractions: true,
  deleteGeneratedRows: [
    "source_events",
    "policy_evaluations",
    "decision_traces",
    "audit_events",
  ],
};

function cloneSnapshot(snapshot: IntegratedApplicationSnapshot): IntegratedApplicationSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as IntegratedApplicationSnapshot;
}

function sourceEventDate(now: string) {
  return now.includes("T") ? now : `${now}T00:00:00.000Z`;
}

export const integrationDemoScenarios: IntegrationDemoScenario[] = [
  {
    scenarioId: "payout-statement-reviewed",
    applicationId: "APP-INTEGRATION-DEMO-001",
    customerName: "Alex Morgan",
    title: "Payout statement completed",
    description: "A missing refinance payout statement is reviewed and the file becomes ready for lending review.",
    sourceSystem: "MOCK_DOCUMENT_PORTAL",
    eventType: "DOCUMENT_STATUS_CHANGED",
    expectedOutcomeType: "blocker-resolved",
    initialState: {
      application: {
        id: "APP-INTEGRATION-DEMO-001",
        customerName: "Alex Morgan",
        lifecycleStage: "Evidence and verification",
        operationalStatus: "Customer action required",
        readinessScore: 54,
        frictionScore: 76,
        operatingQueue: "Rescue now",
        primaryBlocker: "Payout statement missing",
        ownerTeam: "Refinance pod",
        daysInStatus: 8,
        valuationStatus: "Reviewed",
        updatedAt: baselineDate,
      },
      documents: [
        {
          id: "DOC-INTEGRATION-001",
          applicationId: "APP-INTEGRATION-DEMO-001",
          documentType: "Payout statement",
          documentName: "Current lender payout statement",
          status: "Missing",
          required: true,
          blocker: true,
          sourceSystem: "MOCK_DOCUMENT_PORTAL",
          sourceRecordId: "DOC-EXT-1001",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
      ],
      interactions: [
        {
          id: "CRM-INTEGRATION-001",
          applicationId: "APP-INTEGRATION-DEMO-001",
          channel: "Web chat",
          interactionType: "Customer question",
          summary: "Customer asked which payout document is required for the refinance.",
          unresolvedQuestion: "Which exact payout statement should I request from my current lender?",
          promisedAction: "Send payout statement guidance.",
          occurredAt: "2026-07-23T09:30:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-2001",
        },
        {
          id: "CRM-INTEGRATION-002",
          applicationId: "APP-INTEGRATION-DEMO-001",
          channel: "Phone",
          interactionType: "Repeat contact",
          summary: "Customer contacted support again because the application had not progressed.",
          unresolvedQuestion: "Why has the application not moved after I uploaded other documents?",
          promisedAction: "Specialist callback requested.",
          occurredAt: "2026-07-26T11:00:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-2002",
        },
      ],
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
    },
    resetConfiguration,
    eventPayload: {
      eventType: "DOCUMENT_STATUS_CHANGED",
      sourceSystem: "MOCK_DOCUMENT_PORTAL",
      sourceRecordId: "DOC-EXT-1001-REVIEWED",
      applicationId: "APP-INTEGRATION-DEMO-001",
      payload: {
        documentType: "Payout statement",
        documentName: "Current lender payout statement",
        newStatus: "Reviewed",
      },
    },
  },
  {
    scenarioId: "income-evidence-partial",
    applicationId: "APP-INTEGRATION-DEMO-002",
    customerName: "Priya and Arun Mehta",
    title: "Income evidence partially resolved",
    description: "One blocker document is reviewed, but bonus-income evidence remains open.",
    sourceSystem: "MOCK_DOCUMENT_PORTAL",
    eventType: "DOCUMENT_STATUS_CHANGED",
    expectedOutcomeType: "partial-progress",
    initialState: {
      application: {
        id: "APP-INTEGRATION-DEMO-002",
        customerName: "Priya and Arun Mehta",
        lifecycleStage: "Evidence and verification",
        operationalStatus: "Customer action required",
        readinessScore: 42,
        frictionScore: 68,
        operatingQueue: "Documents pending",
        primaryBlocker: "Income evidence incomplete",
        ownerTeam: "Home buyer pod",
        daysInStatus: 4,
        valuationStatus: "Reviewed",
        updatedAt: baselineDate,
      },
      documents: [
        {
          id: "DOC-INTEGRATION-002A",
          applicationId: "APP-INTEGRATION-DEMO-002",
          documentType: "Latest payslips",
          documentName: "Latest payslips",
          status: "Missing",
          required: true,
          blocker: true,
          sourceSystem: "MOCK_DOCUMENT_PORTAL",
          sourceRecordId: "DOC-EXT-2001",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
        {
          id: "DOC-INTEGRATION-002B",
          applicationId: "APP-INTEGRATION-DEMO-002",
          documentType: "Bonus income evidence",
          documentName: "Bonus income evidence",
          status: "Missing",
          required: true,
          blocker: true,
          sourceSystem: "MOCK_DOCUMENT_PORTAL",
          sourceRecordId: "DOC-EXT-2002",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
      ],
      interactions: [
        {
          id: "CRM-INTEGRATION-003",
          applicationId: "APP-INTEGRATION-DEMO-002",
          channel: "Email",
          interactionType: "Customer question",
          summary: "Customers asked why bonus evidence is needed as well as payslips.",
          unresolvedQuestion: "Do both applicants need to upload bonus evidence?",
          promisedAction: "Clarify income evidence requirements.",
          occurredAt: "2026-07-25T10:15:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-2003",
        },
      ],
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
    },
    resetConfiguration,
    eventPayload: {
      eventType: "DOCUMENT_STATUS_CHANGED",
      sourceSystem: "MOCK_DOCUMENT_PORTAL",
      sourceRecordId: "DOC-EXT-2001-REVIEWED",
      applicationId: "APP-INTEGRATION-DEMO-002",
      payload: {
        documentType: "Latest payslips",
        documentName: "Latest payslips",
        newStatus: "Reviewed",
      },
    },
  },
  {
    scenarioId: "valuation-completed",
    applicationId: "APP-INTEGRATION-DEMO-003",
    customerName: "Emily Carter",
    title: "Valuation completed",
    description: "A third-party valuation returns reviewed and the file becomes ready for lending review.",
    sourceSystem: "MOCK_VALUATION_PROVIDER",
    eventType: "VALUATION_COMPLETED",
    expectedOutcomeType: "third-party-completed",
    initialState: {
      application: {
        id: "APP-INTEGRATION-DEMO-003",
        customerName: "Emily Carter",
        lifecycleStage: "Evidence and verification",
        operationalStatus: "Third-party action required",
        readinessScore: 66,
        frictionScore: 45,
        operatingQueue: "Valuation pending",
        primaryBlocker: "Valuation outcome pending",
        ownerTeam: "Home buyer pod",
        daysInStatus: 3,
        valuationStatus: "Pending",
        updatedAt: baselineDate,
      },
      documents: [
        {
          id: "DOC-INTEGRATION-003",
          applicationId: "APP-INTEGRATION-DEMO-003",
          documentType: "Valuation outcome",
          documentName: "Valuation outcome",
          status: "Required",
          required: true,
          blocker: false,
          sourceSystem: "MOCK_VALUATION_PROVIDER",
          sourceRecordId: "VAL-EXT-3001",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
      ],
      interactions: [
        {
          id: "CRM-INTEGRATION-004",
          applicationId: "APP-INTEGRATION-DEMO-003",
          channel: "Web chat",
          interactionType: "Status question",
          summary: "Customer asked when the valuation would be returned.",
          unresolvedQuestion: "Has the valuer sent the outcome yet?",
          promisedAction: "Notify customer when valuation is complete.",
          occurredAt: "2026-07-26T08:45:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-3001",
        },
      ],
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
    },
    resetConfiguration,
    eventPayload: {
      eventType: "VALUATION_COMPLETED",
      sourceSystem: "MOCK_VALUATION_PROVIDER",
      sourceRecordId: "VAL-EXT-3001-REVIEWED",
      applicationId: "APP-INTEGRATION-DEMO-003",
      payload: {
        valuationStatus: "Reviewed",
        estimatedPropertyValue: 775000,
      },
    },
  },
  {
    scenarioId: "repeat-contact-escalated",
    applicationId: "APP-INTEGRATION-DEMO-004",
    customerName: "Daniel Brooks",
    title: "Repeat contact escalated",
    description: "A new CRM interaction raises friction and moves the file to human intervention today.",
    sourceSystem: "MOCK_CRM",
    eventType: "CRM_INTERACTION_ADDED",
    expectedOutcomeType: "friction-escalated",
    initialState: {
      application: {
        id: "APP-INTEGRATION-DEMO-004",
        customerName: "Daniel Brooks",
        lifecycleStage: "Evidence and verification",
        operationalStatus: "Customer action required",
        readinessScore: 72,
        frictionScore: 48,
        operatingQueue: "Documents pending",
        primaryBlocker: "Rental income evidence incomplete",
        ownerTeam: "Investor servicing pod",
        daysInStatus: 5,
        valuationStatus: "Reviewed",
        updatedAt: baselineDate,
      },
      documents: [
        {
          id: "DOC-INTEGRATION-004A",
          applicationId: "APP-INTEGRATION-DEMO-004",
          documentType: "Rental income statement",
          documentName: "Rental income statement",
          status: "Missing",
          required: true,
          blocker: true,
          sourceSystem: "MOCK_DOCUMENT_PORTAL",
          sourceRecordId: "DOC-EXT-4001",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
        {
          id: "DOC-INTEGRATION-004B",
          applicationId: "APP-INTEGRATION-DEMO-004",
          documentType: "Lease agreement",
          documentName: "Current lease agreement",
          status: "Missing",
          required: true,
          blocker: true,
          sourceSystem: "MOCK_DOCUMENT_PORTAL",
          sourceRecordId: "DOC-EXT-4002",
          receivedAt: null,
          reviewedAt: null,
          updatedAt: baselineDate,
        },
      ],
      interactions: [
        {
          id: "CRM-INTEGRATION-005",
          applicationId: "APP-INTEGRATION-DEMO-004",
          channel: "Web chat",
          interactionType: "Customer question",
          summary: "Customer asked why rental evidence was required for the investment property.",
          unresolvedQuestion: "What rental documents prove the income for this loan?",
          promisedAction: "Send rental evidence checklist.",
          occurredAt: "2026-07-24T13:00:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-4001",
        },
        {
          id: "CRM-INTEGRATION-006",
          applicationId: "APP-INTEGRATION-DEMO-004",
          channel: "Email",
          interactionType: "Repeat contact",
          summary: "Customer followed up because the document request still felt unclear.",
          unresolvedQuestion: "Can a lease agreement replace the rental statement?",
          promisedAction: "Ask customer operations to confirm acceptable evidence.",
          occurredAt: "2026-07-26T15:20:00.000Z",
          sourceSystem: "MOCK_CRM",
          sourceRecordId: "CRM-EXT-4002",
        },
      ],
      sourceEvents: [],
      policyEvaluations: [],
      decisionTraces: [],
      auditEvents: [],
    },
    resetConfiguration,
    eventPayload: {
      eventType: "CRM_INTERACTION_ADDED",
      sourceSystem: "MOCK_CRM",
      sourceRecordId: "CRM-EXT-4003",
      applicationId: "APP-INTEGRATION-DEMO-004",
      payload: {
        channel: "Phone",
        interactionType: "Repeat contact",
        summary: "Customer called again because acceptable rental-income evidence remains unclear.",
        unresolvedQuestion: "Which rental documents are acceptable?",
        promisedAction: "Specialist callback",
      },
    },
  },
];

export function getIntegrationDemoScenario(id: string) {
  return integrationDemoScenarios.find(
    (scenario) => scenario.scenarioId === id || scenario.applicationId === id,
  );
}

export function createIntegratedDemoSeed(
  idOrNow: string = integratedDemoApplicationIds[0],
  now = new Date().toISOString(),
) {
  const matchedScenario = getIntegrationDemoScenario(idOrNow);
  const firstScenario = getIntegrationDemoScenario(integratedDemoApplicationIds[0]);
  const dateLikeInput = /^\d{4}-\d{2}-\d{2}/.test(idOrNow);
  const scenario = matchedScenario ?? (dateLikeInput ? firstScenario : undefined);
  const timestampInput = matchedScenario ? now : idOrNow;

  if (!scenario) {
    throw new Error(`Integration demo scenario ${idOrNow} was not found.`);
  }

  const seed = cloneSnapshot(scenario.initialState);
  const timestamp = sourceEventDate(timestampInput);

  seed.application.updatedAt = timestamp;
  seed.documents = seed.documents.map((document) => ({
    ...document,
    updatedAt: timestamp,
  }));

  return seed;
}

export function createIntegratedDemoSeeds(now = new Date().toISOString()) {
  return integrationDemoScenarios.map((scenario) =>
    createIntegratedDemoSeed(scenario.applicationId, now),
  );
}

export function buildScenarioEvent(
  id: string,
  eventTimestamp = new Date().toISOString(),
): IntegrationEventInput {
  const scenario = getIntegrationDemoScenario(id);

  if (!scenario) {
    throw new Error(`Integration demo scenario ${id} was not found.`);
  }

  return {
    ...scenario.eventPayload,
    eventTimestamp,
  };
}
