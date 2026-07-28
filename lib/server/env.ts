import "server-only";

import { z } from "zod";

import type { IntegrationDataMode } from "@/lib/server/integrations/types";

const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().or(z.literal("")),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional().or(z.literal("")),
  SUPABASE_SECRET_KEY: z.string().optional().or(z.literal("")),
  DIRECT_LENDING_DATA_MODE: z.enum(["local", "hybrid"]).default("local"),
  DEMO_EVENT_TOKEN: z.string().optional().or(z.literal("")),
  DIRECT_LENDING_AI_PROVIDER: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
});

export function getServerEnv() {
  const parsed = envSchema.parse(process.env);
  const supabaseConfigured = Boolean(
    parsed.NEXT_PUBLIC_SUPABASE_URL &&
      parsed.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
      parsed.SUPABASE_SECRET_KEY,
  );

  return {
    ...parsed,
    dataMode: parsed.DIRECT_LENDING_DATA_MODE as IntegrationDataMode,
    supabaseConfigured,
    demoEventApiEnabled: Boolean(parsed.DEMO_EVENT_TOKEN),
    openAiConfigured:
      parsed.DIRECT_LENDING_AI_PROVIDER === "openai" && Boolean(parsed.OPENAI_API_KEY),
  };
}

export function assertValidDemoToken(headerValue: string | null) {
  const env = getServerEnv();

  if (!env.DEMO_EVENT_TOKEN) {
    throw new Error("Demo event API token is not configured.");
  }

  if (!headerValue || headerValue !== env.DEMO_EVENT_TOKEN) {
    throw new Error("Invalid demo event token.");
  }
}
