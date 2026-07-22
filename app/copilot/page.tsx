import { getCopilotConfig } from "@/lib/ai/config";
import { CopilotPage } from "@/components/copilot-page";

export default function AskCopilotPage() {
  return <CopilotPage copilotConfig={getCopilotConfig()} />;
}
