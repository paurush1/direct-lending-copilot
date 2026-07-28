import { getApplicationById, getInsightSnapshot, getInterventionQueues, getOverviewMetrics, getStageStats } from "@/lib/analytics";
import type { ApplicationCopilotContext, PortfolioCopilotContext } from "@/lib/ai/types";
import type { ApplicationWorkspace } from "@/lib/types";

import { today } from "@/lib/types";

export function buildPortfolioCopilotContext(
  portfolio: ApplicationWorkspace[],
): PortfolioCopilotContext {
  const insightSnapshot = getInsightSnapshot(portfolio);
  const metrics = getOverviewMetrics(portfolio);
  const stageMetrics = getStageStats(portfolio).filter((item) => item.applications > 0);
  const interventionQueue = (getInterventionQueues(portfolio)[0] ?? []).slice(0, 8);
  const supportThemeCounts = new Map<string, number>();

  for (const application of portfolio) {
    for (const theme of application.cxThemes) {
      supportThemeCounts.set(theme, (supportThemeCounts.get(theme) ?? 0) + 1);
    }
  }

  return {
    asOfDate: today,
    portfolioMetrics: metrics.map((metric) => ({
      key: metric.key,
      title: metric.title,
      value: metric.value,
      description: metric.description,
    })),
    stageMetrics: stageMetrics.map((item) => ({
      stage: item.stage,
      applications: item.applications,
      percentageOfCohort: item.percentageOfCohort,
      conversionFromPrevious: item.conversionFromPrevious,
      averageDays: item.averageDays,
      breached: item.breached,
    })),
    topFrictionReasons: insightSnapshot.topFrictionReasons.slice(0, 6).map((item) => ({
      label: item.label,
      count: item.count,
      metricImpacted: item.metricImpacted,
      recommendedIntervention: item.recommendedIntervention,
      affectedApplications: item.affectedApplications.slice(0, 6),
    })),
    topDocumentGaps: insightSnapshot.topMissingDocuments.slice(0, 6),
    repeatedSupportQuestions: insightSnapshot.repeatedSupportQuestions.slice(0, 6),
    supportThemes: [...supportThemeCounts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 8)
      .map(([theme, count]) => ({ theme, count })),
    interventionQueue: interventionQueue.map((item) => ({
      customerName: item.customerName,
      stage: item.stage,
      lifecycleStage: item.lifecycleStage,
      operationalStatus: item.operationalStatus,
      recommendedIntervention: item.recommendedIntervention,
      metricImpacted: item.metricImpacted,
      daysStuck: item.daysStuck,
    })),
    slaBreaches: portfolio
      .filter((application) => application.slaStatus === "Breached")
      .sort((left, right) => right.daysInCurrentStage - left.daysInCurrentStage)
      .slice(0, 8)
      .map((application) => ({
        customerName: application.customerProfile.customerName,
        stage: application.stage,
        lifecycleStage: application.lifecycleStage,
        operationalStatus: application.operationalStatus,
        daysInCurrentStage: application.daysInCurrentStage,
      })),
    applicationSummaries: portfolio.slice(0, 24).map((application) => ({
      applicationId: application.id,
      customerName: application.customerProfile.customerName,
      stage: application.stage,
      lifecycleStage: application.lifecycleStage,
      operationalStatus: application.operationalStatus,
      readinessPercentage: application.readiness.percentage,
      readinessLabel: application.readiness.label,
      frictionScore: application.friction.score,
      frictionLabel: application.friction.label,
      ownerTeam: application.ownerTeam,
      missingDocuments: application.missingDocuments.slice(0, 4),
      nextBestAction: application.nextBestActions[0]?.title ?? "Manual review required",
      supportThemes: application.cxThemes.slice(0, 4),
      slaStatus: application.slaStatus,
      publicPolicyFit: {
        meets: application.policyEvaluations.filter((item) => item.result === "meets").length,
        review: application.policyEvaluations.filter((item) => item.result === "review").length,
        notEvaluated: application.policyEvaluations.filter((item) => item.result === "not-evaluated").length,
      },
    })),
  };
}

export function buildApplicationCopilotContext(
  portfolio: ApplicationWorkspace[],
  applicationId: string,
): ApplicationCopilotContext {
  const application = getApplicationById(portfolio, applicationId);

  if (!application) {
    throw new Error(`Application ${applicationId} was not found in the current portfolio.`);
  }

  return {
    asOfDate: today,
    applicationId,
    application: {
      customerName: application.customerProfile.customerName,
      stage: application.stage,
      lifecycleStage: application.lifecycleStage,
      operationalStatus: application.operationalStatus,
      readinessPercentage: application.readiness.percentage,
      readinessLabel: application.readiness.label,
      frictionScore: application.friction.score,
      frictionLabel: application.friction.label,
      primaryBlocker: application.primaryBlocker,
      customerConcern: application.customerConcern,
      missingDocuments: application.missingDocuments,
      ownerTeam: application.ownerTeam,
      slaStatus: application.slaStatus,
      supportSignals: application.supportIntelligence
        .slice(0, 6)
        .map((item) => `${item.supportTheme}: ${item.unresolvedQuestion}`),
      nextBestAction: application.nextBestActions[0]?.title ?? "Manual review required",
      draftFollowUp: application.followUpDraft.body,
      cxThemes: application.cxThemes,
      readinessNextSteps: application.readiness.mustHappenNext,
      sourceSignals: application.sourceSignals
        .slice(0, 6)
        .map((signal) => `${signal.sourceSystem}.${signal.field}=${signal.value}`),
      publicPolicyFit: {
        meets: application.policyEvaluations.filter((item) => item.result === "meets").length,
        review: application.policyEvaluations.filter((item) => item.result === "review").length,
        notEvaluated: application.policyEvaluations.filter((item) => item.result === "not-evaluated").length,
      },
      decisionTrace: application.decisionTrace.rulesTriggered
        .slice(0, 8)
        .map((rule) => `${rule.ruleId}: ${rule.contribution} (${rule.result})`),
      integratedEvidence: application.integratedMetadata
        ? {
            latestSourceEvent: application.integratedMetadata.sourceEvents[0]
              ? `${application.integratedMetadata.sourceEvents[0].eventType} from ${application.integratedMetadata.sourceEvents[0].sourceSystem} (${application.integratedMetadata.sourceEvents[0].processingStatus})`
              : undefined,
            latestDecisionTrace: application.integratedMetadata.decisionTraces[0]
              ? `${String(application.integratedMetadata.decisionTraces[0].previousState.readinessScore)}% readiness to ${String(application.integratedMetadata.decisionTraces[0].newState.readinessScore)}%; ${String(application.integratedMetadata.decisionTraces[0].previousState.operatingQueue)} to ${String(application.integratedMetadata.decisionTraces[0].newState.operatingQueue)}`
              : undefined,
            latestAuditEvent: application.integratedMetadata.auditEvents[0]?.description,
            persistedPolicyEvaluations: application.integratedMetadata.policyEvaluations
              .slice(0, 8)
              .map((rule) => `${rule.ruleId}: ${rule.result} - ${rule.rationale ?? "No rationale"}`),
          }
        : undefined,
    },
    portfolio: buildPortfolioCopilotContext(portfolio),
  };
}
