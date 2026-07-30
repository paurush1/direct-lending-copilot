import { getCopilotConfig } from "@/lib/ai/config";
import { ApplicationDetailPage } from "@/components/application-detail-page";

export default async function ApplicationPage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;
  return (
    <ApplicationDetailPage
      applicationId={applicationId}
      copilotConfig={getCopilotConfig()}
    />
  );
}
