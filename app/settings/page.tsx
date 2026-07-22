import { getCopilotConfig } from "@/lib/ai/config";
import { SettingsPageContent } from "@/components/settings-page";

export default function SettingsPage() {
  return <SettingsPageContent copilotConfig={getCopilotConfig()} />;
}
