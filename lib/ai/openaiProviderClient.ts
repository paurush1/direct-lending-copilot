import type { AiProvider } from "@/lib/ai/types";
import {
  analyseSupportNotes,
  chatWithApplicationFile,
  chatWithPortfolio,
  generateApplicationSummary,
  generateCustomerFollowUpDraft,
  generateNextBestActions,
  summariseCXThemes,
} from "@/lib/ai/mockProvider";

export const openAiProvider: AiProvider = {
  providerLabel: "OpenAI",
  modeBadgeLabel: "AI-assisted draft",
  freeTextEnabled: true,
  generateApplicationSummary,
  generateNextBestActions,
  analyseSupportNotes,
  generateCustomerFollowUpDraft,
  summariseCXThemes,
  chatWithPortfolio,
  chatWithApplicationFile,
};
