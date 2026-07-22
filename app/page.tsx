import { getCopilotConfig } from "@/lib/ai/config";
import { OverviewPage } from "@/components/overview-page";

export default function HomePage() {
  return <OverviewPage copilotConfig={getCopilotConfig()} />;
}
