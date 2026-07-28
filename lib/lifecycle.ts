import {
  lifecycleStages,
  type ApplicationStage,
  type BaseApplication,
  type LifecycleStage,
  type OperationalStatus,
  type SourceSignal,
} from "@/lib/types";
import { addDays, subtractDays } from "@/lib/utils";

const lifecycleRank = new Map<LifecycleStage, number>(
  lifecycleStages.map((stage, index) => [stage, index]),
);

export function getLifecycleRank(stage: LifecycleStage) {
  return lifecycleRank.get(stage) ?? 0;
}

export function mapLegacyStageToLifecycle(stage: ApplicationStage): LifecycleStage {
  switch (stage) {
    case "Started":
      return "Application started";
    case "In progress":
      return "Submitted";
    case "Documents pending":
    case "Customer action required":
    case "Valuation pending":
    case "Dormant / abandoned":
      return "Evidence and verification";
    case "Assessment ready":
      return "Ready for lending review";
    case "Lending specialist review":
      return "Lending review and conditions";
    case "Settlement preparation":
      return "Settlement";
    case "Settled":
      return "Settled";
  }
}

export function deriveOperationalStatus(application: Pick<
  BaseApplication,
  "stage" | "missingDocuments" | "slaStatus" | "loanRequest"
>): OperationalStatus {
  if (application.stage === "Dormant / abandoned") {
    return "Dormant";
  }

  if (application.slaStatus === "Breached") {
    return "SLA breached";
  }

  if (
    application.stage === "Valuation pending" ||
    application.loanRequest.valuationStatus === "Pending" ||
    application.missingDocuments.some((document) =>
      ["Valuation outcome", "Rates notice", "Contract of sale"].includes(document),
    )
  ) {
    return "Third-party action required";
  }

  if (
    application.stage === "Assessment ready" ||
    application.stage === "Lending specialist review" ||
    application.missingDocuments.length === 0
  ) {
    return "Ready for review";
  }

  if (
    application.stage === "Customer action required" ||
    application.stage === "Documents pending" ||
    application.missingDocuments.length > 0
  ) {
    return "Customer action required";
  }

  if (application.stage === "Settlement preparation") {
    return "Lender action required";
  }

  return "On track";
}

function hasLifecycleReached(current: LifecycleStage, target: LifecycleStage) {
  return getLifecycleRank(current) >= getLifecycleRank(target);
}

export function deriveEventTimestamps(application: Pick<
  BaseApplication,
  "createdAt" | "lastCustomerActivityDate" | "stage" | "daysInCurrentStage"
>) {
  const lifecycleStage = mapLegacyStageToLifecycle(application.stage);
  const applicationStartedAt = application.createdAt;
  const submittedAt = hasLifecycleReached(lifecycleStage, "Submitted")
    ? addDays(applicationStartedAt, 2)
    : undefined;
  const evidenceCompleteAt = hasLifecycleReached(lifecycleStage, "Ready for lending review")
    ? subtractDays(application.lastCustomerActivityDate, 2)
    : undefined;
  const reviewReadyAt = hasLifecycleReached(lifecycleStage, "Ready for lending review")
    ? subtractDays(application.lastCustomerActivityDate, 1)
    : undefined;
  const offerIssuedAt = hasLifecycleReached(lifecycleStage, "Settlement")
    ? subtractDays(application.lastCustomerActivityDate, 1)
    : undefined;
  const settlementReadyAt = hasLifecycleReached(lifecycleStage, "Settlement")
    ? application.lastCustomerActivityDate
    : undefined;
  const settledAt = lifecycleStage === "Settled" ? application.lastCustomerActivityDate : undefined;

  return {
    applicationStartedAt,
    submittedAt,
    evidenceCompleteAt,
    reviewReadyAt,
    offerIssuedAt,
    settlementReadyAt,
    settledAt,
    withdrawnAt: undefined,
  };
}

export function buildSourceSignals(application: BaseApplication): SourceSignal[] {
  const baseCapturedAt = application.lastCustomerActivityDate;
  const isSynthetic = application.sourceTag !== undefined;

  return [
    {
      id: `${application.id}-signal-stage`,
      sourceSystem: application.sourceTag === "Manual entry" ? "Manual import" : "Mock LOS",
      sourceRecordId: `LOS-${application.id}`,
      sourceEventId: `${application.id}-journey-current`,
      field: "lifecycleStage",
      value: application.lifecycleStage,
      capturedAt: baseCapturedAt,
      ingestedAt: baseCapturedAt,
      dataClassification: "Customer operations",
      isSynthetic,
    },
    {
      id: `${application.id}-signal-docs`,
      sourceSystem: "Mock document portal",
      sourceRecordId: `DOC-${application.id}`,
      field: "missingDocuments",
      value: application.missingDocuments.join(", ") || "None",
      capturedAt: baseCapturedAt,
      ingestedAt: baseCapturedAt,
      dataClassification: "Document metadata",
      isSynthetic,
    },
    {
      id: `${application.id}-signal-support`,
      sourceSystem: "Mock support desk",
      sourceRecordId: `CRM-${application.id}`,
      field: "latestCustomerConcern",
      value: application.customerConcern,
      capturedAt: application.lastCustomerActivityDate,
      ingestedAt: application.lastCustomerActivityDate,
      dataClassification: "Support interaction",
      isSynthetic,
    },
    {
      id: `${application.id}-signal-lvr`,
      sourceSystem: "Mock LOS",
      sourceRecordId: `LOS-${application.id}`,
      field: "estimatedLvr",
      value: `${application.loanRequest.estimatedLvr}%`,
      capturedAt: application.createdAt,
      ingestedAt: application.createdAt,
      dataClassification: "Customer operations",
      isSynthetic,
    },
  ];
}

export function normalizeLifecycleApplication(application: BaseApplication): BaseApplication {
  const lifecycleStage = application.lifecycleStage ?? mapLegacyStageToLifecycle(application.stage);
  const currentBlocker = application.currentBlocker ?? application.primaryBlocker;
  const eventTimestamps = application.eventTimestamps ?? deriveEventTimestamps(application);
  const operationalStatus =
    application.operationalStatus ??
    deriveOperationalStatus({
      stage: application.stage,
      missingDocuments: application.missingDocuments,
      slaStatus: application.slaStatus,
      loanRequest: application.loanRequest,
    });

  const normalised = {
    ...application,
    lifecycleStage,
    operationalStatus,
    currentBlocker,
    eventTimestamps,
    sourceSignals: application.sourceSignals ?? [],
    auditEvents: application.auditEvents ?? [],
  };

  return {
    ...normalised,
    sourceSignals:
      normalised.sourceSignals.length > 0 ? normalised.sourceSignals : buildSourceSignals(normalised),
    auditEvents:
      normalised.auditEvents.length > 0
        ? normalised.auditEvents
        : [
            {
              id: `${normalised.id}-audit-priority`,
              timestamp: normalised.lastCustomerActivityDate,
              actor: "System",
              action: "Generated prioritisation trace",
              summary:
                "Synthetic source signals were normalised, scored, and prepared as a draft recommendation for human review.",
              sourceSignalIds: [
                `${normalised.id}-signal-stage`,
                `${normalised.id}-signal-docs`,
                `${normalised.id}-signal-support`,
              ],
            },
          ],
  };
}
