import type { CopilotConfig } from "@/lib/ai/types";

export function getCopilotConfig(): CopilotConfig {
  const preferredProvider = process.env.DIRECT_LENDING_AI_PROVIDER;
  const hasOpenAiKey = Boolean(process.env.OPENAI_API_KEY);
  const model = process.env.DIRECT_LENDING_AI_MODEL || "gpt-5.6";
  const aiEnabled = preferredProvider === "openai" && hasOpenAiKey;

  if (aiEnabled) {
    return {
      mode: "ai",
      provider: "openai",
      providerLabel: "OpenAI",
      badgeLabel: "AI-assisted draft",
      freeTextEnabled: true,
      model,
    };
  }

  return {
    mode: "guided",
    provider: "mock",
    providerLabel: "Guided insights mode",
    badgeLabel: "Guided insights mode",
    freeTextEnabled: false,
    model,
  };
}
