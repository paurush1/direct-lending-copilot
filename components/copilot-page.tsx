"use client";

import { LoadingPanel } from "@/components/loading-panel";
import { PortfolioCopilotPanel } from "@/components/portfolio-copilot-panel";
import { SectionCard } from "@/components/section-card";
import type { CopilotConfig } from "@/lib/ai/types";
import { useApplicationStore } from "@/lib/application-store";

export function CopilotPage({ copilotConfig }: { copilotConfig: CopilotConfig }) {
  const { applications, hydrated } = useApplicationStore();

  if (!hydrated) {
    return <LoadingPanel label="Loading Ask Copilot..." />;
  }

  return (
    <div className="space-y-8">
      <SectionCard
        eyebrow="Ask Copilot"
        title="Portfolio-level AI help for managers and operations leads"
        description="Ask about intervention priorities, friction drivers, stage delays, readiness, and which files need human action next."
      >
        <PortfolioCopilotPanel applications={applications} copilotConfig={copilotConfig} />
      </SectionCard>
    </div>
  );
}
