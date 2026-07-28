import "server-only";

import { getServerEnv } from "@/lib/server/env";
import { localIntegratedRepository } from "@/lib/server/integrations/local-repository";
import { supabaseIntegratedRepository } from "@/lib/server/integrations/supabase-repository";
import type { IntegratedRepository } from "@/lib/server/integrations/types";

export function getIntegratedRepository(): IntegratedRepository {
  const env = getServerEnv();

  if (env.dataMode === "hybrid" && env.supabaseConfigured) {
    return supabaseIntegratedRepository;
  }

  return localIntegratedRepository;
}
