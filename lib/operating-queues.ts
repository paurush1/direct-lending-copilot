import type { ApplicationWorkspace, SavedView } from "@/lib/types";

export interface OperatingQueueDefinition extends SavedView {
  shortDescription: string;
}

export interface OperatingQueueSummary extends OperatingQueueDefinition {
  count: number;
  href: string;
}

export const operatingQueues: OperatingQueueDefinition[] = [
  {
    key: "All active applications",
    label: "All active applications",
    description: "All files except settled applications.",
    shortDescription: "Active files",
  },
  {
    key: "High abandonment risk",
    label: "High abandonment risk",
    description: "Applications with high or abandonment-risk friction.",
    shortDescription: "High risk",
  },
  {
    key: "Documents pending",
    label: "Documents pending",
    description: "Files still held back by missing documents.",
    shortDescription: "Evidence gaps",
  },
  {
    key: "Customer action required",
    label: "Customer action required",
    description: "Applications waiting on a customer step.",
    shortDescription: "Waiting on customer",
  },
  {
    key: "Valuation stuck",
    label: "Valuation stuck",
    description: "Files held up by valuation timing or outcome.",
    shortDescription: "Property step blocked",
  },
  {
    key: "Ready for lending review",
    label: "Ready for lending review",
    description: "Files closest to handoff readiness.",
    shortDescription: "Near handoff",
  },
  {
    key: "Dormant applications",
    label: "Dormant applications",
    description: "Applications needing rescue or reactivation.",
    shortDescription: "Gone quiet",
  },
  {
    key: "Follow-up drafts ready",
    label: "Follow-up drafts ready",
    description: "Applications with a specific customer draft ready.",
    shortDescription: "Drafts ready",
  },
  {
    key: "Rescue now",
    label: "Rescue now",
    description: "Applications needing intervention now.",
    shortDescription: "Act today",
  },
  {
    key: "SLA breached",
    label: "SLA breached",
    description: "Applications beyond stage SLA thresholds.",
    shortDescription: "Past threshold",
  },
  {
    key: "Settlement preparation",
    label: "Settlement preparation",
    description: "Applications in or close to settlement prep.",
    shortDescription: "Late-stage files",
  },
] as const;

function getOperatingQueue(application: ApplicationWorkspace) {
  return application.decisionTrace.calculatedResult.operatingQueue;
}

export function filterApplicationsForQueue<T extends ApplicationWorkspace>(
  applications: T[],
  queueKey: string,
) {
  switch (queueKey) {
    case "All active applications":
      return applications.filter((application) => application.lifecycleStage !== "Settled");
    case "High abandonment risk":
      return applications.filter(
        (application) =>
          application.friction.label === "High friction" ||
          application.friction.label === "At risk of abandonment",
      );
    case "Rescue now":
      return applications.filter(
        (application) => getOperatingQueue(application) === "Rescue now",
      );
    case "Documents pending":
      return applications.filter((application) => application.missingDocuments.length > 0);
    case "Customer action required":
      return applications.filter(
        (application) => application.operationalStatus === "Customer action required",
      );
    case "Valuation stuck":
      return applications.filter(
        (application) =>
          application.stage === "Valuation pending" ||
          application.operationalStatus === "Third-party action required" ||
          application.missingDocuments.includes("Valuation outcome"),
      );
    case "Ready for lending review":
      return applications.filter(
        (application) =>
          getOperatingQueue(application) === "Ready for lending review" ||
          application.readiness.label === "Lending review ready" ||
          application.operationalStatus === "Ready for review",
      );
    case "Dormant applications":
      return applications.filter((application) => application.operationalStatus === "Dormant");
    case "Follow-up drafts ready":
      return applications.filter((application) => Boolean(application.followUpDraft.body));
    case "SLA breached":
      return applications.filter((application) => application.slaStatus === "Breached");
    case "Settlement preparation":
      return applications.filter(
        (application) =>
          application.stage === "Settlement preparation" ||
          application.lifecycleStage === "Settlement" ||
          application.readiness.label === "Settlement prep ready",
      );
    default:
      return applications;
  }
}

export function getOperatingQueueSummaries(
  applications: ApplicationWorkspace[],
): OperatingQueueSummary[] {
  return operatingQueues.map((queue) => ({
    ...queue,
    count: filterApplicationsForQueue(applications, queue.key).length,
    href: `/applications?view=${encodeURIComponent(queue.key)}`,
  }));
}
