import type {
  ApplicationWorkspace,
  CohortInsight,
  DrillDownItem,
  InsightSnapshot,
  MetricCardDefinition,
  QueueItem,
  Recommendation,
  StageStats,
} from "@/lib/types";
import { buildFrictionReasonInsights } from "@/lib/friction";
import { applicationStages } from "@/lib/types";
import { average, countBy, median, percentile, unique } from "@/lib/utils";

function buildHref(view: string) {
  return `/applications?view=${encodeURIComponent(view)}`;
}

function topCounts(values: string[], hrefPrefix: string, limit = 6): DrillDownItem[] {
  const counts = countBy(values, (value) => value);

  return Object.entries(counts)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      href: `${hrefPrefix}${encodeURIComponent(label)}`,
    }));
}

export function getOverviewMetrics(applications: ApplicationWorkspace[]): MetricCardDefinition[] {
  const active = applications.filter((application) => application.stage !== "Settled");
  const highRisk = applications.filter(
    (application) =>
      application.friction.label === "High friction" ||
      application.friction.label === "At risk of abandonment",
  );
  const ready = applications.filter(
    (application) =>
      application.readiness.label === "Lending review ready" ||
      application.readiness.label === "Settlement prep ready",
  );
  const gaps = applications.reduce(
    (sum, application) => sum + application.missingDocuments.length,
    0,
  );
  const slaBreaches = applications.filter(
    (application) => application.slaStatus === "Breached",
  ).length;
  const followUps = applications.filter(
    (application) => Boolean(application.followUpDraft.body),
  ).length;

  return [
    {
      key: "applications-in-progress",
      title: "Applications in progress",
      value: `${active.length}`,
      description: "All active direct-lending files currently in the operating workflow.",
      formula: "Applications not yet settled.",
      href: buildHref("All active applications"),
    },
    {
      key: "high-abandonment-risk",
      title: "High abandonment risk",
      value: `${highRisk.length}`,
      description: "Files showing high friction or clear abandonment risk signals.",
      formula: "Friction label is High friction or At risk of abandonment.",
      href: buildHref("High abandonment risk"),
    },
    {
      key: "document-gaps",
      title: "Document gaps open",
      value: `${gaps}`,
      description: "Open blocker documents across the current portfolio.",
      formula: "Sum of missing blocker documents across applications.",
      href: buildHref("Documents pending"),
    },
    {
      key: "ready-for-review",
      title: "Ready for lending review",
      value: `${ready.length}`,
      description: "Files closest to operational handoff readiness.",
      formula: "Readiness label is Lending review ready or Settlement prep ready.",
      href: buildHref("Ready for lending review"),
    },
    {
      key: "sla-breach",
      title: "Stage SLA breached",
      value: `${slaBreaches}`,
      description: "Applications that have exceeded the current stage threshold.",
      formula: "SLA status equals Breached.",
      href: buildHref("SLA breached"),
    },
    {
      key: "follow-up-drafts",
      title: "Follow-up drafts ready",
      value: `${followUps}`,
      description: "Applications with a draft message ready for human review.",
      formula: "Any application with a generated follow-up draft.",
      href: buildHref("Follow-up drafts ready"),
    },
  ];
}

export function getFunnelMetrics(applications: ApplicationWorkspace[]): MetricCardDefinition[] {
  const total = applications.length;
  const inProgress = applications.filter((item) =>
    ["Started", "In progress", "Documents pending", "Customer action required", "Lending specialist review", "Valuation pending"].includes(item.stage),
  ).length;
  const assessmentReady = applications.filter(
    (item) => item.stage === "Assessment ready" || item.readiness.label === "Lending review ready",
  ).length;
  const settlementPrep = applications.filter(
    (item) => item.stage === "Settlement preparation" || item.readiness.label === "Settlement prep ready",
  ).length;
  const dormant = applications.filter((item) => item.stage === "Dormant / abandoned").length;

  return [
    {
      key: "total-applications",
      title: "Total applications",
      value: `${total}`,
      description: "All applications currently held in the local operating workspace.",
      formula: "Count of applications in local state.",
      href: buildHref("All active applications"),
    },
    {
      key: "applications-in-progress",
      title: "Applications in progress",
      value: `${inProgress}`,
      description: "Files moving through active application and evidence stages.",
      formula: "Stages from Started through Valuation pending.",
      href: buildHref("All active applications"),
    },
    {
      key: "applications-assessment-ready",
      title: "Applications assessment ready",
      value: `${assessmentReady}`,
      description: "Files operationally ready for review or already in assessment-ready stage.",
      formula: "Stage is Assessment ready or readiness label is Lending review ready.",
      href: buildHref("Ready for lending review"),
    },
    {
      key: "settlement-prep-ready",
      title: "Settlement prep ready",
      value: `${settlementPrep}`,
      description: "Files near final operational settlement preparation.",
      formula: "Stage is Settlement preparation or readiness label is Settlement prep ready.",
      href: buildHref("Settlement preparation"),
    },
    {
      key: "dormant-applications",
      title: "Dormant / abandoned",
      value: `${dormant}`,
      description: "Applications that need a rescue workflow or have already gone cold.",
      formula: "Stage equals Dormant / abandoned.",
      href: buildHref("Dormant applications"),
    },
    {
      key: "start-to-submit-proxy",
      title: "Start-to-submit proxy",
      value: `${Math.round(((total - dormant) / total) * 100)}%`,
      description: "Proxy for how many started files remain active and progressing.",
      formula: "(Total applications - dormant applications) / total applications.",
      href: buildHref("All active applications"),
    },
    {
      key: "assessment-ready-rate",
      title: "Assessment-ready rate",
      value: `${Math.round((assessmentReady / total) * 100)}%`,
      description: "Share of files that are close to or already review ready.",
      formula: "Assessment-ready applications / total applications.",
      href: buildHref("Ready for lending review"),
    },
  ];
}

export function getStagePerformanceMetrics(
  applications: ApplicationWorkspace[],
): MetricCardDefinition[] {
  const days = applications.map((item) => item.daysInCurrentStage);
  const breached = applications.filter((item) => item.slaStatus === "Breached").length;

  return [
    {
      key: "avg-days-stage",
      title: "Average days in stage",
      value: `${average(days).toFixed(1)}`,
      description: "Mean time spent in the current stage across the portfolio.",
      formula: "Average of days in current stage across all applications.",
      href: buildHref("All active applications"),
    },
    {
      key: "median-days-stage",
      title: "Median days in stage",
      value: `${median(days).toFixed(1)}`,
      description: "Midpoint stage dwell time across all applications.",
      formula: "Median of days in current stage.",
      href: buildHref("All active applications"),
    },
    {
      key: "p75-days-stage",
      title: "75th percentile days",
      value: `${percentile(days, 75).toFixed(1)}`,
      description: "Upper-quartile stage dwell time for the slowest active files.",
      formula: "75th percentile of days in current stage.",
      href: buildHref("All active applications"),
    },
    {
      key: "stage-sla-breach",
      title: "Applications breaching SLA",
      value: `${breached}`,
      description: "Files beyond the expected threshold for the current stage.",
      formula: "Count of applications with SLA status Breached.",
      href: buildHref("SLA breached"),
    },
  ];
}

export function getDocumentMetrics(applications: ApplicationWorkspace[]): MetricCardDefinition[] {
  const allMissing = applications.flatMap((item) => item.missingDocuments);
  const allDocuments = applications.flatMap((item) => item.documents);
  const reviewed = allDocuments.filter((document) => document.status === "Reviewed").length;
  const received = allDocuments.filter((document) => document.status === "Received").length;
  const rejected = allDocuments.filter((document) => document.status === "Rejected").length;
  const payoutBlocked = applications.filter((item) =>
    item.missingDocuments.includes("Payout statement"),
  ).length;
  const incomeBlocked = applications.filter((item) =>
    item.missingDocuments.some((document) =>
      ["Latest payslips", "Bonus income evidence", "Business activity statements"].includes(document),
    ),
  ).length;
  const valuationBlocked = applications.filter((item) =>
    item.missingDocuments.includes("Valuation outcome"),
  ).length;

  return [
    {
      key: "total-document-gaps",
      title: "Total document gaps",
      value: `${allMissing.length}`,
      description: "Blocker documents still missing or unresolved.",
      formula: "Sum of missing blocker documents across all applications.",
      href: buildHref("Documents pending"),
    },
    {
      key: "first-time-right",
      title: "First-time-right document rate",
      value: `${Math.round((reviewed / Math.max(1, reviewed + received + rejected)) * 100)}%`,
      description: "Proxy for how often received evidence does not need rework.",
      formula: "Reviewed documents / (reviewed + received + rejected documents).",
      href: buildHref("Documents pending"),
    },
    {
      key: "document-rejection-rate",
      title: "Document rejection rate",
      value: `${Math.round((rejected / Math.max(1, reviewed + received + rejected)) * 100)}%`,
      description: "Share of reviewed evidence that needed to be re-supplied.",
      formula: "Rejected documents / (reviewed + received + rejected documents).",
      href: buildHref("Documents pending"),
    },
    {
      key: "avg-missing-docs",
      title: "Average missing docs per application",
      value: `${(allMissing.length / applications.length).toFixed(1)}`,
      description: "Average blocker evidence gap count per file.",
      formula: "Total missing documents / total applications.",
      href: buildHref("Documents pending"),
    },
    {
      key: "payout-statement-blockers",
      title: "Blocked by payout statements",
      value: `${payoutBlocked}`,
      description: "Refinance files held back by payout statement gaps.",
      formula: "Applications where missing documents include Payout statement.",
      href: "/applications?blocker=Payout%20statement",
    },
    {
      key: "income-evidence-blockers",
      title: "Blocked by income evidence",
      value: `${incomeBlocked}`,
      description: "Files still waiting on payslip, business, or bonus income evidence.",
      formula: "Applications with missing income evidence documents.",
      href: "/applications?blocker=income",
    },
    {
      key: "valuation-outcome-blockers",
      title: "Blocked by valuation outcome",
      value: `${valuationBlocked}`,
      description: "Files waiting on valuation before progressing.",
      formula: "Applications where missing documents include Valuation outcome.",
      href: buildHref("Valuation stuck"),
    },
  ];
}

export function getFrictionMetrics(applications: ApplicationWorkspace[]): MetricCardDefinition[] {
  const highFriction = applications.filter((item) => item.friction.label === "High friction").length;
  const atRisk = applications.filter(
    (item) => item.friction.label === "At risk of abandonment",
  ).length;
  const repeatContact = applications.filter((item) => item.contactCount >= 3).length;
  const noActivity = applications.filter(
    (item) => item.lastCustomerActivityDate <= "2026-07-16",
  ).length;
  const unresolvedPromises = applications.reduce(
    (sum, item) => sum + item.supportNotes.filter((note) => note.followUpRequired).length,
    0,
  );
  const escalationCandidates = applications.filter((item) =>
    item.supportNotes.some((note) => note.escalationCandidate),
  ).length;

  return [
    {
      key: "high-friction-apps",
      title: "High-friction applications",
      value: `${highFriction}`,
      description: "Files already showing elevated customer effort or confusion.",
      formula: "Applications where friction label equals High friction.",
      href: buildHref("High abandonment risk"),
    },
    {
      key: "at-risk-apps",
      title: "At-risk-of-abandonment applications",
      value: `${atRisk}`,
      description: "Applications needing immediate operational rescue.",
      formula: "Applications where friction label equals At risk of abandonment.",
      href: buildHref("Rescue now"),
    },
    {
      key: "repeat-contact-rate",
      title: "Repeat contact rate",
      value: `${Math.round((repeatContact / applications.length) * 100)}%`,
      description: "Share of files that already require repeat contact.",
      formula: "Applications with contact count >= 3 / total applications.",
      href: buildHref("Follow-up drafts ready"),
    },
    {
      key: "no-activity-5-days",
      title: "No activity for 5+ days",
      value: `${noActivity}`,
      description: "Customers whose activity has gone stale and needs attention.",
      formula: "Applications with last activity on or before 2026-07-16.",
      href: buildHref("Dormant applications"),
    },
    {
      key: "unresolved-support-promises",
      title: "Unresolved support promises",
      value: `${unresolvedPromises}`,
      description: "Support actions that still need completion or customer confirmation.",
      formula: "Count of support notes where follow-up required is true.",
      href: buildHref("Customer action required"),
    },
    {
      key: "escalation-candidates",
      title: "Support escalation candidates",
      value: `${escalationCandidates}`,
      description: "Files where friction and unresolved questions suggest human escalation.",
      formula: "Applications with escalationCandidate support notes.",
      href: buildHref("Rescue now"),
    },
  ];
}

export function getInterventionMetrics(
  applications: ApplicationWorkspace[],
): MetricCardDefinition[] {
  const nextActions = applications.flatMap((item) => item.nextBestActions);
  const urgent = nextActions.filter((item) => item.priority === "Critical" || item.priority === "High").length;
  const callback = nextActions.filter((item) =>
    item.title.toLowerCase().includes("callback"),
  ).length;
  const draftsReady = applications.filter((item) => Boolean(item.followUpDraft.body)).length;

  return [
    {
      key: "nba-generated",
      title: "Next-best actions generated",
      value: `${nextActions.length}`,
      description: "Rules-assisted actions surfaced across the application portfolio.",
      formula: "Count of generated next-best actions.",
      href: "/queue",
    },
    {
      key: "urgent-interventions",
      title: "Urgent interventions",
      value: `${urgent}`,
      description: "High-priority interventions requiring action this week or sooner.",
      formula: "Actions with High or Critical priority.",
      href: "/queue?queue=Rescue%20now",
    },
    {
      key: "follow-up-drafts-ready",
      title: "Customer follow-up drafts ready",
      value: `${draftsReady}`,
      description: "Applications with specific customer messaging available for review.",
      formula: "Applications with a generated follow-up draft body.",
      href: buildHref("Follow-up drafts ready"),
    },
    {
      key: "callback-offers",
      title: "Callback offers recommended",
      value: `${callback}`,
      description: "Applications where a callback offer is recommended as part of the next step.",
      formula: "Generated next-best actions containing callback guidance.",
      href: "/queue?queue=Rescue%20now",
    },
    {
      key: "estimated-support-time-saved",
      title: "Estimated support time saved",
      value: `${Math.round(nextActions.length * 0.35)} hrs/week`,
      description: "Illustrative time saved from drafting and prioritisation support.",
      formula: "0.35 hours multiplied by generated next-best actions.",
      href: "/queue",
    },
    {
      key: "estimated-applications-recoverable",
      title: "Estimated applications recoverable",
      value: `${Math.round((urgent + draftsReady) * 0.35)}`,
      description: "Illustrative count of files likely recoverable with faster intervention.",
      formula: "35% of urgent interventions plus draft-ready files.",
      href: "/queue?queue=Rescue%20now",
    },
  ];
}

export function getStageStats(applications: ApplicationWorkspace[]): StageStats[] {
  return applicationStages.map((stage) => {
    const stageApps = applications.filter((item) => item.stage === stage);
    const stageDays = stageApps.map((item) => item.daysInCurrentStage);
    return {
      stage,
      applications: stageApps.length,
      averageDays: average(stageDays),
      medianDays: median(stageDays),
      percentile75Days: percentile(stageDays, 75),
      breached: stageApps.filter((item) => item.slaStatus === "Breached").length,
    };
  });
}

export function getInterventionQueues(applications: ApplicationWorkspace[]) {
  const makeQueue = (
    name: string,
    filtered: ApplicationWorkspace[],
    metricImpacted: string,
  ): QueueItem[] =>
    filtered.map((application) => ({
      queue: name,
      applicationId: application.id,
      customerName: application.customerProfile.customerName,
      stage: application.stage,
      primaryBlocker: application.primaryBlocker,
      daysStuck: application.daysInCurrentStage,
      frictionLabel: application.friction.label,
      metricImpacted,
      recommendedIntervention:
        application.nextBestActions[0]?.title ?? application.friction.suggestedIntervention,
      suggestedOwner: application.nextBestActions[0]?.suggestedOwner ?? application.ownerTeam,
      draftMessageAvailable: Boolean(application.followUpDraft.body),
    }));

  return [
    makeQueue(
      "Rescue now",
      applications.filter(
        (application) =>
          application.friction.label === "At risk of abandonment" ||
          application.slaStatus === "Breached",
      ),
      "Dormant application rate",
    ),
    makeQueue(
      "Customer action required",
      applications.filter((application) => application.stage === "Customer action required"),
      "Customer effort score proxy",
    ),
    makeQueue(
      "Document gaps",
      applications.filter((application) => application.missingDocuments.length > 1),
      "Evidence completeness score",
    ),
    makeQueue(
      "Valuation uncertainty",
      applications.filter((application) => application.stage === "Valuation pending"),
      "Repeat contact rate",
    ),
    makeQueue(
      "Ready for lending review",
      applications.filter(
        (application) =>
          application.readiness.label === "Lending review ready" ||
          application.stage === "Assessment ready",
      ),
      "Submission-to-assessment-ready rate",
    ),
    makeQueue(
      "Follow-up drafts ready",
      applications.filter((application) => Boolean(application.followUpDraft.body)),
      "Customer follow-up productivity",
    ),
    makeQueue(
      "Dormant applications",
      applications.filter((application) => application.stage === "Dormant / abandoned"),
      "Dormant application rate",
    ),
  ];
}

export function getInsightSnapshot(applications: ApplicationWorkspace[]): InsightSnapshot {
  const topFrictionReasons = buildFrictionReasonInsights(applications);
  const topMissingDocuments = topCounts(
    applications.flatMap((application) => application.missingDocuments),
    "/applications?blocker=",
  );
  const repeatedSupportQuestions = topCounts(
    applications.flatMap((application) =>
      application.supportNotes.map((note) => note.customerConcern),
    ),
    "/applications?search=",
    5,
  );
  const stuckApplicationsByStage = applicationStages.map((stage) => ({
    label: stage,
    count: applications.filter((application) => application.stage === stage).length,
    href: `/applications?stage=${encodeURIComponent(stage)}`,
  }));

  const loanPurposeGroups = unique(
    applications.map((application) => application.loanRequest.loanPurpose),
  ).map((loanPurpose) => ({
    loanPurpose,
    themes: topCounts(
      applications
        .filter((application) => application.loanRequest.loanPurpose === loanPurpose)
        .flatMap((application) => application.cxThemes),
      `/applications?purpose=${encodeURIComponent(loanPurpose)}&theme=`,
      3,
    ).map((item) => ({ label: item.label, count: item.count })),
  }));

  const recommendations: Recommendation[] = topFrictionReasons
    .slice(0, 7)
    .map((reason) => ({
      issue: reason.label,
      evidenceSignal: `${reason.count} application${reason.count === 1 ? "" : "s"} currently show this friction pattern. ${reason.operationalSignal}`,
      affectedApplications: reason.affectedApplications.slice(0, 8),
      affectedStage:
        reason.affectedStages.length === 1 ? reason.affectedStages[0] : "Cross-journey",
      metricImpacted: reason.metricImpacted,
      recommendedChange: reason.recommendedChange,
      operationalIntervention: reason.recommendedIntervention,
    }));

  const highestFrictionCohorts: CohortInsight[] = unique(
    applications.map((application) => application.customerProfile.customerSegment),
  )
    .map((cohort) => {
      const cohortApps = applications.filter(
        (application) => application.customerProfile.customerSegment === cohort,
      );
      const frictionRate =
        cohortApps.filter(
          (application) =>
            application.friction.label === "High friction" ||
            application.friction.label === "At risk of abandonment",
        ).length / Math.max(1, cohortApps.length);
      return {
        cohort,
        frictionRate: Math.round(frictionRate * 100),
        applications: cohortApps.length,
        href: `/applications?segment=${encodeURIComponent(cohort)}`,
      };
    })
    .sort((left, right) => right.frictionRate - left.frictionRate)
    .slice(0, 5);

  return {
    topFrictionReasons,
    topMissingDocuments,
    repeatedSupportQuestions,
    stuckApplicationsByStage,
    averageDaysByStage: getStageStats(applications),
    cxThemesByLoanPurpose: loanPurposeGroups,
    highestFrictionCohorts,
    recommendations,
  };
}

export function getApplicationById(
  applications: ApplicationWorkspace[],
  applicationId: string,
) {
  return applications.find((application) => application.id === applicationId);
}
