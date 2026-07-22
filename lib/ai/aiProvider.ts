import type { CopilotProvider } from "@/lib/ai/types";
import { mockProvider } from "@/lib/ai/mockProvider";
import { openAiProvider } from "@/lib/ai/openaiProviderClient";

export function getAiProvider(provider: CopilotProvider = "mock") {
  return provider === "openai" ? openAiProvider : mockProvider;
}
