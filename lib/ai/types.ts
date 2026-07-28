import type {
  ApplicationWorkspace,
  BaseApplication,
  FileChatResponse,
  FollowUpDraft,
  NextBestAction,
  PortfolioChatResponse,
  SupportIntelligenceItem,
} from "@/lib/types";

export type CopilotMode = "guided" | "ai";
export type CopilotProvider = "mock" | "openai";

export interface CopilotConfig {
  mode: CopilotMode;
  provider: CopilotProvider;
  providerLabel: string;
  badgeLabel: string;
  freeTextEnabled: boolean;
  model: string;
}

export interface PortfolioCopilotContext {
  asOfDate: string;
  portfolioMetrics: Array<{
    key: string;
    title: string;
    value: string;
    description: string;
  }>;
  stageMetrics: Array<{
    stage: string;
    applications: number;
    percentageOfCohort: number;
    conversionFromPrevious: number | null;
    averageDays: number;
    breached: number;
  }>;
  topFrictionReasons: Array<{
    label: string;
    count: number;
    metricImpacted: string;
    recommendedIntervention: string;
    affectedApplications: string[];
  }>;
  topDocumentGaps: Array<{
    label: string;
    count: number;
    href: string;
  }>;
  repeatedSupportQuestions: Array<{
    label: string;
    count: number;
    href: string;
  }>;
  supportThemes: Array<{
    theme: string;
    count: number;
  }>;
  interventionQueue: Array<{
    customerName: string;
    stage: string;
    lifecycleStage: string;
    operationalStatus: string;
    recommendedIntervention: string;
    metricImpacted: string;
    daysStuck: number;
  }>;
  slaBreaches: Array<{
    customerName: string;
    stage: string;
    lifecycleStage: string;
    operationalStatus: string;
    daysInCurrentStage: number;
  }>;
  applicationSummaries: Array<{
    applicationId: string;
    customerName: string;
    stage: string;
    lifecycleStage: string;
    operationalStatus: string;
    readinessPercentage: number;
    readinessLabel: string;
    frictionScore: number;
    frictionLabel: string;
    ownerTeam: string;
    missingDocuments: string[];
    nextBestAction: string;
    supportThemes: string[];
    slaStatus: string;
    publicPolicyFit: {
      meets: number;
      review: number;
      notEvaluated: number;
    };
  }>;
}

export interface ApplicationCopilotContext {
  asOfDate: string;
  applicationId: string;
  application: {
    customerName: string;
    stage: string;
    lifecycleStage: string;
    operationalStatus: string;
    readinessPercentage: number;
    readinessLabel: string;
    frictionScore: number;
    frictionLabel: string;
    primaryBlocker: string;
    customerConcern: string;
    missingDocuments: string[];
    ownerTeam: string;
    slaStatus: string;
    supportSignals: string[];
    nextBestAction: string;
    draftFollowUp: string;
    cxThemes: string[];
    readinessNextSteps: string[];
    sourceSignals: string[];
    publicPolicyFit: {
      meets: number;
      review: number;
      notEvaluated: number;
    };
    decisionTrace: string[];
    integratedEvidence?: {
      latestSourceEvent?: string;
      latestDecisionTrace?: string;
      latestAuditEvent?: string;
      persistedPolicyEvaluations: string[];
    };
  };
  portfolio: PortfolioCopilotContext;
}

export interface AiProvider {
  providerLabel: string;
  modeBadgeLabel: string;
  freeTextEnabled: boolean;
  generateApplicationSummary(application: BaseApplication): string;
  generateNextBestActions(application: BaseApplication): NextBestAction[];
  analyseSupportNotes(application: BaseApplication): SupportIntelligenceItem[];
  generateCustomerFollowUpDraft(application: BaseApplication): FollowUpDraft;
  summariseCXThemes(applications: BaseApplication[]): string;
  chatWithPortfolio(
    portfolio: ApplicationWorkspace[],
    prompt: string,
  ): PortfolioChatResponse;
  chatWithApplicationFile(
    application: ApplicationWorkspace,
    portfolio: ApplicationWorkspace[],
    prompt: string,
  ): FileChatResponse;
}
