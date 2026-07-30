import type {
  ApplicationWorkspace,
  CohortInsight,
  DrillDownItem,
  InsightSnapshot,
  LifecycleStage,
  MetricCardDefinition,
  MetricFormulaDetails,
  QueueItem,
  Recommendation,
  StageStats,
} from "@/lib/types";
import { buildFrictionReasonInsights } from "@/lib/friction";
import { lifecycleStages, today } from "@/lib/types";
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

function safeRate(numerator: number, denominator: number) {
  if (denominator === 0) {
    return 0;
  }

  return numerator / denominator;
}

function formatRate(numerator: number, denominator: number) {
  return `${(safeRate(numerator, denominator) * 100).toFixed(1)}%`;
}

function daysBetween(start?: string, end?: string) {
  if (!start || !end) {
    return null;
  }

  return Math.max(
    0,
    Math.round(
      (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
        86400000,
    ),
  );
}

function formulaDetails({
  label,
  latex,
  numerator,
  denominator,
  expression,
  cohort,
  exclusions = "None",
}: {
  label: string;
  latex: string;
  numerator?: number;
  denominator?: number;
  expression: string;
  cohort: string;
  exclusions?: string;
}): MetricFormulaDetails {
  return {
    label,
    latex,
    numerator,
    denominator,
    expression,
    cohort,
    dateRange: `Synthetic portfolio snapshot as at ${today}`,
    exclusions,
    lastCalculatedAt: `${today}T00:00:00+10:00`,
    accessibleText: `${label}: ${expression}. Cohort: ${cohort}. Exclusions: ${exclusions}.`,
  };
}

export function getOverviewMetrics(applications: ApplicationWorkspace[]): MetricCardDefinition[] {
  const active = applications.filter((application) => application.lifecycleStage !== "Settled");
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
  const started = applications.filter((item) => item.eventTimestamps.applicationStartedAt).length;
  const submitted = applications.filter((item) => item.eventTimestamps.submittedAt).length;
  const reviewReady = applications.filter((item) => item.eventTimestamps.reviewReadyAt).length;
  const dormantOrWithdrawn = applications.filter(
    (item) => item.operationalStatus === "Dormant" || item.operationalStatus === "Withdrawn",
  ).length;
  const evidenceDurations = applications
    .map((item) =>
      daysBetween(item.eventTimestamps.submittedAt, item.eventTimestamps.evidenceCompleteAt),
    )
    .filter((value): value is number => value !== null);
  const interventionCandidates = applications.filter((item) =>
    item.nextBestActions.some((action) =>
      ["Accepted", "Completed"].includes(action.status),
    ),
  );
  const progressedWithin72Hours = interventionCandidates.filter((item) => {
    const acceptedAction = item.nextBestActions.find((action) =>
      ["Accepted", "Completed"].includes(action.status),
    );
    const dueDate = acceptedAction?.dueDate;
    const progressDate =
      item.eventTimestamps.reviewReadyAt ??
      item.eventTimestamps.evidenceCompleteAt ??
      item.lastCustomerActivityDate;
    const delta = daysBetween(dueDate, progressDate);
    return delta !== null && delta <= 3;
  }).length;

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
      key: "start-to-submit-conversion",
      title: "Start-to-submit conversion",
      value: formatRate(submitted, started),
      description: "Share of started applications with a submitted timestamp.",
      formula: "Submitted applications / started applications.",
      formulaDetails: formulaDetails({
        label: "Start-to-submit conversion",
        latex: "\\frac{\\text{Submitted applications}}{\\text{Started applications}}",
        numerator: submitted,
        denominator: started,
        expression: `${submitted} / ${started} = ${formatRate(submitted, started)}`,
        cohort: "All synthetic applications with applicationStartedAt.",
      }),
      href: buildHref("All active applications"),
    },
    {
      key: "submit-to-review-ready-conversion",
      title: "Submit-to-review-ready conversion",
      value: formatRate(reviewReady, submitted),
      description: "Share of submitted applications that reached lending-review readiness.",
      formula: "Review-ready applications / submitted applications.",
      formulaDetails: formulaDetails({
        label: "Submit-to-review-ready conversion",
        latex: "\\frac{\\text{Review-ready applications}}{\\text{Submitted applications}}",
        numerator: reviewReady,
        denominator: submitted,
        expression: `${reviewReady} / ${submitted} = ${formatRate(reviewReady, submitted)}`,
        cohort: "Submitted synthetic applications.",
      }),
      href: buildHref("Ready for lending review"),
    },
    {
      key: "abandonment-rate",
      title: "Abandonment rate",
      value: formatRate(dormantOrWithdrawn, started),
      description: "Share of started applications currently dormant or withdrawn.",
      formula: "Dormant or withdrawn applications / started applications.",
      formulaDetails: formulaDetails({
        label: "Abandonment rate",
        latex: "\\frac{\\text{Dormant or withdrawn applications}}{\\text{Started applications}}",
        numerator: dormantOrWithdrawn,
        denominator: started,
        expression: `${dormantOrWithdrawn} / ${started} = ${formatRate(dormantOrWithdrawn, started)}`,
        cohort: "All synthetic applications with applicationStartedAt.",
      }),
      href: buildHref("Dormant applications"),
    },
    {
      key: "median-time-to-evidence-complete",
      title: "Median time to evidence complete",
      value: `${median(evidenceDurations).toFixed(1)} days`,
      description: "Median elapsed time from submitted to evidence-complete timestamps.",
      formula: "Median(evidenceCompleteAt - submittedAt).",
      formulaDetails: formulaDetails({
        label: "Median time to evidence complete",
        latex: "\\operatorname{median}(\\text{Evidence complete date} - \\text{Submitted date})",
        expression: `${evidenceDurations.length} completed files; median = ${median(evidenceDurations).toFixed(1)} days`,
        cohort: "Applications with both submittedAt and evidenceCompleteAt timestamps.",
        exclusions: "Applications missing either submittedAt or evidenceCompleteAt.",
      }),
      href: buildHref("All active applications"),
    },
    {
      key: "intervention-success-rate",
      title: "Intervention success rate",
      value: formatRate(progressedWithin72Hours, interventionCandidates.length),
      description: "Files progressing within 72 hours after an accepted or completed intervention.",
      formula:
        "Applications progressing within 72 hours after intervention / applications receiving intervention.",
      formulaDetails: formulaDetails({
        label: "Intervention success rate",
        latex:
          "\\frac{\\text{Progressed within 72h after intervention}}{\\text{Applications receiving intervention}}",
        numerator: progressedWithin72Hours,
        denominator: interventionCandidates.length,
        expression: `${progressedWithin72Hours} / ${interventionCandidates.length} = ${formatRate(progressedWithin72Hours, interventionCandidates.length)}`,
        cohort: "Applications with accepted or completed next-best actions.",
        exclusions: "Suggested/dismissed actions and files without an intervention action date.",
      }),
      href: buildHref("Rescue now"),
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
      href: buildHref("All active applications"),
    },
    {
      key: "urgent-interventions",
      title: "Urgent interventions",
      value: `${urgent}`,
      description: "High-priority interventions requiring action this week or sooner.",
      formula: "Actions with High or Critical priority.",
      href: buildHref("Rescue now"),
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
      href: buildHref("Rescue now"),
    },
    {
      key: "estimated-support-time-saved",
      title: "Estimated support time saved",
      value: `${Math.round(nextActions.length * 0.35)} hrs/week`,
      description: "Illustrative time saved from drafting and prioritisation support.",
      formula: "0.35 hours multiplied by generated next-best actions.",
      href: buildHref("All active applications"),
    },
    {
      key: "estimated-applications-recoverable",
      title: "Estimated applications recoverable",
      value: `${Math.round((urgent + draftsReady) * 0.35)}`,
      description: "Illustrative count of files likely recoverable with faster intervention.",
      formula: "35% of urgent interventions plus draft-ready files.",
      href: buildHref("Rescue now"),
    },
  ];
}

export function getStageStats(applications: ApplicationWorkspace[]): StageStats[] {
  return lifecycleStages.map((stage, index) => {
    const stageApps = applications.filter((item) => item.lifecycleStage === stage);
    const previousStage = lifecycleStages[index - 1] as LifecycleStage | undefined;
    const previousStageApps = previousStage
      ? applications.filter((item) => item.lifecycleStage === previousStage)
      : [];
    const stageDays = stageApps.map((item) => item.daysInCurrentStage);
    return {
      stage,
      applications: stageApps.length,
      percentageOfCohort: Math.round(safeRate(stageApps.length, applications.length) * 100),
      conversionFromPrevious:
        index === 0 ? null : Math.round(safeRate(stageApps.length, previousStageApps.length) * 100),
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
      lifecycleStage: application.lifecycleStage,
      operationalStatus: application.operationalStatus,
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
      applications.filter(
        (application) => application.operationalStatus === "Customer action required",
      ),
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
          application.operationalStatus === "Ready for review",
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
      applications.filter((application) => application.operationalStatus === "Dormant"),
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
  const stuckApplicationsByStage = lifecycleStages.map((stage) => ({
    label: stage,
    count: applications.filter((application) => application.lifecycleStage === stage).length,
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
