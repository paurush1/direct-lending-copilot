import { getCopilotConfig } from "@/lib/ai/config";
import { ApplicationDetailPage } from "@/components/application-detail-page";
import { seedApplications } from "@/lib/demo-data";

export function generateStaticParams() {
  return seedApplications.slice(0, 60).map((application) => ({
    applicationId: application.id,
  }));
}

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
