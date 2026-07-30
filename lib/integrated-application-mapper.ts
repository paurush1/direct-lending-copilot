import type {
  ApplicationStage,
  BaseApplication,
  CustomerProfile,
  DocumentChecklistItem,
  IntegratedApplicationMetadata,
  JourneyEvent,
  LoanRequest,
  SourceSignal,
  SupportNote,
} from "@/lib/types";
import { getIntegrationDemoScenario } from "@/lib/server/integrations/scenarios";
import type { IntegratedApplicationSnapshot } from "@/lib/server/integrations/types";

interface ScenarioPresentationProfile {
  customerProfile: CustomerProfile;
  loanRequest: Omit<LoanRequest, "valuationStatus" | "applicationOwnerTeam">;
  createdAt: string;
  submittedAt: string;
  supportTheme: string;
  cxThemes: string[];
}

function presentationProfileFor(snapshot: IntegratedApplicationSnapshot): ScenarioPresentationProfile {
  const scenario = getIntegrationDemoScenario(snapshot.application.id);

  if (scenario?.scenarioId === "income-evidence-partial") {
    return {
      customerProfile: {
        customerName: snapshot.application.customerName,
        applicantType: "Joint",
        existingCustomerStatus: "New to lender",
        contactPreference: "Email",
        employmentType: "Mixed household",
        incomeType: "Salary + bonus",
        customerSegment: "First-home buyer",
        loanPurpose: "Purchase",
        keyCustomerGoal: "Complete purchase evidence without repeated document loops.",
        keyCustomerConcern: "Unsure which income evidence is still needed.",
        preferredSupportChannel: "Email",
        sentimentNote: "Cooperative but confused by income evidence requirements.",
      },
      loanRequest: {
        loanPurpose: "Purchase",
        requestedAmount: 620000,
        estimatedPropertyValue: 820000,
        estimatedLvr: 76,
        repaymentType: "Principal and interest",
        occupancyType: "Owner occupied",
        settlementUrgency: "Contract date approaching",
        statedRepaymentSource: "Salary and bonus income",
      },
      createdAt: "2026-07-19",
      submittedAt: "2026-07-21",
      supportTheme: "Income evidence clarity",
      cxThemes: ["Income evidence clarity", "Document upload guidance", "Joint applicant coordination"],
    };
  }

  if (scenario?.scenarioId === "valuation-completed") {
    return {
      customerProfile: {
        customerName: snapshot.application.customerName,
        applicantType: "Single",
        existingCustomerStatus: "New to lender",
        contactPreference: "Web chat",
        employmentType: "Permanent full-time",
        incomeType: "Salary",
        customerSegment: "Direct owner-occupied",
        loanPurpose: "Purchase",
        keyCustomerGoal: "Understand when the purchase file can move past valuation.",
        keyCustomerConcern: "Waiting for the valuation outcome and next step.",
        preferredSupportChannel: "Web chat",
        sentimentNote: "Calm but waiting on third-party timing.",
      },
      loanRequest: {
        loanPurpose: "Purchase",
        requestedAmount: 590000,
        estimatedPropertyValue: 775000,
        estimatedLvr: 76,
        repaymentType: "Principal and interest",
        occupancyType: "Owner occupied",
        settlementUrgency: "Standard purchase timing",
        statedRepaymentSource: "Salary",
      },
      createdAt: "2026-07-20",
      submittedAt: "2026-07-22",
      supportTheme: "Valuation timing clarity",
      cxThemes: ["Valuation timing clarity", "Third-party dependency", "Review handoff readiness"],
    };
  }

  if (scenario?.scenarioId === "repeat-contact-escalated") {
    return {
      customerProfile: {
        customerName: snapshot.application.customerName,
        applicantType: "Single",
        existingCustomerStatus: "Existing customer",
        contactPreference: "Phone",
        employmentType: "Mixed household",
        incomeType: "Salary + rental income",
        customerSegment: "Investor",
        loanPurpose: "Investment refinance",
        keyCustomerGoal: "Complete an investment refinance without further evidence confusion.",
        keyCustomerConcern: "Needs a precise rental-income evidence request.",
        preferredSupportChannel: "Phone callback",
        sentimentNote: "Engaged but increasingly frustrated by repeated clarification loops.",
      },
      loanRequest: {
        loanPurpose: "Investment refinance",
        requestedAmount: 760000,
        estimatedPropertyValue: 1120000,
        estimatedLvr: 68,
        repaymentType: "Principal and interest",
        occupancyType: "Investment",
        refinanceLender: "Current lender",
        settlementUrgency: "Refinance retention timing",
        statedRepaymentSource: "Salary and rental income",
      },
      createdAt: "2026-07-17",
      submittedAt: "2026-07-20",
      supportTheme: "Rental income evidence clarity",
      cxThemes: ["Rental income evidence clarity", "Repeat contact", "Customer operations escalation"],
    };
  }

  return {
    customerProfile: {
      customerName: snapshot.application.customerName,
      applicantType: "Single",
      existingCustomerStatus: "Existing customer",
      contactPreference: "Phone",
      employmentType: "Permanent full-time",
      incomeType: "Salary",
      customerSegment: "Refinance retention",
      loanPurpose: "Refinance",
      keyCustomerGoal: "Complete refinance without avoidable delays.",
      keyCustomerConcern: "Needs clarity on payout statement requirements and lending-review timing.",
      preferredSupportChannel: "Phone callback",
      sentimentNote: "Concerned but still engaged.",
    },
    loanRequest: {
      loanPurpose: "Refinance",
      requestedAmount: 720000,
      estimatedPropertyValue: 1060000,
      estimatedLvr: 68,
      repaymentType: "Principal and interest",
      occupancyType: "Owner occupied",
      refinanceLender: "Current lender",
      settlementUrgency: "Standard refinance timing",
      statedRepaymentSource: "Salary",
    },
    createdAt: "2026-07-18",
    submittedAt: "2026-07-20",
    supportTheme: "Document readiness clarity",
    cxThemes: ["Document readiness clarity", "Refinance payout statement", "Customer callback need"],
  };
}

function stageFromSnapshot(snapshot: IntegratedApplicationSnapshot): ApplicationStage {
  if (snapshot.application.operationalStatus === "Ready for review") {
    return "Assessment ready";
  }

  if (snapshot.application.operatingQueue === "Ready for lending review") {
    return "Assessment ready";
  }

  if (snapshot.application.operatingQueue === "Settlement preparation") {
    return "Settlement preparation";
  }

  return "Documents pending";
}

function documentGuidance(document: IntegratedApplicationSnapshot["documents"][number]) {
  if (document.status === "Reviewed") {
    return "Evidence has been reviewed. Human review can confirm the handoff pack.";
  }

  return `Customer team should help the customer provide ${document.documentName.toLowerCase()}.`;
}

function mapDocuments(snapshot: IntegratedApplicationSnapshot): DocumentChecklistItem[] {
  return snapshot.documents.map((document) => ({
    id: document.id,
    type: document.documentType as DocumentChecklistItem["type"],
    name: document.documentName,
    status: document.status,
    required: document.required,
    blocker: document.blocker,
    customerGuidanceNote: documentGuidance(document),
    sourceEvidenceNote: `${document.sourceSystem ?? "Source system"} / ${document.sourceRecordId ?? "Source record"}`,
    lastRequestedDate: "2026-07-22",
    receivedDate: document.receivedAt ?? undefined,
    reviewedDate: document.reviewedAt ?? undefined,
  }));
}

function mapSupportNotes(snapshot: IntegratedApplicationSnapshot): SupportNote[] {
  const profile = presentationProfileFor(snapshot);

  return snapshot.interactions.map((interaction) => ({
    id: interaction.id,
    date: interaction.occurredAt,
    noteType: interaction.channel === "Phone" ? "Customer call" : interaction.channel === "Email" ? "Email" : "Web chat",
    channel: interaction.channel ?? "Customer operations",
    summary: interaction.summary ?? "Customer interaction captured from integrated source.",
    customerConcern:
      interaction.unresolvedQuestion ??
      "Customer wants clarity on the next operational step.",
    promisedAction: interaction.promisedAction ?? "Customer team to confirm next step.",
    followUpRequired: Boolean(interaction.unresolvedQuestion),
    frictionLevel: Boolean(interaction.unresolvedQuestion) ? "High" : "Moderate",
    linkedStage: stageFromSnapshot(snapshot),
    cxTheme: profile.supportTheme,
    unresolvedQuestion: interaction.unresolvedQuestion ?? undefined,
    escalationCandidate: Boolean(interaction.unresolvedQuestion),
  }));
}

function mapSourceSignals(snapshot: IntegratedApplicationSnapshot): SourceSignal[] {
  const { application } = snapshot;
  const latestEvent = snapshot.sourceEvents[0];

  return [
    {
      id: `${application.id}-integrated-signal-stage`,
      sourceSystem: "Mock LOS",
      sourceRecordId: `LOS-${application.id}`,
      sourceEventId: latestEvent?.id,
      field: "operationalStatus",
      value: application.operationalStatus,
      capturedAt: application.updatedAt,
      ingestedAt: application.updatedAt,
      dataClassification: "Customer operations",
      isSynthetic: true,
    },
    {
      id: `${application.id}-integrated-signal-docs`,
      sourceSystem: "Mock document portal",
      sourceRecordId: snapshot.documents[0]?.sourceRecordId ?? `DOC-${application.id}`,
      sourceEventId: latestEvent?.id,
      field: "documentStatus",
      value: snapshot.documents.map((document) => `${document.documentName}: ${document.status}`).join("; "),
      capturedAt: snapshot.documents[0]?.updatedAt ?? application.updatedAt,
      ingestedAt: application.updatedAt,
      dataClassification: "Document metadata",
      isSynthetic: true,
    },
    {
      id: `${application.id}-integrated-signal-support`,
      sourceSystem: "Mock CRM",
      sourceRecordId: snapshot.interactions[0]?.sourceRecordId ?? `CRM-${application.id}`,
      field: "customerInteractions",
      value: `${snapshot.interactions.length} interaction(s), ${
        snapshot.interactions.filter((interaction) => interaction.unresolvedQuestion).length
      } unresolved question(s)`,
      capturedAt: snapshot.interactions[0]?.occurredAt ?? application.updatedAt,
      ingestedAt: application.updatedAt,
      dataClassification: "Support interaction",
      isSynthetic: true,
    },
    {
      id: `${application.id}-integrated-signal-valuation`,
      sourceSystem: "Mock valuation provider",
      sourceRecordId: snapshot.documents.find((document) =>
        document.documentType.toLowerCase().includes("valuation"),
      )?.sourceRecordId ?? `VAL-${application.id}`,
      sourceEventId: latestEvent?.id,
      field: "valuationStatus",
      value: application.valuationStatus ?? "Not captured",
      capturedAt: application.updatedAt,
      ingestedAt: application.updatedAt,
      dataClassification: "Customer operations",
      isSynthetic: true,
    },
  ];
}

function mapJourney(snapshot: IntegratedApplicationSnapshot): JourneyEvent[] {
  const stage = stageFromSnapshot(snapshot);
  const latestTrace = snapshot.decisionTraces[0];

  return [
    {
      id: `${snapshot.application.id}-journey-created`,
      date: "2026-07-18",
      type: "stage",
      title: "Application moved into evidence and verification",
      detail: "Direct digital application requires customer team support to complete evidence before lending review.",
      stage,
    },
    {
      id: `${snapshot.application.id}-journey-doc`,
      date: snapshot.documents[0]?.updatedAt ?? snapshot.application.updatedAt,
      type: "document",
      title: `${snapshot.documents[0]?.documentName ?? "Document"} is ${snapshot.documents[0]?.status ?? "captured"}`,
      detail:
        latestTrace?.recommendedAction ??
        "Document state is being monitored by deterministic readiness rules.",
      stage,
    },
  ];
}

function mapIntegratedMetadata(snapshot: IntegratedApplicationSnapshot): IntegratedApplicationMetadata {
  return {
    sourceEvents: snapshot.sourceEvents,
    policyEvaluations: snapshot.policyEvaluations,
    decisionTraces: snapshot.decisionTraces.map((trace) => ({
      ...trace,
      previousState: { ...trace.previousState },
      newState: { ...trace.newState },
    })),
    auditEvents: snapshot.auditEvents,
    lastSyncedAt: new Date().toISOString(),
  };
}

export function mapIntegratedSnapshotToApplication(
  snapshot: IntegratedApplicationSnapshot,
): BaseApplication {
  const { application } = snapshot;
  const stage = stageFromSnapshot(snapshot);
  const profile = presentationProfileFor(snapshot);
  const missingDocuments = snapshot.documents
    .filter((document) => document.required && document.blocker && document.status !== "Reviewed")
    .map((document) => document.documentType);
  const primaryBlocker =
    application.primaryBlocker ??
    (missingDocuments.length > 0 ? `${missingDocuments[0]} missing` : "Ready for lending review");
  const lastCustomerActivityDate =
    (snapshot.sourceEvents[0]?.eventTimestamp ?? "2026-07-26").slice(0, 10);

  return {
    id: application.id,
    customerProfile: profile.customerProfile,
    loanRequest: {
      ...profile.loanRequest,
      valuationStatus:
        application.valuationStatus === "Reviewed"
          ? "Reviewed"
          : application.valuationStatus === "Received"
            ? "Received"
            : application.valuationStatus === "Booked"
              ? "Booked"
              : "Pending",
      applicationOwnerTeam: application.ownerTeam ?? "Refinance pod",
    },
    stage,
    lifecycleStage: application.lifecycleStage,
    operationalStatus: application.operationalStatus,
    currentBlocker: primaryBlocker,
    createdAt: profile.createdAt,
    eventTimestamps: {
      applicationStartedAt: profile.createdAt,
      submittedAt: profile.submittedAt,
      evidenceCompleteAt:
        application.operatingQueue === "Ready for lending review" ? application.updatedAt : undefined,
      reviewReadyAt:
        application.operatingQueue === "Ready for lending review" ? application.updatedAt : undefined,
    },
    daysInCurrentStage: application.daysInStatus,
    ownerTeam: application.ownerTeam ?? "Refinance pod",
    lastCustomerActivityDate,
    contactCount: snapshot.interactions.length,
    valuationStatus:
      application.valuationStatus === "Reviewed"
        ? "Reviewed"
        : application.valuationStatus === "Received"
          ? "Received"
          : application.valuationStatus === "Booked"
            ? "Booked"
            : "Pending",
    customerConcern:
      snapshot.interactions.find((interaction) => interaction.unresolvedQuestion)?.unresolvedQuestion ??
      "Customer needs clarity on the next operational step.",
    primaryBlocker,
    supportTheme: profile.supportTheme,
    slaStatus: application.daysInStatus > 5 ? "Breached" : application.daysInStatus > 3 ? "Watch" : "On track",
    missingDocuments,
    journey: mapJourney(snapshot),
    documents: mapDocuments(snapshot),
    supportNotes: mapSupportNotes(snapshot),
    cxThemes: profile.cxThemes,
    stageNotes: [
      "Integrated demo record from the mock document portal and CRM slice.",
      `Persisted operating queue: ${application.operatingQueue}.`,
    ],
    sourceTag: "Synthetic demo data",
    sourceSignals: mapSourceSignals(snapshot),
    auditEvents: snapshot.auditEvents.map((event) => ({
      id: event.id,
      timestamp: event.createdAt,
      actor: "System",
      action: event.eventType,
      summary: event.description,
      sourceSignalIds: event.sourceEventId ? [event.sourceEventId] : [],
    })),
    integratedMetadata: mapIntegratedMetadata(snapshot),
    persistedOperatingState: {
      readinessScore: application.readinessScore,
      frictionScore: application.frictionScore,
      operatingQueue: application.operatingQueue,
      recommendedAction: snapshot.decisionTraces[0]?.recommendedAction ?? undefined,
    },
  };
}
